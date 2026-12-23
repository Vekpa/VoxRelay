-- SMS appointment reminders are stored separately so a reminder can be retried,
-- audited, and protected from duplicate sends.

CREATE TYPE "ReminderStatus" AS ENUM ('PENDING', 'SENT', 'FAILED', 'SKIPPED');

CREATE TYPE "ReminderChannel" AS ENUM ('SMS');

ALTER TABLE "Client"
ADD COLUMN "smsRemindersEnabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "smsReminderMessageTemplate" TEXT;

CREATE TABLE "AppointmentReminder" (
  "id" TEXT NOT NULL,
  "clientId" TEXT NOT NULL,
  "appointmentId" TEXT NOT NULL,
  "channel" "ReminderChannel" NOT NULL DEFAULT 'SMS',
  "status" "ReminderStatus" NOT NULL DEFAULT 'PENDING',
  "sendAt" TIMESTAMP(3) NOT NULL,
  "sentAt" TIMESTAMP(3),
  "customerPhone" TEXT,
  "messageText" TEXT NOT NULL,
  "providerMessageId" TEXT,
  "error" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "AppointmentReminder_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "AppointmentReminder_appointmentId_channel_key"
ON "AppointmentReminder"("appointmentId", "channel");

CREATE INDEX "AppointmentReminder_clientId_sendAt_status_idx"
ON "AppointmentReminder"("clientId", "sendAt", "status");

CREATE INDEX "AppointmentReminder_status_sendAt_idx"
ON "AppointmentReminder"("status", "sendAt");

ALTER TABLE "AppointmentReminder"
ADD CONSTRAINT "AppointmentReminder_clientId_fkey"
FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "AppointmentReminder"
ADD CONSTRAINT "AppointmentReminder_appointmentId_fkey"
FOREIGN KEY ("appointmentId") REFERENCES "Appointment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
