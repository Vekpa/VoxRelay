CREATE TYPE "WhatsAppGroupConnectionStatus" AS ENUM (
  'DISCONNECTED',
  'CONNECTING',
  'QR_REQUIRED',
  'CONNECTED',
  'RECONNECTING',
  'LOGGED_OUT',
  'ERROR'
);

CREATE TYPE "WhatsAppGroupMessageStatus" AS ENUM (
  'CAPTURED',
  'PROCESSING',
  'PROCESSED',
  'FAILED',
  'IGNORED'
);

CREATE TABLE "WhatsAppGroupConnection" (
  "id" TEXT NOT NULL,
  "clientId" TEXT NOT NULL,
  "sessionName" TEXT NOT NULL,
  "status" "WhatsAppGroupConnectionStatus" NOT NULL DEFAULT 'DISCONNECTED',
  "phoneNumber" TEXT,
  "displayName" TEXT,
  "qrCode" TEXT,
  "qrExpiresAt" TIMESTAMP(3),
  "lastConnectedAt" TIMESTAMP(3),
  "lastDisconnectedAt" TIMESTAMP(3),
  "lastHeartbeatAt" TIMESTAMP(3),
  "possibleGapSince" TIMESTAMP(3),
  "lastError" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "WhatsAppGroupConnection_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "WhatsAppGroupSource" (
  "id" TEXT NOT NULL,
  "connectionId" TEXT NOT NULL,
  "externalGroupId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "captureEnabled" BOOLEAN NOT NULL DEFAULT false,
  "participantCount" INTEGER,
  "lastReceivedMessageId" TEXT,
  "lastReceivedAt" TIMESTAMP(3),
  "possibleGap" BOOLEAN NOT NULL DEFAULT false,
  "gapDetectedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "WhatsAppGroupSource_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "WhatsAppGroupMessage" (
  "id" TEXT NOT NULL,
  "groupId" TEXT NOT NULL,
  "externalMessageId" TEXT NOT NULL,
  "senderId" TEXT,
  "senderName" TEXT,
  "text" TEXT NOT NULL,
  "messageType" TEXT,
  "sentAt" TIMESTAMP(3) NOT NULL,
  "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "fromMe" BOOLEAN NOT NULL DEFAULT false,
  "isHistorySync" BOOLEAN NOT NULL DEFAULT false,
  "status" "WhatsAppGroupMessageStatus" NOT NULL DEFAULT 'CAPTURED',
  "processingError" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "WhatsAppGroupMessage_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "WhatsAppGroupConnection_sessionName_key" ON "WhatsAppGroupConnection"("sessionName");
CREATE UNIQUE INDEX "WhatsAppGroupConnection_clientId_key" ON "WhatsAppGroupConnection"("clientId");
CREATE INDEX "WhatsAppGroupConnection_status_updatedAt_idx" ON "WhatsAppGroupConnection"("status", "updatedAt");
CREATE UNIQUE INDEX "WhatsAppGroupSource_connectionId_externalGroupId_key" ON "WhatsAppGroupSource"("connectionId", "externalGroupId");
CREATE INDEX "WhatsAppGroupSource_connectionId_captureEnabled_name_idx" ON "WhatsAppGroupSource"("connectionId", "captureEnabled", "name");
CREATE UNIQUE INDEX "WhatsAppGroupMessage_groupId_externalMessageId_key" ON "WhatsAppGroupMessage"("groupId", "externalMessageId");
CREATE INDEX "WhatsAppGroupMessage_groupId_sentAt_idx" ON "WhatsAppGroupMessage"("groupId", "sentAt");
CREATE INDEX "WhatsAppGroupMessage_status_receivedAt_idx" ON "WhatsAppGroupMessage"("status", "receivedAt");

ALTER TABLE "WhatsAppGroupConnection"
  ADD CONSTRAINT "WhatsAppGroupConnection_clientId_fkey"
  FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "WhatsAppGroupSource"
  ADD CONSTRAINT "WhatsAppGroupSource_connectionId_fkey"
  FOREIGN KEY ("connectionId") REFERENCES "WhatsAppGroupConnection"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "WhatsAppGroupMessage"
  ADD CONSTRAINT "WhatsAppGroupMessage_groupId_fkey"
  FOREIGN KEY ("groupId") REFERENCES "WhatsAppGroupSource"("id") ON DELETE CASCADE ON UPDATE CASCADE;
