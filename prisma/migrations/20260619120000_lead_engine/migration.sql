ALTER TABLE "Lead"
  ALTER COLUMN "email" DROP NOT NULL,
  ADD COLUMN "smsMessage" TEXT,
  ADD COLUMN "niche" TEXT,
  ADD COLUMN "city" TEXT,
  ADD COLUMN "website" TEXT,
  ADD COLUMN "address" TEXT,
  ADD COLUMN "emailSource" TEXT,
  ADD COLUMN "googlePlaceId" TEXT,
  ADD COLUMN "leadScore" INTEGER,
  ADD COLUMN "scoreReason" TEXT,
  ADD COLUMN "contactedAt" TIMESTAMP(3),
  ADD COLUMN "followUpAt" TIMESTAMP(3),
  ADD COLUMN "doNotContact" BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX "Lead_googlePlaceId_idx" ON "Lead"("googlePlaceId");
CREATE INDEX "Lead_niche_city_idx" ON "Lead"("niche", "city");
CREATE INDEX "Lead_leadScore_idx" ON "Lead"("leadScore");
