import "dotenv/config";
import express from "express";
import { randomUUID } from "node:crypto";
import { processGuestAutoReply } from "../shared/whatsapp-autopilot.js";
import { findClientByPhoneNumber } from "../shared/booking.js";
import { prisma } from "../shared/db.js";

const app = express();
const port = Number(process.env.PORT || 3000);
const host = process.env.HOST || "127.0.0.1";

const INFOBIP_BASE_URL = stripTrailingSlash(process.env.INFOBIP_BASE_URL || "");
const INFOBIP_API_KEY = process.env.INFOBIP_API_KEY || "";
const INFOBIP_AUTH_SCHEME = process.env.INFOBIP_AUTH_SCHEME || "App";
const INFOBIP_MEDIA_STREAM_CONFIG_ID = process.env.INFOBIP_MEDIA_STREAM_CONFIG_ID || "";
const INFOBIP_CALL_MODE = process.env.INFOBIP_CALL_MODE || "dialog_websocket";
const INFOBIP_WEBSOCKET_ENDPOINT_CONFIG_ID =
  process.env.INFOBIP_WEBSOCKET_ENDPOINT_CONFIG_ID || INFOBIP_MEDIA_STREAM_CONFIG_ID;
const ALLOW_UNCONFIGURED_CALLS = process.env.ALLOW_UNCONFIGURED_CALLS === "true";
const HANGUP_UNCONFIGURED_CALLS = process.env.HANGUP_UNCONFIGURED_CALLS !== "false";
const START_MEDIA_ON_ESTABLISHED = process.env.START_MEDIA_ON_ESTABLISHED !== "false";
const INFOBIP_REPLACE_MEDIA = process.env.INFOBIP_REPLACE_MEDIA !== "false";
const INFOBIP_WEBHOOK_SECRET = process.env.INFOBIP_WEBHOOK_SECRET || "";
const INTERNAL_API_TOKEN = process.env.INTERNAL_API_TOKEN || "";
const INFOBIP_REQUEST_TIMEOUT_MS = Number(process.env.INFOBIP_REQUEST_TIMEOUT_MS || 8000);
const CALL_CACHE_TTL_MS = Number(process.env.CALL_CACHE_TTL_MS || 60 * 60 * 1000);

const answeredCalls = new Map();
const streamedCalls = new Map();
let shuttingDown = false;

app.use(express.json({ limit: "2mb" }));
app.disable("x-powered-by");
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Cache-Control", "no-store");
  next();
});

app.get("/health", (req, res) => {
  res.json({
    ok: true,
    service: "calls-backend",
    uptimeSeconds: Math.round(process.uptime())
  });
});

app.post("/internal/calls/:callId/hangup", (req, res) => {
  if (!isAuthorizedInternalRequest(req)) {
    log("warn", "Rejected internal hangup request with invalid token");
    return res.status(401).json({ ok: false });
  }

  const callId = req.params.callId;
  hangupCall(callId, req.body || {})
    .then((response) => res.json({ ok: true, response }))
    .catch((error) => {
      log("error", "Internal hangup request failed", {
        callId,
        source: req.body?.source,
        error: serializeError(error)
      });
      res.status(502).json({ ok: false, error: error.message });
    });
});

app.post("/webhooks/infobip", (req, res) => {
  if (!isAuthorizedWebhook(req)) {
    log("warn", "Rejected webhook with invalid secret");
    return res.status(401).json({ ok: false });
  }

  // Acknowledge immediately. Calls APIs are event-driven, and slow webhook
  // responses can cause retries or call setup delays.
  res.status(200).json({ ok: true });

  handleInfobipEvent(req.body).catch((error) => {
    log("error", "Unhandled event processing error", { error: serializeError(error) });
  });
});

app.post("/webhooks/infobip/sms", (req, res) => {
  if (!isAuthorizedWebhook(req)) {
    log("warn", "Rejected SMS webhook with invalid secret");
    return res.status(401).json({ ok: false });
  }

  res.status(200).json({ ok: true });

  handleInfobipSmsWebhook(req.body).catch((error) => {
    log("error", "Unhandled SMS webhook processing error", { error: serializeError(error) });
  });
});

app.post("/webhooks/infobip/whatsapp", (req, res) => {
  if (!isAuthorizedWebhook(req)) {
    log("warn", "Rejected WhatsApp webhook with invalid secret");
    return res.status(401).json({ ok: false });
  }

  res.status(200).json({ ok: true });

  handleInfobipWhatsAppWebhook(req.body).catch((error) => {
    log("error", "Unhandled WhatsApp webhook processing error", { error: serializeError(error) });
  });
});

