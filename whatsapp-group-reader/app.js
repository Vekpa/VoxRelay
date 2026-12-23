import fs from "node:fs/promises";
import path from "node:path";
import pino from "pino";
import qrcode from "qrcode-terminal";
import whatsappWeb from "whatsapp-web.js";
import { prisma } from "../shared/db.js";
import { config } from "./config.js";
import { GroupReaderStore } from "./store.js";
import { sendTelegramAlert } from "../shared/telegram-alerts.js";

const { Client: WhatsAppClient, LocalAuth } = whatsappWeb;
const logger = pino({ level: process.env.LOG_LEVEL || "info" });
const store = new GroupReaderStore();
let client;
let connection;
let closing = false;
let reconnectAttempt = 0;
let heartbeatTimer;
let reconnectTimer;
let pollingTimer;
let polling = false;
let relinking = false;
let disconnectAlertSent = false;
let telegramTimer;
let telegramOffset = 0;

const errorText = (error) => (error instanceof Error ? error.message : String(error)).slice(0, 1500);
const jid = (value) => value?._serialized || value || null;

async function discoverChat(chat) {
  if (!chat?.isGroup) return null;
  return store.discoverGroup(connection.id, {
    externalGroupId: jid(chat.id),
    name: chat.name?.trim() || jid(chat.id),
    participantCount: Array.isArray(chat.participants) ? chat.participants.length : null
  });
}

async function refreshDiscoveredGroups() {
  const groups = await client.pupPage.evaluate(() => {
    const chats = window.require("WAWebCollections").Chat.getModelsArray();
    return chats.filter((chat) => chat.id?._serialized?.endsWith("@g.us")).map((chat) => ({
      externalGroupId: chat.id._serialized,
      name: chat.name || chat.formattedTitle || chat.contact?.name || chat.id._serialized,
      participantCount: chat.groupMetadata?.participants?.length || null
    }));
  });
  for (const group of groups) await store.discoverGroup(connection.id, group);
  logger.info({ groups: groups.length }, "WhatsApp group names refreshed");
}

async function captureMessage(raw, isHistorySync = false) {
  try {
    const groupJid = [raw.__groupJid, raw.from, raw.to, raw.id?.remote, raw._data?.id?.remote]
      .map(jid)
      .find((value) => value?.endsWith("@g.us"));
    const externalMessageId = raw.id?._serialized || raw.id?.id;
    if (!groupJid || !externalMessageId || !raw.body?.trim()) return;
    if (typeof raw.getChat === "function") {
      const chat = await raw.getChat().catch(() => null);
      if (chat?.isGroup) await discoverChat(chat);
    }
    const senderId = jid(raw.author) || (raw.fromMe || raw.id?.fromMe ? jid(client.info?.wid) : null);
    let senderName = raw._data?.notifyName?.trim() || null;
    if (senderId && (!senderName || /^\d+$/.test(senderName))) {
      const contact = await client.getContactById(senderId).catch(() => null);
      senderName = contact?.name?.trim() || contact?.pushname?.trim() || contact?.shortName?.trim() || null;
    }
    const result = await store.saveMessage(connection.id, {
      groupJid,
      externalMessageId,
      senderId,
      senderName,
      text: raw.body.trim(),
      messageType: raw.type || "chat",
      sentAt: new Date(Number(raw.timestamp || raw.t || Math.floor(Date.now() / 1000)) * 1000),
      fromMe: Boolean(raw.fromMe ?? raw.id?.fromMe),
      isHistorySync
    }, groupJid);
    if (result.outcome === "saved") {
      logger.info({ group: result.group.name, messageId: externalMessageId, isHistorySync }, "Group message captured");
    }
  } catch (error) {
    if (error?.code !== "P2002") logger.error({ err: errorText(error) }, "Failed to capture WhatsApp Web message");
  }
}

async function discoverAndBackfill() {
  const groups = await store.enabledGroups(connection.id);
  const specs = groups.map((group) => ({
    id: group.externalGroupId,
    since: Math.floor((group.lastReceivedAt?.getTime() || Date.now() - 24 * 60 * 60 * 1000) / 1000) - 60
  }));
  const messages = await client.pupPage.evaluate((targets) => {
    const chats = window.require('WAWebCollections').Chat;
    const output = [];
    for (const target of targets) {
      const chat = chats.get(target.id);
      if (!chat?.msgs) continue;
      const models = chat.msgs.getModelsArray().filter((message) => !message.isNotification && Number(message.t) >= target.since).slice(-200);
      for (const model of models) {
        try {
          output.push({ ...window.WWebJS.getMessageModel(model), __groupJid: target.id });
        } catch {}
      }
    }
    return output;
  }, specs);
  messages.sort((a, b) => Number(a.t || a.timestamp) - Number(b.t || b.timestamp));
  for (const message of messages) await captureMessage(message, true);
  await store.markRecovered(connection.id);
  logger.debug({ groups: groups.length, messages: messages.length }, "Enabled WhatsApp Web groups polled");
}

