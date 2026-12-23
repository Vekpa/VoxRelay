UPDATE "Client"
SET "smsReminderMessageTemplate" = 'Podsjetnik za termin
{businessName}
Sutra u {time}
{serviceLine}
{customerLine}
Ako ne mozete doci, molimo javite se na vrijeme.
Vidimo se!'
WHERE "smsReminderMessageTemplate" = 'Podsjetnik: imate termin sutra u {time}.
{businessName}
{serviceLine}
{customerLine}
Ako ne mozete doci, molimo javite se na vrijeme.'
   OR "smsReminderMessageTemplate" IS NULL
   OR trim("smsReminderMessageTemplate") = '';
