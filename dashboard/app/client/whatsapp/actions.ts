"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { GuestConversationStatus } from "@prisma/client";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { analyzeGuestMessage } from "@/lib/guest-inbox";
import { extractGuestKnowledgeFromTranscript } from "@/lib/knowledge-import";
import { isWhatsAppWindowOpen } from "../../../../shared/whatsapp-autopilot.js";
import { analyzeGuestAutoReply } from "../../../../shared/guest-ai.js";
import { sendWhatsAppTextMessage } from "@/lib/whatsapp";

export async function createDemoWhatsAppInquiryAction(formData: FormData) {
  const session = await requireIntakeClientSession();
  const message = String(formData.get("message") || "").trim();
  if (!message || message.length > 4096) redirect("/client/whatsapp?error=empty");
  const client = await prisma.client.findUnique({ where: { id: session.clientId } });
  if (!client) redirect("/login");
  const conversationId = cleanOptional(formData.get("conversationId"));
  const existing = conversationId ? await prisma.guestConversation.findFirst({
    where: { id: conversationId, clientId: session.clientId, isDemo: true },
    include: { messages: { orderBy: { createdAt: "desc" }, take: 12 } }
  }) : null;
  if (conversationId && !existing) redirect("/client/whatsapp");
  const guestName = existing?.guestName || cleanOptional(formData.get("guestName"));
  const apartmentName = existing?.apartmentName || cleanOptional(formData.get("apartmentName"));
  const fallbackAnalysis = analyzeGuestMessage({ text: message, businessName: client.businessName, guestName, apartmentName });
  const decision = await analyzeGuestAutoReply({
    client,
    incomingText: message,
    conversationMessages: [...(existing?.messages || [])].reverse().filter((item) => item.direction !== "INTERNAL"),
    knowledgeItems: await prisma.guestKnowledgeItem.findMany({
      where: { clientId: client.id, isActive: true }, orderBy: [{ category: "asc" }, { updatedAt: "desc" }], take: 60
    }),
    fallbackAnalysis
  });
  const autoSend = client.whatsappAutoReplyEnabled && !existing?.autoReplyPaused && decision.decision === "AUTO_SEND";
  const now = new Date();
  const data = {
    status: autoSend ? "IN_PROGRESS" as const : "OPEN" as const,
    category: decision.category, subject: decision.subject, priority: decision.priority,
    aiSummary: decision.aiSummary, suggestedReply: decision.suggestedReply,
    aiConfidence: decision.confidence,
    aiDecision: autoSend ? "DEMO_AUTO_SENT" : "NEEDS_REVIEW",
    aiDecisionReason: existing?.autoReplyPaused ? "Razgovor vodi čovjek; AI je pauziran." : !client.whatsappAutoReplyEnabled ? "Autopilot je isključen. Prikazan je AI prijedlog." : decision.reason,
    needsHumanReview: !autoSend,
    autoReplyPaused: Boolean(existing?.autoReplyPaused || decision.decision === "NEEDS_REVIEW"),
    lastMessageAt: now
  };
  const messages = [
    { direction: "INBOUND" as const, channel: "WHATSAPP" as const, text: message, from: "demo-gost", createdAt: now, providerPayload: { source: "manual_demo" } },
    ...(autoSend ? [{ direction: "OUTBOUND" as const, channel: "WHATSAPP" as const, text: decision.suggestedReply, from: "demo-ai", createdAt: new Date(now.getTime() + 1), providerPayload: { source: "manual_demo" } }] : [])
  ];
  if (existing) {
    await prisma.guestConversation.update({ where: { id: existing.id }, data: { ...data, messages: { create: messages } } });
  } else {
    await prisma.guestConversation.create({ data: {
      ...data, clientId: client.id, isDemo: true, channel: "WHATSAPP", guestName,
      apartmentName, messages: { create: messages }
    } });
  }
  revalidatePath("/client/whatsapp");
  redirect("/client/whatsapp?tab=conversations&created=1");
}

export async function setConversationAutomationAction(conversationId: string, paused: boolean) {
  const session = await requireIntakeClientSession();
  await prisma.guestConversation.updateMany({
    where: { id: conversationId, clientId: session.clientId, channel: "WHATSAPP" },
    data: {
      autoReplyPaused: paused,
      aiDecision: paused ? "HUMAN_TAKEOVER" : "WAITING_FOR_GUEST",
      aiDecisionReason: paused ? "Razgovor vodi član tima. AI neće automatski odgovarati." : "AI će provjeriti sljedeću poruku gosta.",
      // Resuming does not silently clear an unanswered guest request.
      ...(paused ? { status: "IN_PROGRESS" as const } : {})
    }
  });
  revalidatePath("/client/whatsapp");
}

