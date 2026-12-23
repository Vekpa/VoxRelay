ALTER TABLE "GuestConversation"
  ADD COLUMN "autoReplyPaused" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "isDemo" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "lastAutoReplyMessageId" TEXT;

UPDATE "GuestConversation"
SET "autoReplyPaused" = true
WHERE "status" IN ('OPEN', 'IN_PROGRESS')
  AND ("needsHumanReview" = true OR "aiDecision" IN ('HUMAN_SENT', 'HUMAN_TAUGHT', 'NEEDS_REVIEW', 'SEND_FAILED'));

-- Existing simulator conversations must never be sent to a real phone number.
UPDATE "GuestConversation" AS conversation
SET "isDemo" = true
WHERE EXISTS (
  SELECT 1 FROM "GuestMessage" AS message
  WHERE message."conversationId" = conversation."id"
    AND message."providerPayload"->>'source' = 'manual_demo'
);
