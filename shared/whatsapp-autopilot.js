import { analyzeGuestAutoReply, applyGuestReplyPolicy } from "./guest-ai.js";

export const WHATSAPP_WINDOW_MS = 24 * 60 * 60 * 1000;

export function isWhatsAppWindowOpen(receivedAt, now = new Date()) {
  if (!receivedAt) return false;
  const elapsed = new Date(now).getTime() - new Date(receivedAt).getTime();
  return Number.isFinite(elapsed) && elapsed >= 0 && elapsed < WHATSAPP_WINDOW_MS;
}

// External IO is injected so takeover, stale results and provider failures can
// be tested without sending messages or calling OpenAI.
export async function processGuestAutoReply({
  prisma, client, conversationId, inboundMessageId, incomingText, fallbackAnalysis,
  sendTextMessage, analyze = analyzeGuestAutoReply, now = () => new Date()
}) {
  const conversation = await prisma.guestConversation.findFirst({
    where: { id: conversationId, clientId: client.id },
    include: { messages: { where: { direction: { in: ["INBOUND", "OUTBOUND"] } }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 12 } }
  });
  if (!conversation?.guestPhone || conversation.isDemo || conversation.autoReplyPaused || conversation.status === "RESOLVED") return;
  if (conversation.lastAutoReplyMessageId === inboundMessageId) return;
  const latestInbound = conversation.messages.find((message) => message.direction === "INBOUND");
  if (latestInbound?.id !== inboundMessageId) return;
  if (!isWhatsAppWindowOpen(latestInbound.createdAt, now())) return;

  const knowledgeItems = await prisma.guestKnowledgeItem.findMany({
    where: { clientId: client.id, isActive: true },
    orderBy: [{ category: "asc" }, { updatedAt: "desc" }], take: 60
  });
  const analysis = await analyze({
    client, incomingText, conversationMessages: [...conversation.messages].reverse(), knowledgeItems, fallbackAnalysis
  });
  const decision = applyGuestReplyPolicy({
    decision: analysis, incomingText,
    threshold: client.whatsappAutoReplyConfidenceThreshold ?? 82,
    humanReviewKeywords: client.whatsappHumanReviewKeywords || ""
  });
  const canAutoSend = client.whatsappAutoReplyEnabled && decision.decision === "AUTO_SEND";
  const claimedAt = now();
  const saved = await prisma.guestConversation.updateMany({
    where: {
      id: conversation.id, autoReplyPaused: false, isDemo: false,
      status: { in: ["OPEN", "IN_PROGRESS"] }, updatedAt: conversation.updatedAt,
      lastAutoReplyMessageId: conversation.lastAutoReplyMessageId ?? null
    },
    data: {
      priority: decision.priority, category: decision.category, subject: decision.subject,
      aiSummary: decision.aiSummary, suggestedReply: decision.suggestedReply,
      aiConfidence: decision.confidence, aiDecision: canAutoSend ? "AUTO_SEND" : "NEEDS_REVIEW",
      aiDecisionReason: client.whatsappAutoReplyEnabled ? decision.reason : "Autopilot je isključen. AI je pripremio prijedlog za tim.",
      needsHumanReview: !canAutoSend,
      autoReplyPaused: decision.decision === "NEEDS_REVIEW", updatedAt: claimedAt,
      ...(canAutoSend ? { lastAutoReplyMessageId: inboundMessageId } : {})
    }
  });
  if (!saved.count || !canAutoSend) return;

  const current = await prisma.guestConversation.findUnique({ where: { id: conversation.id } });
  const currentClient = await prisma.client.findUnique({ where: { id: client.id } });
  if (!current || current.autoReplyPaused || current.isDemo || current.status === "RESOLVED" ||
      current.updatedAt.getTime() !== claimedAt.getTime() ||
      !currentClient?.isActive || !currentClient.whatsappAutoReplyEnabled ||
      !isWhatsAppWindowOpen(latestInbound.createdAt, now())) return;

  let result;
  try {
    result = await sendTextMessage({
      from: currentClient.phoneNumber, to: conversation.guestPhone,
      text: decision.suggestedReply, callbackData: `guestConversation:${conversation.id}`
    });
  } catch {
    // No automatic retry: a timed-out provider request may already be accepted.
    await prisma.guestConversation.updateMany({
      where: { id: conversation.id, updatedAt: claimedAt },
      data: { aiDecision: "SEND_FAILED", autoReplyPaused: true, needsHumanReview: true,
        aiDecisionReason: "Slanje nije potvrđeno. Provjerite isporuku prije ponovnog slanja." }
    });
    return;
  }

  try {
    await prisma.$transaction([
      prisma.guestMessage.create({ data: {
        conversationId: conversation.id, direction: "OUTBOUND", channel: "WHATSAPP",
        from: currentClient.phoneNumber, to: conversation.guestPhone, text: decision.suggestedReply,
        providerMessageId: result.providerMessageId,
        providerPayload: { source: "infobip_whatsapp_autopilot", confidence: decision.confidence, response: result.raw }
      } }),
      prisma.guestConversation.updateMany({
        where: { id: conversation.id, autoReplyPaused: false, updatedAt: claimedAt },
        data: { status: "IN_PROGRESS", lastMessageAt: now(), autoRepliedAt: now(), aiDecision: "AUTO_SENT", needsHumanReview: false }
      })
    ]);
  } catch {
    await prisma.guestConversation.updateMany({
      where: { id: conversation.id, updatedAt: claimedAt },
      data: { autoReplyPaused: true, needsHumanReview: true, aiDecision: "SEND_UNCONFIRMED",
        aiDecisionReason: "Infobip je prihvatio poruku, ali zapis nije spremljen. Provjerite isporuku prije ponovnog slanja." }
    });
  }
}
