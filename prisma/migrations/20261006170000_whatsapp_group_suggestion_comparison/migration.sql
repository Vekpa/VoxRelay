ALTER TABLE "WhatsAppKnowledgeSuggestion"
  ADD COLUMN "previousTitle" TEXT,
  ADD COLUMN "previousContent" TEXT;

UPDATE "WhatsAppKnowledgeSuggestion" AS suggestion
SET
  "previousTitle" = knowledge."title",
  "previousContent" = knowledge."content"
FROM "GuestKnowledgeItem" AS knowledge
WHERE suggestion."replacesKnowledgeItemId" = knowledge."id";

UPDATE "WhatsAppKnowledgeSuggestion"
SET "reason" = regexp_replace("reason", ' u poruci [[:alnum:]]+', '', 'gi');
