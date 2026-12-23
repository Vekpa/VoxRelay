CREATE TYPE "GuestConversationStatus" AS ENUM ('OPEN', 'IN_PROGRESS', 'RESOLVED', 'ARCHIVED');

CREATE TYPE "GuestMessageDirection" AS ENUM ('INBOUND', 'OUTBOUND', 'INTERNAL');

CREATE TYPE "GuestMessageChannel" AS ENUM ('WHATSAPP', 'PHONE', 'EMAIL', 'BOOKING', 'AIRBNB', 'DEMO');

CREATE TABLE "GuestConversation" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "channel" "GuestMessageChannel" NOT NULL DEFAULT 'WHATSAPP',
    "status" "GuestConversationStatus" NOT NULL DEFAULT 'OPEN',
    "priority" "ReviewPriority" NOT NULL DEFAULT 'NORMAL',
    "guestName" TEXT,
    "guestPhone" TEXT,
    "apartmentName" TEXT,
    "category" TEXT,
    "subject" TEXT,
    "aiSummary" TEXT,
    "suggestedReply" TEXT,
    "lastMessageAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GuestConversation_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "GuestMessage" (
    "id" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "direction" "GuestMessageDirection" NOT NULL,
    "channel" "GuestMessageChannel" NOT NULL DEFAULT 'WHATSAPP',
    "from" TEXT,
    "to" TEXT,
    "text" TEXT NOT NULL,
    "providerMessageId" TEXT,
    "providerPayload" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GuestMessage_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "GuestConversation_clientId_status_lastMessageAt_idx" ON "GuestConversation"("clientId", "status", "lastMessageAt");
CREATE INDEX "GuestConversation_clientId_priority_lastMessageAt_idx" ON "GuestConversation"("clientId", "priority", "lastMessageAt");
CREATE INDEX "GuestConversation_channel_lastMessageAt_idx" ON "GuestConversation"("channel", "lastMessageAt");
CREATE INDEX "GuestConversation_guestPhone_idx" ON "GuestConversation"("guestPhone");
CREATE INDEX "GuestMessage_conversationId_createdAt_idx" ON "GuestMessage"("conversationId", "createdAt");
CREATE INDEX "GuestMessage_direction_createdAt_idx" ON "GuestMessage"("direction", "createdAt");
CREATE INDEX "GuestMessage_providerMessageId_idx" ON "GuestMessage"("providerMessageId");

ALTER TABLE "GuestConversation" ADD CONSTRAINT "GuestConversation_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "GuestMessage" ADD CONSTRAINT "GuestMessage_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "GuestConversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
