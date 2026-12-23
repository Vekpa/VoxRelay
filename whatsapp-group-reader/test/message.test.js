import test from "node:test";
import assert from "node:assert/strict";
import { extractText, isGroupJid, normalizeGroupMessage } from "../message.js";

test("accepts only WhatsApp group JIDs", () => {
  assert.equal(isGroupJid("120363000000@g.us"), true);
  assert.equal(isGroupJid("12025550129@s.whatsapp.net"), false);
});

test("extracts text from wrapped and caption messages", () => {
  assert.equal(extractText({ extendedTextMessage: { text: "  Novi kod je 1234  " } }), "Novi kod je 1234");
  assert.equal(extractText({ ephemeralMessage: { message: { imageMessage: { caption: "Ulaz" } } } }), "Ulaz");
});

test("normalizes a group message and keeps history marker", () => {
  const result = normalizeGroupMessage({
    key: { remoteJid: "120363000000@g.us", id: "ABC123", participant: "12025550129@s.whatsapp.net" },
    pushName: "Jurica",
    messageTimestamp: 1791200000,
    message: { conversation: "Check-in je od 15:00." }
  }, { isHistorySync: true });

  assert.deepEqual(result, {
    groupJid: "120363000000@g.us",
    externalMessageId: "ABC123",
    senderId: "12025550129@s.whatsapp.net",
    senderName: "Jurica",
    text: "Check-in je od 15:00.",
    messageType: "conversation",
    sentAt: new Date(1791200000 * 1000),
    fromMe: false,
    isHistorySync: true
  });
});

test("ignores direct chats and messages without usable text", () => {
  assert.equal(normalizeGroupMessage({
    key: { remoteJid: "12025550129@s.whatsapp.net", id: "A" },
    message: { conversation: "privatno" }
  }), null);
  assert.equal(normalizeGroupMessage({
    key: { remoteJid: "120363000000@g.us", id: "B" },
    message: { audioMessage: {} }
  }), null);
});
