ALTER TABLE "Plan"
ADD COLUMN "productType" "ClientProductType" NOT NULL DEFAULT 'APPOINTMENT_RECEPTIONIST';

DROP INDEX IF EXISTS "Plan_isActive_sortOrder_idx";

CREATE INDEX "Plan_productType_isActive_sortOrder_idx"
ON "Plan"("productType", "isActive", "sortOrder");

INSERT INTO "Plan" (
  "id", "code", "name", "productType", "description",
  "monthlyPriceCents", "setupFeeCents", "includedMinutes",
  "overagePriceCentsPerMinute", "smsRemindersEnabled",
  "advancedVoiceEnabled", "crmEnabled", "prioritySupportEnabled",
  "isActive", "sortOrder", "createdAt", "updatedAt"
)
VALUES
  (
    'restaurant_plan_starter_2026', 'restaurant-starter', 'Restaurant Starter',
    'RESTAURANT_RECEPTIONIST',
    'AI rezervacije stolova, raspored prostora, pozivi i osnovni dashboard.',
    64900, 60000, 400, 49, false, false, false, false, true, 110,
    CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
  ),
  (
    'restaurant_plan_pro_2026', 'restaurant-pro', 'Restaurant Pro',
    'RESTAURANT_RECEPTIONIST',
    'Više poziva, SMS podsjetnici i naprednije upravljanje rezervacijama.',
    94900, 90000, 900, 39, true, false, false, false, true, 120,
    CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
  ),
  (
    'restaurant_plan_premium_2026', 'restaurant-premium', 'Restaurant Premium',
    'RESTAURANT_RECEPTIONIST',
    'Veći volumen poziva, napredniji glas, CRM i prioritetna podrška.',
    169900, 150000, 1800, 29, true, true, true, true, true, 130,
    CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
  )
ON CONFLICT ("code") DO NOTHING;

UPDATE "Client"
SET "planId" = (
  SELECT "id"
  FROM "Plan"
  WHERE "code" = 'restaurant-starter'
)
WHERE "productType" = 'RESTAURANT_RECEPTIONIST'
  AND "planId" IS NOT NULL;