async function pollEnabledGroups() {
  if (polling || closing) return;
  polling = true;
  try {
    await discoverAndBackfill();
  } catch (error) {
    logger.warn({ err: errorText(error) }, "WhatsApp Web group polling failed");
  } finally {
    polling = false;
  }
}

function scheduleReconnect(reason) {
  if (closing || reconnectTimer) return;
  reconnectAttempt += 1;
  const seconds = Math.min(config.reconnectMaxSeconds, 2 ** Math.min(reconnectAttempt, 6));
  logger.warn({ seconds, reason }, "WhatsApp Web disconnected; scheduling reconnect");
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    startClient().catch(handleFatal);
  }, seconds * 1000);
  reconnectTimer.unref();
}

async function startClient() {
  if (closing) return;
  await fs.mkdir(config.sessionRoot, { recursive: true, mode: 0o700 });
  await fs.chmod(config.sessionRoot, 0o700);
  if (client) await client.destroy().catch(() => {});
  client = new WhatsAppClient({
    authStrategy: new LocalAuth({ clientId: `${config.sessionName}-web`, dataPath: path.resolve(config.sessionRoot) }),
    puppeteer: {
      headless: true,
      executablePath: process.env.WHATSAPP_GROUP_CHROME_PATH?.trim() || undefined,
      args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage"]
    }
  });

  client.on("qr", async (qr) => {
    await store.updateConnection(connection.id, { status: "QR_REQUIRED", qrCode: qr, qrExpiresAt: new Date(Date.now() + config.qrTtlSeconds * 1000), lastError: null });
    logger.info("WhatsApp Web QR is ready");
    if (config.logQr) qrcode.generate(qr, { small: true });
  });
  client.on("authenticated", () => logger.info("WhatsApp Web authenticated"));
  client.on("ready", async () => {
    reconnectAttempt = 0;
    await store.updateConnection(connection.id, {
      status: "CONNECTED",
      phoneNumber: jid(client.info?.wid)?.split("@")[0] || null,
      displayName: client.info?.pushname || null,
      qrCode: null,
      qrExpiresAt: null,
      lastConnectedAt: new Date(),
      lastHeartbeatAt: new Date(),
      lastError: null
    });
    logger.info({ displayName: client.info?.pushname || null }, "WhatsApp Web group reader connected");
    try {
      await refreshDiscoveredGroups();
    } catch (error) {
      logger.warn({ err: errorText(error) }, "WhatsApp group name refresh failed");
    }
    if (disconnectAlertSent) {
      await sendTelegramAlert(`✅ Demo Apartmani WhatsApp je ponovno povezan.\nVrijeme: ${new Date().toLocaleString("hr-HR", { timeZone: "Europe/Zagreb" })}`).catch((error) => logger.error({ err: errorText(error) }, "Telegram recovery alert failed"));
      disconnectAlertSent = false;
    }
    try {
      await discoverAndBackfill();
    } catch (error) {
      logger.warn({ err: errorText(error) }, "Initial chat backfill failed; live capture remains active");
    }
    clearInterval(pollingTimer);
    pollingTimer = setInterval(pollEnabledGroups, 5000);
    pollingTimer.unref();
  });
  client.on("message", (message) => captureMessage(message));
  client.on("message_create", (message) => captureMessage(message));
  client.on("auth_failure", async (message) => {
    await store.updateConnection(connection.id, { status: "LOGGED_OUT", lastError: String(message), qrCode: null, qrExpiresAt: null });
    if (!disconnectAlertSent) {
      disconnectAlertSent = true;
      await sendTelegramAlert(`🚨 Demo Apartmani WhatsApp prijava više ne vrijedi.\nOtvorite dashboard → Učenje iz grupa → Ponovno poveži broj.\nVrijeme: ${new Date().toLocaleString("hr-HR", { timeZone: "Europe/Zagreb" })}`).catch((error) => logger.error({ err: errorText(error) }, "Telegram auth alert failed"));
    }
  });
  client.on("disconnected", async (reason) => {
    if (closing) return;
    await store.markPossibleGap(connection.id);
    if (!disconnectAlertSent) {
      disconnectAlertSent = true;
      await sendTelegramAlert(`⚠️ Demo Apartmani WhatsApp se odspojio.\nRazlog: ${String(reason).slice(0, 300)}\nSustav se automatski pokušava ponovno povezati.\nVrijeme: ${new Date().toLocaleString("hr-HR", { timeZone: "Europe/Zagreb" })}`).catch((error) => logger.error({ err: errorText(error) }, "Telegram disconnect alert failed"));
    }
    scheduleReconnect(String(reason));
  });
  await client.initialize();
}

