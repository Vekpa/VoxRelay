import test from "node:test";
import assert from "node:assert/strict";
import { applyGuestReplyPolicy } from "../shared/guest-ai.js";
import { isWhatsAppWindowOpen, processGuestAutoReply } from "../shared/whatsapp-autopilot.js";

const answer = {
  decision: "AUTO_SEND", confidence: 95, priority: "NORMAL", category: "Parking",
  subject: "Parking", aiSummary: "Gost pita za parking.",
  suggestedReply: "Parkirajte na mjestu broj 7.", reason: "Odobrena uputa za parking."
};

for (const text of ["Ne mogu ući u apartman", "I am locked out", "Der Code funktioniert nicht", "There is a fire", "Želim razgovarati s čovjekom", "Can I talk to an agent?", "Koji je kod za ulaz?", "I want a refund"]) {
  test(`requires a human even when the model is confident: ${text}`, () => {
    assert.equal(applyGuestReplyPolicy({ decision: answer, incomingText: text }).decision, "NEEDS_REVIEW");
  });
}

test("custom keywords inspect the incoming message even if omitted from the reply", () => {
  const result = applyGuestReplyPolicy({ decision: answer, incomingText: "Trebam pomoć s DEPOZITOM", humanReviewKeywords: "depozit; policija" });
  assert.equal(result.decision, "NEEDS_REVIEW");
});
test("low confidence, urgent decisions and oversized replies cannot be sent", () => {
  for (const decision of [{ ...answer, confidence: 81 }, { ...answer, priority: "HIGH" }, { ...answer, suggestedReply: "x".repeat(4097) }]) {
    assert.equal(applyGuestReplyPolicy({ decision }).decision, "NEEDS_REVIEW");
  }
});
test("normal grounded replies remain eligible", () => {
  assert.equal(applyGuestReplyPolicy({ decision: answer, incomingText: "Where can I park?" }).decision, "AUTO_SEND");
});
test("access codes in the proposed reply are also held for review", () => {
  assert.equal(applyGuestReplyPolicy({ decision: { ...answer, suggestedReply: "Your door code is 1234." }, incomingText: "Thanks" }).decision, "NEEDS_REVIEW");
});
test("WhatsApp window uses last inbound time and excludes the 24-hour boundary", () => {
  const now = new Date("2026-09-22T12:00:00Z");
  assert.equal(isWhatsAppWindowOpen("2026-09-21T12:00:01Z", now), true);
  for (const value of ["2026-09-21T12:00:00Z", "2026-09-20T12:00:00Z", "2026-09-23T12:00:00Z", "invalid", null]) {
    assert.equal(isWhatsAppWindowOpen(value, now), false);
  }
});

function fixture(overrides = {}) {
  const originalTime = new Date("2026-09-22T11:59:00Z");
  const currentTime = new Date("2026-09-22T12:00:00Z");
  let row = {
    id: "conversation-1", clientId: "client-1", guestPhone: "12025550121", status: "OPEN",
    isDemo: false, autoReplyPaused: false, lastAutoReplyMessageId: null, needsHumanReview: true, updatedAt: originalTime,
    messages: [{ id: "inbound-1", direction: "INBOUND", text: "Where can I park?", createdAt: originalTime }],
    ...overrides
  };
  const client = { id: "client-1", isActive: true, phoneNumber: "12025550122", whatsappAutoReplyEnabled: true };
  const sent = [], stored = [], queries = [];
  const prisma = {
    guestConversation: {
      findFirst: async () => structuredClone(row),
      findUnique: async () => structuredClone(row),
      updateMany: async ({ where, data }) => {
        const matches = Object.entries(where).every(([key, value]) => {
          if (value instanceof Date) return row[key].getTime() === value.getTime();
          if (value?.in) return value.in.includes(row[key]);
          return row[key] === value;
        });
        if (!matches) return { count: 0 };
        Object.assign(row, data);
        return { count: 1 };
      }
    },
    guestKnowledgeItem: { findMany: async (query) => { queries.push(query); return [{ title: "Parking", content: "Mjesto 7", isActive: true }]; } },
    guestMessage: { create: async ({ data }) => { stored.push(data); return data; } },
    client: { findUnique: async () => client },
    $transaction: async (actions) => Promise.all(actions)
  };
  const input = {
    prisma, client, conversationId: row.id, inboundMessageId: "inbound-1", incomingText: "Where can I park?",
    analyze: async () => ({ ...answer }), now: () => currentTime,
    sendTextMessage: async (message) => { sent.push(message); return { providerMessageId: "provider-1", raw: {} }; }
  };
  return { input, sent, stored, queries, get row() { return row; }, mutate: (changes) => Object.assign(row, changes) };
}

test("autopilot sends grounded reply once and marks accepted only after sending", async () => {
  const f = fixture();
  const send = f.input.sendTextMessage;
  f.input.sendTextMessage = async (input) => {
    assert.equal(f.row.aiDecision, "AUTO_SEND");
    return send(input);
  };
  await processGuestAutoReply(f.input);
  assert.equal(f.sent.length, 1);
  assert.equal(f.row.aiDecision, "AUTO_SENT");
  assert.equal(f.stored[0].providerMessageId, "provider-1");
  assert.deepEqual(f.queries[0].where, { clientId: "client-1", isActive: true });
  await processGuestAutoReply(f.input);
  assert.equal(f.sent.length, 1, "Reprocessing the same inbound must not send twice");
});