export async function markConversationStatusAction(conversationId: string, status: GuestConversationStatus) {
  const session = await requireIntakeClientSession();
  await prisma.guestConversation.updateMany({
    where: {
      id: conversationId,
      clientId: session.clientId
    },
    data: {
      status,
      resolvedAt: status === "RESOLVED" ? new Date() : null,
      ...(status === "RESOLVED" ? { needsHumanReview: false } : {})
    }
  });

  revalidatePath("/client");
  revalidatePath("/client/whatsapp");
}

export async function deleteConversationAction(conversationId: string) {
  const session = await requireIntakeClientSession();
  await prisma.guestConversation.deleteMany({
    where: {
      id: conversationId,
      clientId: session.clientId
    }
  });

  revalidatePath("/client");
  revalidatePath("/client/whatsapp");
}

export async function clearWhatsAppInboxAction() {
  const session = await requireIntakeClientSession();
  await prisma.guestConversation.deleteMany({
    where: {
      clientId: session.clientId,
      channel: "WHATSAPP"
    }
  });

  revalidatePath("/client");
  revalidatePath("/client/whatsapp");
  redirect("/client/whatsapp?cleared=1");
}

export async function clearWhatsAppSystemMessagesAction() {
  const session = await requireIntakeClientSession();
  await prisma.guestMessage.deleteMany({
    where: {
      direction: "INTERNAL",
      channel: "WHATSAPP",
      conversation: {
        clientId: session.clientId
      }
    }
  });

  revalidatePath("/client");
  revalidatePath("/client/whatsapp");
  redirect("/client/whatsapp?errors_cleared=1");
}

export async function updateWhatsAppAutomationAction(formData: FormData) {
  const session = await requireIntakeClientSession();
  const enabled = formData.get("whatsappAutoReplyEnabled") === "on";
  const threshold = clampNumber(formData.get("whatsappAutoReplyConfidenceThreshold"), 50, 98, 82);
  const humanReviewKeywords = cleanOptional(formData.get("whatsappHumanReviewKeywords"));

  await prisma.client.update({
    where: { id: session.clientId },
    data: {
      whatsappAutoReplyEnabled: enabled,
      whatsappAutoReplyConfidenceThreshold: threshold,
      whatsappHumanReviewKeywords: humanReviewKeywords
    }
  });

  revalidatePath("/client");
  revalidatePath("/client/whatsapp");
  redirect("/client/whatsapp?tab=settings&settings_saved=1");
}

export async function createKnowledgeItemAction(formData: FormData) {
  const session = await requireIntakeClientSession();
  const title = String(formData.get("title") || "").trim();
  const category = cleanOptional(formData.get("category"));
  const content = String(formData.get("content") || "").trim();
  const exampleQuestion = cleanOptional(formData.get("exampleQuestion"));
  const exampleAnswer = cleanOptional(formData.get("exampleAnswer"));
  const expiresAt = cleanDate(formData.get("expiresAt"));

  if (!title || !content) {
    redirect("/client/whatsapp?tab=knowledge&knowledge_error=missing");
  }

  await prisma.guestKnowledgeItem.create({
    data: {
      clientId: session.clientId,
      title,
      category,
      content,
      exampleQuestion,
      exampleAnswer,
      expiresAt
    }
  });

  revalidatePath("/client/whatsapp");
  redirect("/client/whatsapp?tab=knowledge&knowledge_saved=1");
}

export async function importChatKnowledgeAction(formData: FormData) {
  const session = await requireIntakeClientSession();
  const transcript = String(formData.get("transcript") || "").trim();
  if (!transcript) {
    redirect("/client/whatsapp?tab=teach&knowledge_error=missing");
  }

  const client = await prisma.client.findUnique({
    where: { id: session.clientId },
    select: { businessName: true }
  });
  if (!client) redirect("/login");

  const items = await extractGuestKnowledgeFromTranscript({
    businessName: client.businessName,
    transcript
  });

  if (!items.length) {
    redirect("/client/whatsapp?tab=teach&knowledge_error=missing");
  }

  await prisma.guestKnowledgeItem.createMany({
    data: items.map((item) => ({
      clientId: session.clientId,
      title: item.title,
      category: item.category || null,
      content: item.content,
      exampleQuestion: item.exampleQuestion || null,
      exampleAnswer: item.exampleAnswer || null,
      isActive: false
    }))
  });

  revalidatePath("/client/whatsapp");
  redirect(`/client/whatsapp?tab=knowledge&knowledge_imported=${items.length}`);
}

