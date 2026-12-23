import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

const directory = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(directory, ".env") });
dotenv.config({ path: path.join(directory, "..", ".env") });

function integer(name, fallback, minimum = 1) {
  const value = Number.parseInt(process.env[name] || "", 10);
  return Number.isFinite(value) && value >= minimum ? value : fallback;
}

function safeSessionName(value) {
  const normalized = String(value || "demo").trim().toLowerCase();
  if (!/^[a-z0-9_-]{2,48}$/.test(normalized)) {
    throw new Error("WHATSAPP_GROUP_SESSION_NAME smije sadržavati samo slova, brojeve, _ i -.");
  }
  return normalized;
}

export const config = {
  enabled: process.env.WHATSAPP_GROUP_READER_ENABLED === "true",
  clientId: process.env.WHATSAPP_GROUP_CLIENT_ID?.trim() || null,
  clientBusinessName: process.env.WHATSAPP_GROUP_CLIENT_BUSINESS_NAME?.trim() || "Demo Apartmani",
  sessionName: safeSessionName(process.env.WHATSAPP_GROUP_SESSION_NAME),
  sessionRoot: process.env.WHATSAPP_GROUP_SESSION_DIR?.trim() || path.join(directory, "..", ".sessions", "whatsapp-groups"),
  logQr: process.env.WHATSAPP_GROUP_LOG_QR !== "false",
  qrTtlSeconds: integer("WHATSAPP_GROUP_QR_TTL_SECONDS", 60),
  heartbeatSeconds: integer("WHATSAPP_GROUP_HEARTBEAT_SECONDS", 30),
  reconnectMaxSeconds: integer("WHATSAPP_GROUP_RECONNECT_MAX_SECONDS", 60)
};
