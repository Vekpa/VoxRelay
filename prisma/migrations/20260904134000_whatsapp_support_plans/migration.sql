INSERT INTO "Plan" (
  "id", "code", "name", "productType", "description",
  "monthlyPriceCents", "setupFeeCents", "includedMinutes",
  "overagePriceCentsPerMinute", "smsRemindersEnabled",
  "advancedVoiceEnabled", "crmEnabled", "prioritySupportEnabled",
  "isActive", "sortOrder", "createdAt", "updatedAt"
)
VALUES
  (
    'whatsapp_support_starter_2026', 'whatsapp-support-starter', 'WhatsApp Support Starter',
    'WHATSAPP_SUPPORT',
    'WhatsApp AI support, ručni review, osnovna baza znanja i automatski odgovori s pragom sigurnosti.',
    29900, 30000, 1000, 0, false, false, false, false, true, 210,
    CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
  ),
  (
    'whatsapp_support_pro_2026', 'whatsapp-support-pro', 'WhatsApp Support Pro',
    'WHATSAPP_SUPPORT',
    'Napredniji WhatsApp AI support s većom bazom znanja, učenjem iz starih chatova i prioritetnim review tokom.',
    49900, 60000, 2500, 0, false, false, true, false, true, 220,
    CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
  ),
  (
    'whatsapp_support_premium_2026', 'whatsapp-support-premium', 'WhatsApp Support Premium',
    'WHATSAPP_SUPPORT',
    'Veći volumen WhatsApp podrške, više prilagodbi tona, integracije i prioritetna podrška.',
    69900, 90000, 6000, 0, false, false, true, true, true, 230,
    CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
  )
ON CONFLICT ("code") DO NOTHING;
