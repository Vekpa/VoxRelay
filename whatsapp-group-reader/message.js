const GROUP_SUFFIX = "@g.us";

export function isGroupJid(jid) {
  return typeof jid === "string" && jid.endsWith(GROUP_SUFFIX);
}

function unwrapMessage(message) {
  let current = message;
  for (let depth = 0; current && depth < 4; depth += 1) {
    const wrapped = current.ephemeralMessage?.message
      || current.viewOnceMessage?.message
      || current.viewOnceMessageV2?.message
      || current.documentWithCaptionMessage?.message;
    if (!wrapped) break;
    current = wrapped;
  }
  return current || {};
}

export function extractText(message) {
  const content = unwrapMessage(message);
  return (
    content.conversation
    || content.extendedTextMessage?.text
    || content.imageMessage?.caption
    || content.videoMessage?.caption
    || content.documentMessage?.caption
    || content.buttonsResponseMessage?.selectedDisplayText
    || content.listResponseMessage?.title
    || content.templateButtonReplyMessage?.selectedDisplayText
    || ""
  ).trim();
}

export function messageType(message) {
  const content = unwrapMessage(message);
  return Object.keys(content)[0] || "unknown";
}

function timestampSeconds(value) {
  if (typeof value === "number") return value;
  if (typeof value === "bigint") return Number(value);
  if (value && typeof value.toNumber === "function") return value.toNumber();
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : Math.floor(Date.now() / 1000);
}

export function normalizeGroupMessage(raw, { isHistorySync = false } = {}) {
  const groupJid = raw?.key?.remoteJid;
  const externalMessageId = raw?.key?.id;
  const text = extractText(raw?.message);
  if (!isGroupJid(groupJid) || !externalMessageId || !text) return null;

  return {
    groupJid,
    externalMessageId,
    senderId: raw.key.participant || raw.participant || null,
    senderName: raw.pushName?.trim() || null,
    text,
    messageType: messageType(raw.message),
    sentAt: new Date(timestampSeconds(raw.messageTimestamp) * 1000),
    fromMe: Boolean(raw.key.fromMe),
    isHistorySync
  };
}