export async function updateKnowledgeItemAction(knowledgeItemId: string, formData: FormData) {
  const session = await requireIntakeClientSession();
  const title = String(formData.get("title") || "").trim();
  const category = cleanOptional(formData.get("category"));
  const content = String(formData.get("content") || "").trim();
  const exampleQuestion = cleanOptional(formData.get("exampleQuestion"));
  const exampleAnswer = cleanOptional(formData.get("exampleAnswer"));
  const expiresAt = cleanDate(formData.get("expiresAt"));

  if (!title || !content) {
    redirect("/client/whatsapp?tab=knowledge&knowledge_error=missing");
  }

  await prisma.guestKnowledgeItem.updateMany({
    where: {
      id: knowledgeItemId,
      clientId: session.clientId
    },
    data: {
      title,
      category,
      content,
      exampleQuestion,
      exampleAnswer,
      expiresAt,
      expiredAt: null
    }
  });

  revalidatePath("/client/whatsapp");
  redirect("/client/whatsapp?tab=knowledge&knowledge_updated=1");
}

export async function toggleKnowledgeItemAction(knowledgeItemId: string) {
  const session = await requireIntakeClientSession();
  const item = await prisma.guestKnowledgeItem.findFirst({
    where: {
      id: knowledgeItemId,
      clientId: session.clientId
    },
    select: { id: true, isActive: true }
  });
  if (!item) redirect("/client/whatsapp");

  await prisma.$transaction(async tx => {
    if (!item.isActive) {
      await tx.guestKnowledgeItem.updateMany({ where: { clientId: session.clientId, supersedesKnowledgeItemId: item.id }, data: { isActive: false } });
    }
    await tx.guestKnowledgeItem.update({ where: { id: item.id }, data: { isActive: !item.isActive } });
  });

  revalidatePath("/client/whatsapp");
}

export async function deleteKnowledgeItemAction(knowledgeItemId: string) {
  const session = await requireIntakeClientSession();
  await prisma.guestKnowledgeItem.deleteMany({
    where: {
      id: knowledgeItemId,
      clientId: session.clientId
    }
  });

  revalidatePath("/client/whatsapp");
}

export async function reviewGroupKnowledgeSuggestionAction(suggestionId: string, decision: "accept" | "reject", formData: FormData) {
  const session = await requireIntakeClientSession();
  const suggestion = await prisma.whatsAppKnowledgeSuggestion.findFirst({
    where: { id: suggestionId, clientId: session.clientId, status: "PENDING" }
  });
  if (!suggestion) redirect("/client/whatsapp?tab=group-learning");

  if (decision === "reject") {
    await prisma.whatsAppKnowledgeSuggestion.update({
      where: { id: suggestion.id },
      data: { status: "REJECTED", reviewedAt: new Date(), reviewedByUserId: session.userId }
    });
    revalidatePath("/client/whatsapp");
    redirect("/client/whatsapp?tab=group-learning&suggestion_rejected=1");
  }

  const title = String(formData.get("title") || "").trim();
  const category = cleanOptional(formData.get("category"));
  const content = String(formData.get("content") || "").trim();
  const exampleQuestion = cleanOptional(formData.get("exampleQuestion"));
  const exampleAnswer = cleanOptional(formData.get("exampleAnswer"));
  const expiresAt = cleanDate(formData.get("expiresAt")) || suggestion.expiresAt;
  if (!title || !content) redirect("/client/whatsapp?tab=group-learning&knowledge_error=missing");

  await prisma.$transaction(async (tx) => {
    if (suggestion.kind === "UPDATE" && suggestion.replacesKnowledgeItemId) {
      await tx.guestKnowledgeItem.updateMany({
        where: { id: suggestion.replacesKnowledgeItemId, clientId: session.clientId },
        data: { isActive: false }
      });
    }
    const item = await tx.guestKnowledgeItem.create({
      data: { clientId: session.clientId, title, category, content, exampleQuestion, exampleAnswer, isActive: true, supersedesKnowledgeItemId: suggestion.replacesKnowledgeItemId, expiresAt, sourceType: "whatsapp_group" }
    });
    await tx.whatsAppKnowledgeSuggestion.update({
      where: { id: suggestion.id },
      data: { status: "ACCEPTED", acceptedKnowledgeItemId: item.id, reviewedAt: new Date(), reviewedByUserId: session.userId }
    });
    await tx.auditLog.create({ data: {
      actorUserId: session.userId, actorName: session.username, actorRole: session.role,
      action: "WHATSAPP_GROUP_KNOWLEDGE_ACCEPTED", entityType: "GuestKnowledgeItem", entityId: item.id, entityLabel: title,
      details: { suggestionId: suggestion.id, groupId: suggestion.groupId, replacedKnowledgeItemId: suggestion.replacesKnowledgeItemId }
    }});
  });
  revalidatePath("/client/whatsapp");
  redirect("/client/whatsapp?tab=group-learning&suggestion_accepted=1");
}

