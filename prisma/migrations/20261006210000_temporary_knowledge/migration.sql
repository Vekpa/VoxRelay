ALTER TABLE "WhatsAppKnowledgeSuggestion" ADD COLUMN "expiresAt" TIMESTAMP(3);
ALTER TABLE "GuestKnowledgeItem" ADD COLUMN "expiresAt" TIMESTAMP(3);
ALTER TABLE "GuestKnowledgeItem" ADD COLUMN "expiredAt" TIMESTAMP(3);
ALTER TABLE "GuestKnowledgeItem" ADD COLUMN "sourceType" TEXT DEFAULT 'manual';
CREATE INDEX "GuestKnowledgeItem_clientId_expiresAt_idx" ON "GuestKnowledgeItem"("clientId", "expiresAt");
