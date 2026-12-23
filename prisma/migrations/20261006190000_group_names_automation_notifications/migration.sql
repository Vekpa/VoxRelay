ALTER TABLE "WhatsAppGroupConnection" ADD COLUMN "autoPublishEnabled" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "WhatsAppGroupConnection" ADD COLUMN "autoPublishThreshold" INTEGER NOT NULL DEFAULT 97;
ALTER TABLE "WhatsAppGroupSource" ADD COLUMN "senderLabels" JSONB NOT NULL DEFAULT '{}';

CREATE TABLE "WhatsAppGroupNotification" (
  "id" TEXT NOT NULL,
  "clientId" TEXT NOT NULL,
  "type" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "body" TEXT NOT NULL,
  "readAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "WhatsAppGroupNotification_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "WhatsAppGroupNotification_clientId_readAt_createdAt_idx" ON "WhatsAppGroupNotification"("clientId", "readAt", "createdAt");
ALTER TABLE "WhatsAppGroupNotification" ADD CONSTRAINT "WhatsAppGroupNotification_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;