export async function updateWhatsAppGroupAction(groupId: string, formData: FormData) {
  const session = await requireIntakeClientSession();
  const captureEnabled = formData.get("captureEnabled") === "on";
  const propertyName = cleanOptional(formData.get("propertyName"));
  const trustedSenderIds = [...new Set(formData.getAll("trustedSenderIds").map(String).map(value => value.trim()).filter(Boolean))].slice(0, 100);
  const senderLabels = Object.fromEntries(trustedSenderIds.map(senderId => [senderId, String(formData.get(`senderLabel:${senderId}`) || "").trim().slice(0, 100)]).filter(([, label]) => label));
  await prisma.whatsAppGroupSource.updateMany({
    where: { id: groupId, connection: { clientId: session.clientId } },
    data: { captureEnabled, propertyName, trustedSenderIds, senderLabels }
  });
  revalidatePath("/client/whatsapp");
  redirect("/client/whatsapp?tab=group-learning&group_saved=1");
}

export async function updateGroupAutomationAction(formData: FormData) {
  const session = await requireIntakeClientSession();
  const autoPublishEnabled = formData.get("autoPublishEnabled") === "on";
  const autoPublishThreshold = clampNumber(formData.get("autoPublishThreshold"), 90, 100, 97);
  const monthlyAiTokenLimit = clampNumber(formData.get("monthlyAiTokenLimit"), 10000, 10000000, 1000000);
  await prisma.whatsAppGroupConnection.updateMany({ where: { clientId: session.clientId }, data: { autoPublishEnabled, autoPublishThreshold, monthlyAiTokenLimit } });
  revalidatePath("/client/whatsapp");
  redirect("/client/whatsapp?tab=group-learning&settings_saved=1");
}

export async function markGroupNotificationsReadAction() {
  const session = await requireIntakeClientSession();
  await prisma.whatsAppGroupNotification.updateMany({ where: { clientId: session.clientId, readAt: null }, data: { readAt: new Date() } });
  revalidatePath("/client/whatsapp");
}

export async function requestWhatsAppRelinkAction() {
  const session = await requireIntakeClientSession();
  await prisma.whatsAppGroupConnection.updateMany({ where: { clientId: session.clientId }, data: { relinkRequestedAt: new Date(), status: "RECONNECTING", qrCode: null, qrExpiresAt: null } });
  revalidatePath("/client/whatsapp");
  redirect("/client/whatsapp?tab=group-learning&relink=1");
}

export async function restoreKnowledgeVersionAction(knowledgeItemId: string) {
  const session = await requireIntakeClientSession();
  const target = await prisma.guestKnowledgeItem.findFirst({ where: { id: knowledgeItemId, clientId: session.clientId } });
  if (!target) redirect("/client/whatsapp?tab=knowledge");
  await prisma.$transaction(async tx => {
    await tx.guestKnowledgeItem.updateMany({ where: { clientId: session.clientId, supersedesKnowledgeItemId: target.id }, data: { isActive: false } });
    await tx.guestKnowledgeItem.update({ where: { id: target.id }, data: { isActive: true } });
    await tx.auditLog.create({ data: { actorUserId: session.userId, actorName: session.username, actorRole: session.role, action: "KNOWLEDGE_VERSION_RESTORED", entityType: "GuestKnowledgeItem", entityId: target.id, entityLabel: target.title } });
  });
  revalidatePath("/client/whatsapp");
  redirect("/client/whatsapp?tab=knowledge&knowledge_updated=1");
}

