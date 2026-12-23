CREATE TYPE "WhatsAppKnowledgeSuggestionStatus" AS ENUM ('PENDING', 'ACCEPTED', 'REJECTED');
CREATE TYPE "WhatsAppKnowledgeSuggestionKind" AS ENUM ('CREATE', 'UPDATE');

CREATE TABLE "WhatsAppKnowledgeSuggestion" (
  "id" TEXT NOT NULL,
  "clientId" TEXT NOT NULL,
  "groupId" TEXT NOT NULL,
  "status" "WhatsAppKnowledgeSuggestionStatus" NOT NULL DEFAULT 'PENDING',
  "kind" "WhatsAppKnowledgeSuggestionKind" NOT NULL,
  "fingerprint" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "category" TEXT,
  "content" TEXT NOT NULL,
  "exampleQuestion" TEXT,
  "exampleAnswer" TEXT,
  "confidence" INTEGER NOT NULL,
  "reason" TEXT NOT NULL,
  "sourceSummary" TEXT,
  "sourceMessageIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
  "sourceFromAt" TIMESTAMP(3),
  "sourceToAt" TIMESTAMP(3),
  "replacesKnowledgeItemId" TEXT,
  "acceptedKnowledgeItemId" TEXT,
  "reviewedAt" TIMESTAMP(3),
  "reviewedByUserId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "WhatsAppKnowledgeSuggestion_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "WhatsAppKnowledgeSuggestion_clientId_fingerprint_key" ON "WhatsAppKnowledgeSuggestion"("clientId", "fingerprint");
CREATE INDEX "WhatsAppKnowledgeSuggestion_clientId_status_createdAt_idx" ON "WhatsAppKnowledgeSuggestion"("clientId", "status", "createdAt");
CREATE INDEX "WhatsAppKnowledgeSuggestion_groupId_createdAt_idx" ON "WhatsAppKnowledgeSuggestion"("groupId", "createdAt");
ALTER TABLE "WhatsAppKnowledgeSuggestion" ADD CONSTRAINT "WhatsAppKnowledgeSuggestion_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "WhatsAppKnowledgeSuggestion" ADD CONSTRAINT "WhatsAppKnowledgeSuggestion_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "WhatsAppGroupSource"("id") ON DELETE CASCADE ON UPDATE CASCADE;