app.use((error, req, res, next) => {
  if (error instanceof SyntaxError && "body" in error) {
    log("warn", "Malformed webhook JSON", { path: req.path, error: error.message });
    return res.status(400).json({ ok: false, error: "invalid_json" });
  }
  next(error);
});

const server = app.listen(port, host, () => {
  assertRequiredEnv();
  log("info", `calls-backend listening on ${host}:${port}`);
});

const cleanupTimer = setInterval(cleanupCallCaches, 10 * 60 * 1000);
cleanupTimer.unref();

process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
process.on("unhandledRejection", (error) => {
  log("error", "Unhandled promise rejection", { error: serializeError(error) });
});
process.on("uncaughtException", (error) => {
  log("error", "Uncaught exception", { error: serializeError(error) });
  shutdown();
});

async function handleInfobipEvent(payload) {
  const eventType = extractEventType(payload);
  const callId = extractCallId(payload);

  log("info", "Infobip event received", {
    eventType,
    callId,
    from: maskPhone(payload?.from || payload?.properties?.from),
    to: maskPhone(payload?.to || payload?.properties?.to)
  });

  if (eventType?.startsWith("DIALOG_")) {
    handleDialogEvent(eventType, payload);
    return;
  }

  if (!eventType || !callId) {
    log("warn", "Ignoring event without type or callId", { payload });
    return;
  }

  if (eventType === "CALL_RECEIVED") {
    if (answeredCalls.has(callId)) {
      log("info", "CALL_RECEIVED already answered", { callId });
      return;
    }
    answeredCalls.set(callId, Date.now());

    if (INFOBIP_CALL_MODE === "dialog_websocket") {
      const client = await findClientForIncomingCall(payload);
      if (!client && !ALLOW_UNCONFIGURED_CALLS) {
        await handleUnconfiguredCall(callId, payload);
        return;
      }
      await createDialogWithWebsocket(callId, client, payload);
      return;
    }

    await answerCall(callId);
    return;
  }

  if (eventType === "CALL_ESTABLISHED") {
    if (INFOBIP_CALL_MODE === "dialog_websocket") return;
    if (!START_MEDIA_ON_ESTABLISHED) return;
    if (streamedCalls.has(callId)) {
      log("info", "Media stream already started", { callId });
      return;
    }
    streamedCalls.set(callId, Date.now());
    await startMediaStream(callId);
    return;
  }

  if (eventType === "CALL_FAILED" || eventType === "CALL_FINISHED") {
    answeredCalls.delete(callId);
    streamedCalls.delete(callId);
    log("info", "Call ended", {
      callId,
      eventType,
      errorCode: payload?.properties?.errorCode,
      errorDetails: payload?.properties?.errorDetails
    });
  }
}

function handleDialogEvent(eventType, payload) {
  const dialog = payload?.properties?.dialog || {};
  log("info", "Dialog lifecycle event", {
    eventType,
    dialogId: payload?.dialogId || dialog?.id,
    state: dialog?.state,
    parentCallId: dialog?.parentCall?.id,
    childCallId: dialog?.childCall?.id,
    hangupSource: payload?.properties?.hangupSource,
    errorCode: payload?.properties?.errorCode?.name
  });
}

async function handleInfobipSmsWebhook(payload) {
  const messages = extractSmsMessages(payload);

  log("info", "Infobip SMS webhook received", {
    messages: messages.length
  });

  for (const message of messages) {
    if (!message.text || !message.from) {
      log("warn", "Ignoring SMS webhook item without text or sender", {
        from: maskPhone(message.from),
        to: maskPhone(message.to),
        hasText: Boolean(message.text)
      });
      continue;
    }

    const from = normalizeSmsPhone(message.from);
    const to = normalizeSmsPhone(message.to);
    const lead = await findLeadForSmsReply(from);

    await prisma.smsMessage.create({
      data: {
        leadId: lead?.id || null,
        direction: "INBOUND",
        status: "RECEIVED",
        from,
        to,
        sender: message.sender || null,
        text: message.text,
        providerMessageId: message.providerMessageId || null,
        providerPayload: payload || null,
        receivedAt: message.receivedAt || new Date()
      }
    });

    if (lead) {
      await prisma.lead.update({
        where: { id: lead.id },
        data: {
          status: lead.status === "WON" || lead.status === "LOST" ? lead.status : "QUALIFIED",
          contactedAt: lead.contactedAt || new Date(),
          note: appendLeadNote(lead.note, `SMS odgovor: ${message.text}`)
        }
      });
    }

    log("info", "Inbound SMS saved", {
      leadId: lead?.id || null,
      from: maskPhone(from),
      to: maskPhone(to)
    });
  }
}