export async function sendHumanReplyAndLearnAction(conversationId: string, formData: FormData) {
  const session = await requireIntakeClientSession();
  const replyText = String(formData.get("replyText") || "").trim();
  const shouldLearn = formData.get("learnFromReply") === "on";

  if (replyText.length > 4096) redirect("/client/whatsapp?send_error=too_long");
  if (!replyText) {
    redirect("/client/whatsapp?tab=review&send_error=missing_data");
  }

  const conversation = await prisma.guestConversation.findFirst({
    where: {
      id: conversationId,
      clientId: session.clientId
    },
    include: {
      client: {
        select: {
          businessName: true,
          phoneNumber: true
        }
      },
      messages: {
        orderBy: { createdAt: "desc" },
        take: 20
      }
    }
  });

  if (!conversation || (!conversation.isDemo && !conversation.guestPhone)) {
    revalidatePath("/client/whatsapp");
    redirect("/client/whatsapp?tab=review&send_error=missing_data");
  }

  conversation.messages.reverse();
  const paused = await pauseAndValidateReply(conversation.id, session.clientId);
  let learningSaved = false;
  let learningFailed = false;
  let acceptedByProvider = false;
  try {
    const result = conversation.isDemo ? { providerMessageId: null, raw: { source: "manual_demo" } } : await sendWhatsAppTextMessage({
      from: conversation.client.phoneNumber,
      to: conversation.guestPhone!,
      text: replyText,
      callbackData: `guestConversation:${conversation.id}`
    });

    acceptedByProvider = true;
    await prisma.$transaction([
      prisma.guestMessage.create({
        data: {
          conversationId: conversation.id,
          direction: "OUTBOUND",
          channel: "WHATSAPP",
          from: conversation.client.phoneNumber,
          to: conversation.guestPhone!,
          text: replyText,
          providerMessageId: result.providerMessageId,
          providerPayload: {
            source: conversation.isDemo ? "manual_demo" : "infobip_whatsapp_human_reply",
            response: result.raw
          }
        }
      }),
      prisma.guestConversation.updateMany({
        where: { id: conversation.id, updatedAt: paused.updatedAt },
        data: {
          status: "IN_PROGRESS",
          autoReplyPaused: true,
          suggestedReply: replyText,
          needsHumanReview: false,
          aiDecision: "HUMAN_SENT",
          aiDecisionReason: "Čovjek je odgovorio. AI ostaje pauziran do ručnog uključivanja.",
          lastMessageAt: new Date()
        }
      })
    ]);

    if (shouldLearn) {
      try {
        const transcript = buildLearningTranscript(conversation, replyText);
        const items = await extractGuestKnowledgeFromTranscript({
          businessName: conversation.client.businessName,
          transcript
        });

        if (items.length) {
          await prisma.guestKnowledgeItem.createMany({
            data: items.map((item) => ({
              clientId: session.clientId,
              title: item.title,
              category: item.category || conversation.category || "Naučeno iz ljudskog odgovora",
              content: item.content,
              exampleQuestion: item.exampleQuestion || latestInboundText(conversation.messages) || null,
              exampleAnswer: item.exampleAnswer || replyText,
              isActive: false
            }))
          });

          learningSaved = true;
          await prisma.guestMessage.create({
            data: {
              conversationId: conversation.id,
              direction: "INTERNAL",
              channel: "WHATSAPP",
              text: `Dodano je ${items.length} neaktivnih prijedloga znanja. Pregledajte ih prije aktivacije.`
            }
          });
        } else {
          learningFailed = true;
        }
      } catch {
        learningFailed = !learningSaved;
        await prisma.guestMessage.create({ data: {
          conversationId: conversation.id, direction: "INTERNAL", channel: "WHATSAPP",
          text: "Odgovor je poslan, ali prijedlog znanja nije spremljen. Znanje možete dodati ručno."
        } }).catch(() => undefined);
      }
    }
  } catch (error) {
    await prisma.guestMessage.create({
      data: {
        conversationId: conversation.id,
        direction: "INTERNAL",
        channel: "WHATSAPP",
        text: acceptedByProvider ? "Odgovor je prihvaćen, ali spremanje nije dovršeno. Provjerite isporuku prije ponovnog slanja." : "Slanje nije potvrđeno. Provjerite isporuku prije ponovnog slanja.",
        providerPayload: {
          source: "infobip_whatsapp_human_reply",
          error: error instanceof Error ? error.message : String(error)
        }
      }
    }).catch(() => undefined);
    await prisma.guestConversation.updateMany({
      where: { id: conversation.id },
      data: { autoReplyPaused: true, needsHumanReview: true, aiDecision: "SEND_UNCONFIRMED" }
    });
    revalidatePath("/client");
    revalidatePath("/client/whatsapp");
    redirect("/client/whatsapp?tab=review&send_error=unconfirmed");
  }

  revalidatePath("/client");
  revalidatePath("/client/whatsapp");
  const sent = conversation.isDemo ? "demo" : "accepted";
  redirect(learningSaved ? `/client/whatsapp?tab=knowledge&learned=1&sent=${sent}` : `/client/whatsapp?tab=conversations&conversation=${encodeURIComponent(conversation.id)}&sent=${sent}${learningFailed ? "&learning_error=1" : ""}`);
}

