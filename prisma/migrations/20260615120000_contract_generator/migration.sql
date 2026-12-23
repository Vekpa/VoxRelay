CREATE TYPE "ContractStatus" AS ENUM ('DRAFT', 'SENT', 'SIGNED', 'ACTIVE', 'EXPIRED', 'CANCELLED');

CREATE TABLE "Contract" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "status" "ContractStatus" NOT NULL DEFAULT 'DRAFT',
    "version" INTEGER NOT NULL DEFAULT 1,
    "contractNumber" TEXT NOT NULL,
    "clientLegalName" TEXT NOT NULL,
    "clientOib" TEXT,
    "clientAddress" TEXT,
    "clientRepresentative" TEXT,
    "clientEmail" TEXT,
    "clientPhone" TEXT,
    "serviceName" TEXT NOT NULL,
    "planName" TEXT,
    "monthlyPriceCents" INTEGER NOT NULL,
    "setupFeeCents" INTEGER NOT NULL,
    "includedMinutes" INTEGER,
    "overagePriceCentsPerMinute" INTEGER,
    "minimumTermMonths" INTEGER NOT NULL DEFAULT 3,
    "startsOn" TIMESTAMP(3),
    "generatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sentAt" TIMESTAMP(3),
    "signedAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3),
    "notes" TEXT,
    "createdByUserId" TEXT,
    "createdByName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Contract_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Contract_contractNumber_key" ON "Contract"("contractNumber");
CREATE INDEX "Contract_clientId_createdAt_idx" ON "Contract"("clientId", "createdAt");
CREATE INDEX "Contract_status_createdAt_idx" ON "Contract"("status", "createdAt");

ALTER TABLE "Contract"
ADD CONSTRAINT "Contract_clientId_fkey"
FOREIGN KEY ("clientId") REFERENCES "Client"("id")
ON DELETE CASCADE ON UPDATE CASCADE;