async function handleInfobipWhatsAppWebhook(payload) {
  const messages = extractWhatsAppMessages(payload);

  log("info", "Infobip WhatsApp webhook received", {
    messages: messages.length
  });

  for (const message of messages) {
    if (!message.text || !message.from) {
      const deliverySaved = await saveWhatsAppDeliveryStatus(message, payload);
      if (deliverySaved) continue;

      log("warn", "Ignoring WhatsApp webhook item without text or sender", {
        from: maskPhone(message.from),
        to: maskPhone(message.to),
        hasText: Boolean(message.text)
      });
      continue;
    }

    const client = await findClientByPhoneNumber(normalizePhoneNumber(message.to));
    if (!client) {
      log("warn", "No client found for WhatsApp sender number", {
        from: maskPhone(message.from),
        to: maskPhone(message.to)
      });
      continue;
    }

    const analysis = analyzeGuestMessageForInbox({
      text: message.text,
      businessName: client.businessName,
      guestName: message.guestName,
      guestPhone: normalizeSmsPhone(message.from),
      apartmentName: message.apartmentName
    });

    const savedConversation = await saveInboundWhatsAppInquiry({
      client,
      message,
      analysis,
      payload
    });

    if (!savedConversation) continue;

    log("info", "Inbound WhatsApp inquiry saved", {
      clientId: client.id,
      conversationId: savedConversation.id,
      category: analysis.category,
      priority: analysis.priority,
      from: maskPhone(message.from),
      to: maskPhone(message.to)
    });

    await processGuestAutoReply({
      prisma,
      sendTextMessage: sendInfobipWhatsAppText,
      client,
      inboundMessageId: savedConversation.inboundMessageId,
      conversationId: savedConversation.id,
      incomingText: message.text,
      fallbackAnalysis: analysis
    });
  }
}

async function saveWhatsAppDeliveryStatus(message, payload) {
  const status = normalizeText(firstDefined(message.status, message.statusName, message.statusGroup, message.errorName));
  const isFailure = ["failed", "rejected", "undeliverable", "expired"].some((item) => status.includes(item));
  if (!isFailure) return false;

  const conversationId = extractConversationIdFromCallback(message.callbackData);
  if (!conversationId && !message.providerMessageId) return false;

  const conversation = conversationId
    ? await prisma.guestConversation.findUnique({
        where: { id: conversationId },
        select: { id: true }
      })
    : await prisma.guestMessage
        .findFirst({
          where: { providerMessageId: message.providerMessageId },
          select: { conversationId: true }
        })
        .then((item) => (item ? { id: item.conversationId } : null));

  if (!conversation) return false;

  const reason = firstDefined(message.reason, message.errorText, message.statusDescription, message.statusName, message.status);
  await prisma.guestMessage.create({
    data: {
      conversationId: conversation.id,
      direction: "INTERNAL",
      channel: "WHATSAPP",
      text: `WhatsApp poruka nije dostavljena: ${reason || "Infobip je vratio grešku isporuke."}`,
      providerMessageId: message.providerMessageId || null,
      providerPayload: payload || null
    }
  });

  log("warn", "WhatsApp delivery failure saved", {
    conversationId: conversation.id,
    providerMessageId: message.providerMessageId || null,
    status: message.status || null,
    reason: reason || null
  });

  await prisma.guestConversation.update({
    where: { id: conversation.id },
    data: { needsHumanReview: true, autoReplyPaused: true, aiDecision: "SEND_FAILED", aiDecisionReason: reason || "Poruka nije dostavljena." }
  });
  return true;
}

