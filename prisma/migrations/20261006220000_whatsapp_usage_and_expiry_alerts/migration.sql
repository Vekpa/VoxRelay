ALTER TABLE "WhatsAppGroupConnection" ADD COLUMN "monthlyAiTokenLimit" INTEGER NOT NULL DEFAULT 1000000;
ALTER TABLE "GuestKnowledgeItem" ADD COLUMN "expiryWarningSentAt" TIMESTAMP(3);
CREATE TABLE "WhatsAppAiUsage" (
  "id" TEXT NOT NULL,
  "clientId" TEXT NOT NULL,
  "feature" TEXT NOT NULL,
  "inputTokens" INTEGER NOT NULL DEFAULT 0,
  "outputTokens" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "WhatsAppAiUsage_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "WhatsAppAiUsage_clientId_createdAt_idx" ON "WhatsAppAiUsage"("clientId", "createdAt");
ALTER TABLE "WhatsAppAiUsage" ADD CONSTRAINT "WhatsAppAiUsage_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;