export async function sendSuggestedReplyAction(conversationId: string) {
  const session = await requireIntakeClientSession();
  const conversation = await prisma.guestConversation.findFirst({
    where: { id: conversationId, clientId: session.clientId },
    select: { suggestedReply: true }
  });
  if (!conversation?.suggestedReply) redirect("/client/whatsapp?send_error=missing_data");
  const formData = new FormData();
  formData.set("replyText", conversation.suggestedReply);
  await sendHumanReplyAndLearnAction(conversationId, formData);
}

async function pauseAndValidateReply(conversationId: string, clientId: string) {
  const conversation = await prisma.guestConversation.findFirst({
    where: { id: conversationId, clientId },
    include: { messages: { where: { direction: "INBOUND" }, orderBy: { createdAt: "desc" }, take: 1 } }
  });
  if (!conversation) redirect("/client/whatsapp");
  if (!conversation.isDemo) {
    const receivedAt = conversation.messages[0]?.createdAt;
    if (!isWhatsAppWindowOpen(receivedAt)) {
      redirect("/client/whatsapp?send_error=window_closed");
    }
  }
  return prisma.guestConversation.update({ where: { id: conversationId }, data: { autoReplyPaused: true } });
}

async function requireIntakeClientSession() {
  const session = await getSession();
  if (!session) redirect("/login");
  if (session.role !== "CLIENT") redirect("/overview");
  if (!session.clientId) redirect("/login");

  const client = await prisma.client.findUnique({
    where: { id: session.clientId },
    select: { productType: true, isActive: true }
  });
  if (!client?.isActive) redirect("/login");
  if (client.productType !== "WHATSAPP_SUPPORT") redirect("/client");

  return session as typeof session & { clientId: string };
}

function cleanOptional(value: FormDataEntryValue | null) {
  const text = String(value || "").trim();
  return text || null;
}

function cleanDate(value: FormDataEntryValue | null) {
  const text = String(value || "").trim();
  if (!text) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(text);
  if (!match) return null;
  const wallClockUtc = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]), Number(match[4]), Number(match[5]));
  const probe = new Date(wallClockUtc);
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Zagreb", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(probe).map(part => [part.type, part.value]));
  const offset = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute)) - wallClockUtc;
  const date = new Date(wallClockUtc - offset);
  return Number.isFinite(date.getTime()) ? date : null;
}

function clampNumber(value: FormDataEntryValue | null, min: number, max: number, fallback: number) {
  const parsed = Number.parseInt(String(value || ""), 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

function buildLearningTranscript(
  conversation: {
    subject: string | null;
    category: string | null;
    aiSummary: string | null;
    messages: Array<{ direction: string; text: string }>;
  },
  replyText: string
) {
  const previous = conversation.messages
    .filter((message) => message.direction === "INBOUND" || message.direction === "OUTBOUND")
    .map((message) => `${message.direction === "INBOUND" ? "Gost" : "Tim"}: ${message.text}`)
    .join("\n");

  return [
    conversation.category ? `Kategorija: ${conversation.category}` : null,
    conversation.subject ? `Tema: ${conversation.subject}` : null,
    conversation.aiSummary ? `Sažetak: ${conversation.aiSummary}` : null,
    previous,
    `Tim: ${replyText}`,
    "Zadatak: iz ovog ljudskog odgovora nauči kako ubuduće odgovarati na sličan upit."
  ]
    .filter(Boolean)
    .join("\n\n");
}

function latestInboundText(messages: Array<{ direction: string; text: string }>) {
  return [...messages].reverse().find((message) => message.direction === "INBOUND")?.text || "";
}