async function saveInboundWhatsAppInquiry({ client, message, analysis, payload }) {
  const guestPhone = normalizeSmsPhone(message.from) || null;
  const senderPhone = normalizeSmsPhone(message.to) || null;
  const receivedAt = message.receivedAt || new Date();

  if (message.providerMessageId) {
    const duplicate = await prisma.guestMessage.findFirst({
      where: { providerMessageId: message.providerMessageId },
      select: { id: true, conversationId: true }
    });

    if (duplicate) {
      log("info", "Ignoring duplicate WhatsApp webhook message", {
        clientId: client.id,
        conversationId: duplicate.conversationId,
        providerMessageId: message.providerMessageId
      });
      return null;
    }
  }

  const existingConversation = guestPhone
    ? await prisma.guestConversation.findFirst({
        where: {
          clientId: client.id,
          channel: "WHATSAPP",
          isDemo: false,
          guestPhone,
          status: { in: ["OPEN", "IN_PROGRESS"] }
        },
        orderBy: { lastMessageAt: "desc" },
        select: {
          id: true,
          priority: true,
          guestName: true,
          apartmentName: true
        }
      })
    : null;

  const inboundMessageId = randomUUID();
  const messageCreate = {
    id: inboundMessageId,
    direction: "INBOUND",
    channel: "WHATSAPP",
    from: guestPhone || message.from,
    to: senderPhone || message.to,
    text: message.text,
    providerMessageId: message.providerMessageId || null,
    providerPayload: payload || null,
    createdAt: receivedAt
  };

  if (existingConversation) {
    const saved = await prisma.guestConversation.update({
      where: { id: existingConversation.id },
      data: {
        status: "OPEN",
        priority: strongestPriority(existingConversation.priority, analysis.priority),
        guestName: message.guestName || existingConversation.guestName || null,
        apartmentName: message.apartmentName || existingConversation.apartmentName || null,
        category: analysis.category,
        subject: analysis.subject,
        aiSummary: analysis.aiSummary,
        suggestedReply: analysis.suggestedReply,
      needsHumanReview: true,
        lastMessageAt: receivedAt,
        messages: {
          create: messageCreate
        }
      },
      select: { id: true }
    });
    return { ...saved, inboundMessageId };
  }

  const saved = await prisma.guestConversation.create({
    data: {
      clientId: client.id,
      channel: "WHATSAPP",
      status: "OPEN",
      priority: analysis.priority,
      guestName: message.guestName || null,
      guestPhone,
      apartmentName: message.apartmentName || null,
      category: analysis.category,
      subject: analysis.subject,
      aiSummary: analysis.aiSummary,
      suggestedReply: analysis.suggestedReply,
      needsHumanReview: true,
      lastMessageAt: receivedAt,
      messages: {
        create: messageCreate
      }
    },
    select: { id: true }
  });
  return { ...saved, inboundMessageId };
}

async function answerCall(callId) {
  const response = await infobipFetch(`/calls/1/calls/${encodeURIComponent(callId)}/answer`, {});
  log("info", "Answer call requested", { callId, response });
}

async function hangupCall(callId, metadata = {}) {
  const response = await infobipFetch(`/calls/1/calls/${encodeURIComponent(callId)}/hangup`, {});
  log("info", "Hangup call requested", {
    callId,
    source: metadata.source,
    connectionId: metadata.connectionId,
    response
  });
  return response;
}

async function handleUnconfiguredCall(callId, payload) {
  log("warn", "No active client for incoming number; AI dialog will not be created", {
    callId,
    from: maskPhone(payload?.from || payload?.properties?.from),
    to: maskPhone(payload?.to || payload?.properties?.to),
    hangupEnabled: HANGUP_UNCONFIGURED_CALLS
  });

  if (!HANGUP_UNCONFIGURED_CALLS) return;

  try {
    const response = await infobipFetch(`/calls/1/calls/${encodeURIComponent(callId)}/hangup`, {});
    log("info", "Unconfigured call hangup requested", { callId, response });
  } catch (error) {
    log("error", "Failed to hang up unconfigured call", {
      callId,
      error: serializeError(error)
    });
  }
}

async function createDialogWithWebsocket(callId, client = null, payload = null) {
  const websocketEndpointConfigId =
    client?.infobipWebsocketEndpointConfigId || INFOBIP_WEBSOCKET_ENDPOINT_CONFIG_ID;

  if (!websocketEndpointConfigId) {
    log("error", "Cannot create dialog: INFOBIP_WEBSOCKET_ENDPOINT_CONFIG_ID is missing", { callId });
    return;
  }

  // For conversational AI, the WebSocket endpoint must be a participant in a
  // dialog. Starting a media stream on the caller leg is useful for monitoring
  // or media replacement, but it does not behave like a second speaker.
  const callerPhone = normalizePhoneNumber(
    payload?.from || payload?.properties?.from || payload?.call?.from || payload?.properties?.call?.from || ""
  );
  const customData = compactObject({
    parentCallId: callId,
    clientId: client?.id,
    callerPhone
  });

  const body = {
    parentCallId: callId,
    childCallRequest: {
      endpoint: {
        type: "WEBSOCKET",
        websocketEndpointConfigId
      }
    }
  };
  if (Object.keys(customData).length) {
    body.childCallRequest.customData = customData;
  }

  let response;
  try {
    response = await infobipFetch("/calls/1/dialogs", body);
  } catch (error) {
    if (!Object.keys(customData).length) throw error;
    log("warn", "Dialog with customData failed; retrying without customData", {
      callId,
      error: serializeError(error)
    });
    const fallbackBody = {
      parentCallId: callId,
      childCallRequest: {
        endpoint: {
          type: "WEBSOCKET",
          websocketEndpointConfigId
        }
      }
    };
    response = await infobipFetch("/calls/1/dialogs", fallbackBody);
  }
  log("info", "Dialog with WebSocket endpoint requested", {
    callId,
    clientId: client?.id,
    businessName: client?.businessName,
    callerPhone: maskPhone(callerPhone),
    websocketEndpointConfigId,
    response: summarizeDialogResponse(response)
  });

  await createPendingCallRecord({
    client,
    parentCallId: callId,
    callerPhone,
    calledPhone: normalizePhoneNumber(
      payload?.to || payload?.properties?.to || payload?.call?.to || payload?.properties?.call?.to || ""
    ),
    dialog: response
  });
}

