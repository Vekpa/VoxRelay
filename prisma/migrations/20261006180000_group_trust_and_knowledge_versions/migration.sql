ALTER TABLE "WhatsAppGroupSource" ADD COLUMN "propertyName" TEXT;
ALTER TABLE "WhatsAppGroupSource" ADD COLUMN "trustedSenderIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "WhatsAppGroupMessage" ADD COLUMN "processingAttempts" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "GuestKnowledgeItem" ADD COLUMN "supersedesKnowledgeItemId" TEXT;

UPDATE "GuestKnowledgeItem" AS current
SET "supersedesKnowledgeItemId" = suggestion."replacesKnowledgeItemId"
FROM "WhatsAppKnowledgeSuggestion" AS suggestion
WHERE suggestion."acceptedKnowledgeItemId" = current."id"
  AND suggestion."status" = 'ACCEPTED';

UPDATE "WhatsAppGroupSource" AS source
SET "trustedSenderIds" = trusted.sender_ids
FROM (
  SELECT suggestion."groupId", array_agg(DISTINCT message."senderId") AS sender_ids
  FROM "WhatsAppKnowledgeSuggestion" AS suggestion
  CROSS JOIN LATERAL unnest(suggestion."sourceMessageIds") AS source_message_id
  JOIN "WhatsAppGroupMessage" AS message ON message."id" = source_message_id
  WHERE message."senderId" IS NOT NULL
  GROUP BY suggestion."groupId"
) AS trusted
WHERE source."id" = trusted."groupId";
