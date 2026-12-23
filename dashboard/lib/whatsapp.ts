export type WhatsAppSendResult = {
  providerMessageId: string | null;
  raw: any;
};

export async function sendWhatsAppTextMessage(input: {
  from: string;
  to: string;
  text: string;
  callbackData?: string;
}): Promise<WhatsAppSendResult> {
  const from = normalizeWhatsAppPhone(input.from);
  const to = normalizeWhatsAppPhone(input.to);
  const text = normalizeWhatsAppText(input.text);

  if (!from) throw new Error("missing_whatsapp_sender");
  if (!to) throw new Error("missing_whatsapp_recipient");
  if (!text) throw new Error("missing_whatsapp_text");
  if (text.length > 4096) throw new Error("whatsapp_text_too_long");

  const baseUrl = requiredEnv("INFOBIP_BASE_URL").replace(/\/+$/, "");
  const apiKey = requiredEnv("INFOBIP_API_KEY");
  const authScheme = process.env.INFOBIP_AUTH_SCHEME || "App";

  const response = await fetch(`${baseUrl}/whatsapp/1/message/text`, {
    method: "POST",
    signal: AbortSignal.timeout(12000),
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      Authorization: `${authScheme} ${apiKey}`
    },
    body: JSON.stringify({
      from,
      to,
      content: { text },
      callbackData: input.callbackData || undefined
    })
  });

  const bodyText = await response.text();
  const body = safeJson(bodyText);

  if (!response.ok) {
    throw new Error(`Infobip WhatsApp failed ${response.status}: ${bodyText.slice(0, 500)}`);
  }

  return {
    providerMessageId: body?.messages?.[0]?.messageId || body?.messageId || body?.bulkId || null,
    raw: body || bodyText
  };
}

export function normalizeWhatsAppPhone(value: string | null | undefined) {
  const raw = String(value || "").trim();
  if (!raw) return "";

  const normalized = raw.replace(/[^\d+]/g, "").replace(/^00385/, "+385");
  const digits = normalized.replace(/[^\d]/g, "");

  if (!digits) return "";
  if (digits.startsWith("385")) return digits;
  if (digits.startsWith("0")) return `385${digits.slice(1)}`;
  return digits;
}

function normalizeWhatsAppText(value: string) {
  return String(value || "").replace(/\s+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

function requiredEnv(name: string) {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is required`);
  return value;
}

function safeJson(value: string) {
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}