async function startMediaStream(callId) {
  if (!INFOBIP_MEDIA_STREAM_CONFIG_ID) {
    log("error", "Cannot start media stream: INFOBIP_MEDIA_STREAM_CONFIG_ID is missing", { callId });
    return;
  }

  const body = {
    mediaStream: {
      audioProperties: {
        mediaStreamConfigId: INFOBIP_MEDIA_STREAM_CONFIG_ID,
        replaceMedia: INFOBIP_REPLACE_MEDIA
      }
    }
  };

  const response = await infobipFetch(
    `/calls/1/calls/${encodeURIComponent(callId)}/start-media-stream`,
    body
  );
  log("info", "Start media stream requested", { callId, response });
}

async function infobipFetch(path, body) {
  if (!INFOBIP_BASE_URL || !INFOBIP_API_KEY) {
    throw new Error("Missing INFOBIP_BASE_URL or INFOBIP_API_KEY");
  }

  const url = `${INFOBIP_BASE_URL}${path}`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), INFOBIP_REQUEST_TIMEOUT_MS);

  let response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `${INFOBIP_AUTH_SCHEME} ${INFOBIP_API_KEY}`,
        Accept: "application/json",
        "Content-Type": "application/json"
      },
      body: JSON.stringify(body || {}),
      signal: controller.signal
    });
  } finally {
    clearTimeout(timeout);
  }

  const text = await response.text();
  const parsed = safeJsonParse(text) ?? text;

  if (!response.ok) {
    const error = new Error(`Infobip API ${response.status} ${response.statusText}`);
    error.details = parsed;
    throw error;
  }

  return parsed;
}

async function sendInfobipWhatsAppText({ from, to, text, callbackData }) {
  const body = {
    from: normalizeSmsPhone(from),
    to: normalizeSmsPhone(to),
    content: { text },
    callbackData: callbackData || undefined
  };

  const response = await infobipFetch("/whatsapp/1/message/text", body);
  return {
    providerMessageId: response?.messages?.[0]?.messageId || response?.messageId || response?.bulkId || null,
    raw: response
  };
}

function extractEventType(payload) {
  return payload?.type || payload?.eventType || payload?.event || payload?.properties?.type || null;
}

function extractCallId(payload) {
  return payload?.callId || payload?.id || payload?.properties?.callId || payload?.call?.id || null;
}

async function findClientForIncomingCall(payload) {
  const calledNumber = normalizePhoneNumber(
    payload?.to || payload?.properties?.to || payload?.call?.to || payload?.properties?.call?.to || ""
  );

  if (!calledNumber) {
    log("warn", "Incoming call has no called number; using fallback websocket config");
    return null;
  }

  try {
    const client = await findClientByPhoneNumber(calledNumber);
    if (!client) {
      log("warn", "No active client found for called number; using fallback websocket config", {
        calledNumber
      });
    }
    return client;
  } catch (error) {
    log("error", "Failed looking up client for incoming call", {
      calledNumber,
      error: serializeError(error)
    });
    return null;
  }
}

function normalizePhoneNumber(value) {
  return String(value || "").replace(/[^\d]/g, "");
}

function normalizeSmsPhone(value) {
  const raw = String(value || "").trim();
  if (!raw) return "";
  const normalized = raw.replace(/[^\d+]/g, "").replace(/^00385/, "+385");
  const digits = normalized.replace(/[^\d]/g, "");
  if (!digits) return "";
  if (digits.startsWith("385")) return digits;
  if (digits.startsWith("0")) return `385${digits.slice(1)}`;
  return digits;
}