for (const [name, changes] of [["human takeover", { autoReplyPaused: true }], ["demo conversation", { isDemo: true }], ["resolved conversation", { status: "RESOLVED" }]]) {
  test(`autopilot never sends for ${name}`, async () => {
    const f = fixture(changes);
    f.input.analyze = async () => { assert.fail("AI should not be called"); };
    await processGuestAutoReply(f.input);
    assert.equal(f.sent.length, 0);
  });
}
test("takeover while AI is thinking prevents sending and preserves human state", async () => {
  const f = fixture();
  f.input.analyze = async () => { f.mutate({ autoReplyPaused: true, aiDecision: "HUMAN_TAKEOVER" }); return answer; };
  await processGuestAutoReply(f.input);
  assert.equal(f.sent.length, 0);
  assert.equal(f.row.aiDecision, "HUMAN_TAKEOVER");
});
test("new incoming message invalidates the previous AI result", async () => {
  const f = fixture();
  f.input.analyze = async () => { f.mutate({ updatedAt: new Date("2026-09-22T11:59:30Z") }); return answer; };
  await processGuestAutoReply(f.input);
  assert.equal(f.sent.length, 0);
  assert.equal(f.row.needsHumanReview, true);
});
test("old webhook cannot answer using a newer conversation snapshot", async () => {
  const f = fixture();
  f.input.inboundMessageId = "old-message";
  await processGuestAutoReply(f.input);
  assert.equal(f.sent.length, 0);
});
test("urgent inbound pauses the conversation even if model says AUTO_SEND", async () => {
  const f = fixture();
  f.input.incomingText = "Ne mogu ući, kod ne radi";
  await processGuestAutoReply(f.input);
  assert.equal(f.sent.length, 0);
  assert.equal(f.row.autoReplyPaused, true);
  assert.equal(f.row.needsHumanReview, true);
  assert.equal(f.row.priority, "HIGH");
});
test("failed send leaves human review and never claims AUTO_SENT", async () => {
  const f = fixture();
  f.input.sendTextMessage = async () => { throw new Error("timeout"); };
  await processGuestAutoReply(f.input);
  assert.equal(f.row.aiDecision, "SEND_FAILED");
  assert.equal(f.row.autoReplyPaused, true);
  assert.equal(f.row.needsHumanReview, true);
  assert.equal(f.stored.length, 0);
});
test("global autopilot disabled during analysis prevents sending", async () => {
  const f = fixture();
  f.input.analyze = async () => { f.input.client.whatsappAutoReplyEnabled = false; return answer; };
  await processGuestAutoReply(f.input);
  assert.equal(f.sent.length, 0);
});
test("new guest message during provider send stays in the review queue", async () => {
  const f = fixture();
  f.input.sendTextMessage = async () => {
    f.mutate({ updatedAt: new Date("2026-09-22T12:00:01Z"), needsHumanReview: true });
    return { providerMessageId: "provider-1", raw: {} };
  };
  await processGuestAutoReply(f.input);
  assert.equal(f.row.needsHumanReview, true);
});

test("disabled autopilot produces a draft without sending", async () => {
  const f = fixture();
  f.input.client.whatsappAutoReplyEnabled = false;
  await processGuestAutoReply(f.input);
  assert.equal(f.sent.length, 0);
  assert.equal(f.row.suggestedReply, answer.suggestedReply);
  assert.equal(f.row.needsHumanReview, true);
});

test("expired inbound message cannot trigger an automatic reply", async () => {
  const f = fixture({ messages: [{ id: "inbound-1", direction: "INBOUND", createdAt: new Date("2026-09-20T12:00:00Z") }] });
  await processGuestAutoReply(f.input);
  assert.equal(f.sent.length, 0);
});

test("AI request uses conversation context, knowledge and guest language instructions", async (t) => {
  const previousKey = process.env.OPENAI_API_KEY;
  process.env.OPENAI_API_KEY = "test-key-not-real";
  const { analyzeGuestAutoReply } = await import("../shared/guest-ai.js?contract-tests");
  if (previousKey === undefined) delete process.env.OPENAI_API_KEY;
  else process.env.OPENAI_API_KEY = previousKey;
  const input = {
    client: { businessName: "Demo", whatsappAutoReplyConfidenceThreshold: 82 },
    incomingText: "Where can I park?",
    conversationMessages: [{ direction: "INBOUND", text: "Apartment Demo A" }],
    knowledgeItems: [{ title: "Parking", content: "Demo A: mjesto 7." }]
  };
  let request;
  t.mock.method(globalThis, "fetch", async (_url, options) => {
    request = JSON.parse(options.body);
    return new Response(JSON.stringify({ output_text: JSON.stringify(answer) }), { status: 200 });
  });
  const result = await analyzeGuestAutoReply(input);
  assert.equal(result.decision, "AUTO_SEND");
  assert.match(request.input[0].content[0].text, /jeziku posljednje poruke gosta/);
  const context = JSON.parse(request.input[1].content[0].text);
  assert.equal(context.previousMessages[0].text, "Apartment Demo A");
  assert.equal(context.knowledge[0].content, "Demo A: mjesto 7.");
});

test("malformed AI output, outages and timeouts always require review", async (t) => {
  const { analyzeGuestAutoReply } = await import("../shared/guest-ai.js?contract-tests");
  const input = { client: { businessName: "Demo" }, incomingText: "Where can I park?" };
  const responses = [
    () => new Response(JSON.stringify({ output_text: "not json" })),
    () => new Response(JSON.stringify({ output_text: JSON.stringify({ decision: "AUTO_SEND", confidence: 99 }) })),
    () => new Response("private provider error", { status: 503 }),
    () => { throw new Error("timeout"); }
  ];
  const mock = t.mock.method(globalThis, "fetch", async () => responses.shift()());
  for (let index = 0; index < 4; index++) {
    const result = await analyzeGuestAutoReply(input);
    assert.equal(result.decision, "NEEDS_REVIEW");
    assert.doesNotMatch(result.reason, /private provider error/);
  }
  assert.equal(mock.mock.callCount(), 4);
});
