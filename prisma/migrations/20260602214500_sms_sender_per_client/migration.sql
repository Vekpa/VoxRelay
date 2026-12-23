ALTER TABLE "Client"
ADD COLUMN "smsReminderSender" TEXT;

UPDATE "Client"
SET "smsReminderMessageTemplate" = 'Podsjetnik: imate termin sutra u {time}.
{businessName}
{serviceLine}
{customerLine}
Ako ne mozete doci, molimo javite se na vrijeme.'
WHERE "smsReminderMessageTemplate" IS NULL OR trim("smsReminderMessageTemplate") = '';

UPDATE "Client"
SET "smsReminderSender" = LEFT(NULLIF(REGEXP_REPLACE("businessName", '[^A-Za-z0-9]', '', 'g'), ''), 11)
WHERE "smsReminderSender" IS NULL OR trim("smsReminderSender") = '';