async function findLeadForSmsReply(phone) {
  const variants = phoneVariants(phone);
  if (!variants.length) return null;

  return prisma.lead.findFirst({
    where: {
      OR: variants.map((variant) => ({ phone: { contains: variant } }))
    },
    orderBy: { updatedAt: "desc" }
  });
}

function phoneVariants(value) {
  const digits = String(value || "").replace(/[^\d]/g, "");
  const variants = new Set();
  if (digits) variants.add(digits);
  if (digits.startsWith("385")) variants.add(`0${digits.slice(3)}`);
  if (digits.startsWith("0")) variants.add(`385${digits.slice(1)}`);
  return Array.from(variants).filter((variant) => variant.length >= 6);
}

function appendLeadNote(note, addition) {
  const current = String(note || "").trim();
  const entry = `[${new Date().toISOString()}] ${addition}`.slice(0, 1000);
  return current ? `${current}\n${entry}`.slice(-4000) : entry;
}

function extractSmsMessages(payload) {
  const candidates = Array.isArray(payload?.results)
    ? payload.results
    : Array.isArray(payload?.messages)
      ? payload.messages
      : Array.isArray(payload)
        ? payload
        : [payload];

  return candidates.map((item) => ({
    from: firstDefined(
      item?.from,
      item?.sender,
      item?.message?.from,
      item?.properties?.from,
      item?.source
    ),
    to: firstDefined(
      item?.to,
      item?.destination,
      item?.message?.to,
      item?.properties?.to,
      item?.recipient
    ),
    text: firstDefined(
      item?.text,
      item?.message?.text,
      item?.message?.content?.text,
      item?.content?.text,
      item?.body,
      item?.properties?.text
    ),
    sender: firstDefined(item?.sender, item?.from),
    providerMessageId: firstDefined(item?.messageId, item?.message?.messageId, item?.id),
    receivedAt: parseSmsDate(firstDefined(item?.receivedAt, item?.receivedAtDate, item?.callbackData?.receivedAt, item?.doneAt))
  }));
}

function extractWhatsAppMessages(payload) {
  const candidates = Array.isArray(payload?.results)
    ? payload.results
    : Array.isArray(payload?.messages)
      ? payload.messages
      : Array.isArray(payload)
        ? payload
        : [payload];

  return candidates.map((item) => {
    const contact = Array.isArray(item?.contacts) ? item.contacts[0] : null;
    return {
      from: firstDefined(
        item?.from,
        item?.sender,
        item?.message?.from,
        item?.properties?.from,
        item?.source,
        contact?.wa_id
      ),
      to: firstDefined(
        item?.to,
        item?.destination,
        item?.message?.to,
        item?.message?.destination,
        item?.properties?.to,
        item?.recipient,
        item?.message?.recipient
      ),
      text: extractMessageText(item),
      guestName: firstDefined(
        item?.guestName,
        item?.profile?.name,
        item?.message?.profile?.name,
        contact?.profile?.name,
        item?.contact?.profile?.name,
        item?.message?.contact?.profile?.name
      ),
      apartmentName: firstDefined(item?.apartmentName, item?.callbackData?.apartmentName),
      providerMessageId: firstDefined(item?.messageId, item?.message?.messageId, item?.message?.id, item?.id),
      callbackData: firstDefined(item?.callbackData, item?.message?.callbackData, item?.properties?.callbackData),
      status: firstDefined(item?.status?.groupName, item?.status?.name, item?.status, item?.message?.status),
      statusName: firstDefined(item?.status?.name, item?.message?.status?.name),
      statusDescription: firstDefined(item?.status?.description, item?.message?.status?.description),
      statusGroup: firstDefined(item?.status?.groupName, item?.message?.status?.groupName),
      errorName: firstDefined(item?.error?.name, item?.requestError?.serviceException?.messageId),
      errorText: firstDefined(
        item?.error?.description,
        item?.error?.text,
        item?.requestError?.serviceException?.text,
        item?.requestError?.serviceException?.message
      ),
      reason: firstDefined(item?.reason, item?.status?.description, item?.error?.description),
      receivedAt: parseSmsDate(
        firstDefined(
          item?.receivedAt,
          item?.receivedAtDate,
          item?.message?.receivedAt,
          item?.message?.timestamp,
          item?.timestamp,
          item?.doneAt
        )
      )
    };
  });
}

function extractMessageText(item) {
  const candidates = [
    item?.text,
    item?.message?.text,
    item?.message?.content?.text,
    item?.message?.content?.body,
    item?.content?.text,
    item?.content?.body,
    item?.body,
    item?.properties?.text
  ];

  for (const candidate of candidates) {
    if (typeof candidate === "string" && candidate.trim()) return candidate.trim();
    if (typeof candidate?.text === "string" && candidate.text.trim()) return candidate.text.trim();
    if (typeof candidate?.body === "string" && candidate.body.trim()) return candidate.body.trim();
  }

  return "";
}

