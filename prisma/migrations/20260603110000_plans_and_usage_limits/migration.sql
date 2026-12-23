CREATE TABLE "Plan" (
  "id" TEXT NOT NULL,
  "code" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "description" TEXT,
  "monthlyPriceCents" INTEGER NOT NULL,
  "setupFeeCents" INTEGER NOT NULL,
  "includedMinutes" INTEGER NOT NULL,
  "overagePriceCentsPerMinute" INTEGER NOT NULL,
  "smsRemindersEnabled" BOOLEAN NOT NULL DEFAULT false,
  "advancedVoiceEnabled" BOOLEAN NOT NULL DEFAULT false,
  "crmEnabled" BOOLEAN NOT NULL DEFAULT false,
  "prioritySupportEnabled" BOOLEAN NOT NULL DEFAULT false,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "sortOrder" INTEGER NOT NULL DEFAULT 100,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "Plan_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Plan_code_key" ON "Plan"("code");
CREATE INDEX "Plan_isActive_sortOrder_idx" ON "Plan"("isActive", "sortOrder");

ALTER TABLE "Client"
ADD COLUMN "planId" TEXT;

CREATE INDEX "Client_planId_idx" ON "Client"("planId");

ALTER TABLE "Client"
ADD CONSTRAINT "Client_planId_fkey"
FOREIGN KEY ("planId") REFERENCES "Plan"("id") ON DELETE SET NULL ON UPDATE CASCADE;

INSERT INTO "Plan" (
  "id",
  "code",
  "name",
  "description",
  "monthlyPriceCents",
  "setupFeeCents",
  "includedMinutes",
  "overagePriceCentsPerMinute",
  "smsRemindersEnabled",
  "advancedVoiceEnabled",
  "crmEnabled",
  "prioritySupportEnabled",
  "sortOrder"
) VALUES
(
  'plan_starter',
  'STARTER',
  'Starter',
  'AI recepcionar za firme koje zele profesionalno javljanje, rezervacije i osnovni dashboard.',
  39900,
  30000,
  250,
  49,
  false,
  false,
  false,
  false,
  10
),
(
  'plan_pro',
  'PRO',
  'Pro',
  'Za firme kojima su pozivi i termini vazan kanal prodaje, uz SMS podsjetnike i bolji pregled.',
  69900,
  60000,
  700,
  39,
  true,
  false,
  false,
  false,
  20
),
(
  'plan_premium',
  'PREMIUM',
  'Premium',
  'Za ozbiljnije firme s vecim volumenom poziva, naprednijim glasom, CRM-om i prioritetnom podrskom.',
  119900,
  150000,
  1500,
  29,
  true,
  true,
  true,
  true,
  30
);

UPDATE "Client"
SET "planId" = 'plan_starter'
WHERE "planId" IS NULL;
