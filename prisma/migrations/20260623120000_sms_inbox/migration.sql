CREATE TYPE "SmsDirection" AS ENUM ('OUTBOUND', 'INBOUND');
CREATE TYPE "SmsMessageStatus" AS ENUM ('PENDING', 'SENT', 'DELIVERED', 'FAILED', 'RECEIVED');

CREATE TABLE "SmsMessage" (
  "id" TEXT NOT NULL,
  "leadId" TEXT,
  "direction" "SmsDirection" NOT NULL,
  "status" "SmsMessageStatus" NOT NULL DEFAULT 'PENDING',
  "from" TEXT,
  "to" TEXT,
  "sender" TEXT,
  "text" TEXT NOT NULL,
  "providerMessageId" TEXT,
  "providerPayload" JSONB,
  "receivedAt" TIMESTAMP(3),
  "sentAt" TIMESTAMP(3),
  "readAt" TIMESTAMP(3),
  "error" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "SmsMessage_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "SmsMessage"
  ADD CONSTRAINT "SmsMessage_leadId_fkey"
  FOREIGN KEY ("leadId") REFERENCES "Lead"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "SmsMessage_leadId_createdAt_idx" ON "SmsMessage"("leadId", "createdAt");
CREATE INDEX "SmsMessage_direction_createdAt_idx" ON "SmsMessage"("direction", "createdAt");
CREATE INDEX "SmsMessage_status_createdAt_idx" ON "SmsMessage"("status", "createdAt");
CREATE INDEX "SmsMessage_from_idx" ON "SmsMessage"("from");
CREATE INDEX "SmsMessage_to_idx" ON "SmsMessage"("to");
CREATE INDEX "SmsMessage_providerMessageId_idx" ON "SmsMessage"("providerMessageId");