function extractConversationIdFromCallback(value) {
  const text = String(value || "");
  const match = text.match(/guestConversation:([a-z0-9]+)/i);
  return match?.[1] || "";
}

function analyzeGuestMessageForInbox({ text, businessName, guestName, guestPhone, apartmentName }) {
  const normalized = normalizeText(text);
  const rules = [
    {
      category: "Hitno / ulazak u apartman",
      subject: "Gost ne može ući u apartman",
      priority: "HIGH",
      keywords: ["ne mogu uci", "ne mogu ući", "ne mozemo uci", "kod ne radi", "zakljucan", "zaključan", "locked out", "cannot get in", "code does not work", "code funktioniert nicht"],
      reply: `${greeting(guestName)} zaprimili smo Vaš hitan upit vezan uz ulazak u apartman. Proslijedit ćemo ga timu ${businessName} odmah kako bi se što prije provjerilo. Molimo Vas ostanite dostupni na ovom broju.`
    },
    {
      category: "WiFi",
      subject: "Upit za WiFi podatke",
      priority: "NORMAL",
      keywords: ["wifi", "wi-fi", "internet", "lozinka", "password", "mreza", "mreža"],
      reply: `${greeting(guestName)} zaprimili smo Vaš upit za WiFi${apartmentName ? ` za ${apartmentName}` : ""}. Tim će provjeriti podatke i poslati Vam ih ovdje u poruci.`
    },
    {
      category: "Parking",
      subject: "Upit za parking",
      priority: "NORMAL",
      keywords: ["parking", "parkirati", "garaza", "garaža", "auto", "vozilo"],
      reply: `${greeting(guestName)} zaprimili smo Vaš upit za parking${apartmentName ? ` za ${apartmentName}` : ""}. Provjerit ćemo najtočnije upute i javiti Vam ovdje.`
    },
    {
      category: "Check-in",
      subject: "Upit za check-in upute",
      priority: "NORMAL",
      keywords: ["check in", "check-in", "dolazak", "ulazak", "upute", "self check", "samostalni ulazak"],
      reply: `${greeting(guestName)} zaprimili smo Vaš upit za check-in${apartmentName ? ` za ${apartmentName}` : ""}. Poslat ćemo Vam upute za dolazak i ulazak čim ih potvrdimo.`
    },
    {
      category: "Kvar / održavanje",
      subject: "Gost prijavljuje problem u apartmanu",
      priority: "HIGH",
      keywords: ["kvar", "ne radi", "puklo", "curi", "voda", "struja", "klima", "bojler", "problem", "pokvareno"],
      reply: `${greeting(guestName)} žao nam je zbog problema. Zaprimili smo prijavu i proslijedit ćemo je timu za provjeru. Molimo Vas napišite još kratko što se točno dogodilo i u kojem ste apartmanu.`
    },
    {
      category: "Čišćenje",
      subject: "Upit vezan uz čišćenje",
      priority: "NORMAL",
      keywords: ["ciscenje", "čišćenje", "prljavo", "rucnici", "ručnici", "posteljina", "spremljeno"],
      reply: `${greeting(guestName)} hvala na poruci. Zaprimili smo upit vezan uz čišćenje i proslijedit ćemo ga zaduženom timu.`
    }
  ];
  const matchedRule = rules.find((rule) =>
    rule.keywords.some((keyword) => normalized.includes(normalizeText(keyword)))
  );
  const category = matchedRule?.category || "Opći upit gosta";
  const subject = matchedRule?.subject || "Novi upit gosta";
  const priority = matchedRule?.priority || "NORMAL";
  const suggestedReply =
    matchedRule?.reply ||
    `${greeting(guestName)} hvala Vam na poruci. Zaprimili smo Vaš upit i proslijedit ćemo ga timu ${businessName} kako bi Vam se javili s točnim informacijama.`;

  return {
    category,
    subject,
    priority,
    suggestedReply,
    aiSummary: [
      guestName ? `Gost: ${guestName}` : null,
      guestPhone ? `Kontakt: ${guestPhone}` : null,
      apartmentName ? `Apartman: ${apartmentName}` : null,
      `Kategorija: ${category}`,
      `Poruka: ${String(text || "").trim()}`
    ]
      .filter(Boolean)
      .join(" | ")
  };
}

function greeting(guestName) {
  return guestName ? `Pozdrav ${guestName},` : "Pozdrav,";
}

