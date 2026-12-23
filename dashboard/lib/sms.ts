export type SmsResult = {
  providerMessageId: string | null;
  dryRun?: boolean;
};

export async function sendSmsMessage(input: {
  to: string;
  text: string;
  sender?: string;
}): Promise<SmsResult> {
  const to = normalizeSmsPhone(input.to);
  const text = normalizeSmsText(input.text);

  if (!to) throw new Error("missing_sms_recipient");
  if (!text) throw new Error("missing_sms_text");

  if (isSmsDryRun()) {
    return { dryRun: true, providerMessageId: `dry-run-${Date.now()}` };
  }

  const baseUrl = requiredEnv("INFOBIP_BASE_URL").replace(/\/+$/, "");
  const apiKey = requiredEnv("INFOBIP_API_KEY");
  const authScheme = process.env.INFOBIP_AUTH_SCHEME || "App";
  const sender = normalizeSmsSender(input.sender || process.env.LEAD_SMS_SENDER || process.env.SMS_REMINDER_SENDER || "VoxRelay");

  const response = await fetch(`${baseUrl}/sms/3/messages`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `${authScheme} ${apiKey}`
    },
    body: JSON.stringify({
      messages: [
        {
          sender,
          destinations: [{ to }],
          content: { text }
        }
      ]
    })
  });

  const bodyText = await response.text();
  const body = safeJson(bodyText);

  if (!response.ok) {
    throw new Error(`Infobip SMS failed ${response.status}: ${bodyText.slice(0, 500)}`);
  }

  return {
    providerMessageId: body?.messages?.[0]?.messageId || body?.bulkId || null,
    raw: body
  } as SmsResult;
}

export function normalizeSmsPhone(value: string | null | undefined) {
  const raw = String(value || "").trim();
  if (!raw) return "";

  const normalized = raw.replace(/[^\d+]/g, "").replace(/^00385/, "+385");
  const digits = normalized.replace(/[^\d]/g, "");

  if (!digits) return "";
  if (digits.startsWith("385")) return digits;
  if (digits.startsWith("0")) return `385${digits.slice(1)}`;
  return digits;
}

export function normalizeSmsSender(value: string) {
  return String(value || "VoxRelay")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]/gi, "")
    .slice(0, 11) || "VoxRelay";
}

function normalizeSmsText(value: string) {
  return String(value || "").replace(/\s+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

function requiredEnv(name: string) {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is required`);
  return value;
}

function isSmsDryRun() {
  return String(process.env.LEAD_SMS_DRY_RUN || process.env.SMS_REMINDER_DRY_RUN || "").toLowerCase() === "true";
}

function safeJson(value: string) {
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}