async function pollTelegramCommands() {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  const allowedChat = process.env.TELEGRAM_ALERT_CHAT_ID?.trim();
  if (!token || !allowedChat) return;
  const response = await fetch(`https://api.telegram.org/bot${token}/getUpdates?offset=${telegramOffset}&timeout=0`, { signal: AbortSignal.timeout(10000) });
  if (!response.ok) return;
  const payload = await response.json();
  for (const update of payload.result || []) {
    telegramOffset = Math.max(telegramOffset, Number(update.update_id) + 1);
    const message = update.message;
    if (String(message?.chat?.id) !== allowedChat) continue;
    const command = String(message?.text || "").trim().split(/\s+/)[0].toLowerCase().split("@")[0];
    if (!["/status", "/problemi", "/prijedlozi", "/potrosnja"].includes(command)) continue;
    const clientId = connection.clientId;
    if (command === "/status") { const state=await prisma.whatsAppGroupConnection.findUnique({where:{id:connection.id},select:{status:true}});await sendTelegramAlert(`📡 WhatsApp: ${state?.status === "CONNECTED" ? "povezan" : state?.status || "nepoznato"}\nProvjera: ${new Date().toLocaleString("hr-HR", { timeZone: "Europe/Zagreb" })}`); }
    if (command === "/problemi") { const failed=await prisma.whatsAppGroupMessage.count({where:{group:{connection:{clientId}},status:"FAILED"}}); await sendTelegramAlert(failed?`⚠️ Neuspjelih grupnih poruka: ${failed}`:"✅ Nema poznatih problema s obradom poruka."); }
    if (command === "/prijedlozi") { const count=await prisma.whatsAppKnowledgeSuggestion.count({where:{clientId,status:"PENDING"}}); await sendTelegramAlert(`🧠 Prijedlozi koji čekaju pregled: ${count}`); }
    if (command === "/potrosnja") { const start=new Date(Date.UTC(new Date().getUTCFullYear(),new Date().getUTCMonth(),1));const usage=await prisma.whatsAppAiUsage.aggregate({where:{clientId,createdAt:{gte:start}},_sum:{inputTokens:true,outputTokens:true}});const limit=await prisma.whatsAppGroupConnection.findUnique({where:{id:connection.id},select:{monthlyAiTokenLimit:true}});const used=(usage._sum.inputTokens||0)+(usage._sum.outputTokens||0);await sendTelegramAlert(`📊 AI potrošnja: ${used.toLocaleString("hr-HR")} / ${(limit?.monthlyAiTokenLimit||0).toLocaleString("hr-HR")} tokena.`); }
  }
}

async function handleFatal(error) {
  logger.error({ err: errorText(error) }, "WhatsApp Web group reader error");
  if (connection?.id) await store.updateConnection(connection.id, { status: "ERROR", lastError: errorText(error) }).catch(() => {});
}

async function shutdown(signal) {
  if (closing) return;
  closing = true;
  clearInterval(heartbeatTimer);
  clearInterval(pollingTimer);
  clearInterval(telegramTimer);
  clearTimeout(reconnectTimer);
  logger.info({ signal }, "Stopping WhatsApp Web group reader");
  await client?.destroy().catch(() => {});
  if (connection?.id) await store.updateConnection(connection.id, { status: "DISCONNECTED", lastDisconnectedAt: new Date(), qrCode: null, qrExpiresAt: null }).catch(() => {});
  await prisma.$disconnect();
  process.exit(0);
}

async function main() {
  if (!config.enabled) return logger.info("WHATSAPP_GROUP_READER_ENABLED is not true; service remains inactive");
  const account = await store.resolveClient({ clientId: config.clientId, businessName: config.clientBusinessName });
  connection = await store.ensureConnection({ clientId: account.id, sessionName: config.sessionName });
  heartbeatTimer = setInterval(async () => {
    try {
      const state = await prisma.whatsAppGroupConnection.findUnique({ where: { id: connection.id }, select: { relinkRequestedAt: true } });
      if (state?.relinkRequestedAt && !relinking) {
        relinking = true;
        await client?.logout().catch(() => {});
        await store.updateConnection(connection.id, { relinkRequestedAt: null, status: "CONNECTING", qrCode: null, qrExpiresAt: null });
        await startClient();
        relinking = false;
      } else await store.updateConnection(connection.id, { lastHeartbeatAt: new Date() });
    } catch (error) { relinking = false; await handleFatal(error); }
  }, config.heartbeatSeconds * 1000);
  heartbeatTimer.unref();
  telegramTimer = setInterval(() => pollTelegramCommands().catch((error) => logger.warn({ err: errorText(error) }, "Telegram command polling failed")), 30000);
  telegramTimer.unref();
  await pollTelegramCommands().catch(() => undefined);
  await startClient();
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
process.on("unhandledRejection", handleFatal);
process.on("uncaughtException", handleFatal);
main().catch(async (error) => { await handleFatal(error); await prisma.$disconnect(); process.exit(1); });