function normalizeText(value) {
  return String(value || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/\s+/g, " ")
    .trim();
}

function firstDefined(...values) {
  return values.find((value) => value !== undefined && value !== null && value !== "") || "";
}

function strongestPriority(current, incoming) {
  const weight = { LOW: 1, NORMAL: 2, HIGH: 3 };
  return (weight[incoming] || 0) > (weight[current] || 0) ? incoming : current;
}

function parseSmsDate(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

async function createPendingCallRecord({ client, parentCallId, callerPhone, calledPhone, dialog }) {
  const childCallId = dialog?.childCall?.id || null;
  const dialogId = dialog?.id || null;
  const pendingKey = childCallId || dialogId || parentCallId;
  if (!pendingKey) return;

  try {
    await prisma.call.upsert({
      where: { connectionId: `pending:${pendingKey}` },
      create: {
        clientId: client?.id || null,
        connectionId: `pending:${pendingKey}`,
        infobipParentCallId: parentCallId || null,
        infobipChildCallId: childCallId,
        infobipDialogId: dialogId,
        callerPhone: callerPhone || null,
        calledPhone: calledPhone || null,
        startedAt: new Date(),
        status: "STARTED"
      },
      update: {
        clientId: client?.id || null,
        infobipParentCallId: parentCallId || null,
        infobipChildCallId: childCallId,
        infobipDialogId: dialogId,
        callerPhone: callerPhone || null,
        calledPhone: calledPhone || null
      }
    });

    log("info", "Pending call metadata saved", {
      parentCallId,
      childCallId,
      dialogId,
      clientId: client?.id,
      callerPhone: maskPhone(callerPhone),
      calledPhone: maskPhone(calledPhone)
    });
  } catch (error) {
    log("error", "Failed saving pending call metadata", {
      parentCallId,
      error: serializeError(error)
    });
  }
}

function compactObject(value) {
  return Object.fromEntries(
    Object.entries(value || {}).filter(([, item]) => item !== undefined && item !== null && item !== "")
  );
}

function maskPhone(value) {
  const digits = String(value || "").replace(/\D/g, "");
  if (!digits) return null;
  if (digits.length <= 6) return "***";
  return `${digits.slice(0, 3)}***${digits.slice(-3)}`;
}

function summarizeDialogResponse(response) {
  return {
    id: response?.id || null,
    state: response?.state || null,
    parentCallId: response?.parentCall?.id || null,
    childCallId: response?.childCall?.id || null
  };
}

function isAuthorizedWebhook(req) {
  if (!INFOBIP_WEBHOOK_SECRET) return false;
  return req.get("x-voxrelay-webhook-secret") === INFOBIP_WEBHOOK_SECRET;
}

function isAuthorizedInternalRequest(req) {
  if (!INTERNAL_API_TOKEN) return false;
  const bearer = req.get("authorization") || "";
  return bearer === `Bearer ${INTERNAL_API_TOKEN}` || req.get("x-voxrelay-internal-token") === INTERNAL_API_TOKEN;
}

function assertRequiredEnv() {
  for (const key of ["INFOBIP_BASE_URL", "INFOBIP_API_KEY"]) {
    if (!process.env[key]) log("warn", `Missing env var ${key}`);
  }
  if (INFOBIP_CALL_MODE === "dialog_websocket" && !INFOBIP_WEBSOCKET_ENDPOINT_CONFIG_ID) {
    log("warn", "Missing env var INFOBIP_WEBSOCKET_ENDPOINT_CONFIG_ID");
  }
}

function cleanupCallCaches() {
  const cutoff = Date.now() - CALL_CACHE_TTL_MS;
  for (const [callId, timestamp] of answeredCalls.entries()) {
    if (timestamp < cutoff) answeredCalls.delete(callId);
  }
  for (const [callId, timestamp] of streamedCalls.entries()) {
    if (timestamp < cutoff) streamedCalls.delete(callId);
  }
}

function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  log("info", "Shutting down calls-backend");
  clearInterval(cleanupTimer);
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 5000).unref();
}

function safeJsonParse(value) {
  if (!value) return null;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

function stripTrailingSlash(value) {
  return value.replace(/\/+$/, "");
}

function serializeError(error) {
  return {
    message: error?.message,
    stack: error?.stack,
    details: error?.details
  };
}

function log(level, message, meta = {}) {
  console[level === "error" ? "error" : level === "warn" ? "warn" : "log"](
    JSON.stringify({
      ts: new Date().toISOString(),
      level,
      service: "calls-backend",
      message,
      ...meta
    })
  );
}
