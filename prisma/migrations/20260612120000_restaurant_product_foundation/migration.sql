CREATE TYPE "ClientProductType" AS ENUM (
  'APPOINTMENT_RECEPTIONIST',
  'RESTAURANT_RECEPTIONIST'
);

CREATE TYPE "RestaurantTableShape" AS ENUM (
  'RECTANGLE',
  'ROUND'
);

CREATE TYPE "RestaurantReservationStatus" AS ENUM (
  'PENDING',
  'CONFIRMED',
  'ARRIVING',
  'SEATED',
  'COMPLETED',
  'CANCELLED',
  'NO_SHOW',
  'NEEDS_REVIEW'
);

ALTER TABLE "Client"
ADD COLUMN "productType" "ClientProductType" NOT NULL DEFAULT 'APPOINTMENT_RECEPTIONIST';

CREATE INDEX "Client_productType_idx" ON "Client"("productType");

CREATE TABLE "RestaurantSettings" (
  "id" TEXT NOT NULL,
  "clientId" TEXT NOT NULL,
  "defaultReservationMinutes" INTEGER NOT NULL DEFAULT 90,
  "tableTurnBufferMinutes" INTEGER NOT NULL DEFAULT 15,
  "lateArrivalGraceMinutes" INTEGER NOT NULL DEFAULT 15,
  "maxAutomaticPartySize" INTEGER NOT NULL DEFAULT 8,
  "minAdvanceMinutes" INTEGER NOT NULL DEFAULT 60,
  "maxAdvanceDays" INTEGER NOT NULL DEFAULT 90,
  "allowTableCombinations" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "RestaurantSettings_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "DiningArea" (
  "id" TEXT NOT NULL,
  "clientId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "canvasWidth" INTEGER NOT NULL DEFAULT 1000,
  "canvasHeight" INTEGER NOT NULL DEFAULT 700,
  "sortOrder" INTEGER NOT NULL DEFAULT 100,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "DiningArea_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "RestaurantTable" (
  "id" TEXT NOT NULL,
  "clientId" TEXT NOT NULL,
  "diningAreaId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "capacityMin" INTEGER NOT NULL DEFAULT 1,
  "capacityMax" INTEGER NOT NULL,
  "shape" "RestaurantTableShape" NOT NULL DEFAULT 'RECTANGLE',
  "positionX" DOUBLE PRECISION NOT NULL,
  "positionY" DOUBLE PRECISION NOT NULL,
  "width" DOUBLE PRECISION NOT NULL DEFAULT 120,
  "height" DOUBLE PRECISION NOT NULL DEFAULT 80,
  "rotation" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "isReservable" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "RestaurantTable_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "RestaurantTableCombination" (
  "id" TEXT NOT NULL,
  "clientId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "capacityMin" INTEGER NOT NULL DEFAULT 2,
  "capacityMax" INTEGER NOT NULL,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "RestaurantTableCombination_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "RestaurantTableCombinationMember" (
  "combinationId" TEXT NOT NULL,
  "tableId" TEXT NOT NULL,

  CONSTRAINT "RestaurantTableCombinationMember_pkey" PRIMARY KEY ("combinationId", "tableId")
);

CREATE TABLE "RestaurantReservation" (
  "id" TEXT NOT NULL,
  "clientId" TEXT NOT NULL,
  "callId" TEXT,
  "preferredAreaId" TEXT,
  "customerName" TEXT,
  "customerPhone" TEXT,
  "customerEmail" TEXT,
  "partySize" INTEGER NOT NULL,
  "startsAt" TIMESTAMP(3) NOT NULL,
  "endsAt" TIMESTAMP(3) NOT NULL,
  "status" "RestaurantReservationStatus" NOT NULL DEFAULT 'CONFIRMED',
  "notes" TEXT,
  "source" TEXT NOT NULL DEFAULT 'ai_phone',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "RestaurantReservation_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "RestaurantReservationTable" (
  "reservationId" TEXT NOT NULL,
  "tableId" TEXT NOT NULL,

  CONSTRAINT "RestaurantReservationTable_pkey" PRIMARY KEY ("reservationId", "tableId")
);

CREATE UNIQUE INDEX "RestaurantSettings_clientId_key" ON "RestaurantSettings"("clientId");
CREATE UNIQUE INDEX "DiningArea_clientId_name_key" ON "DiningArea"("clientId", "name");
CREATE INDEX "DiningArea_clientId_isActive_sortOrder_idx" ON "DiningArea"("clientId", "isActive", "sortOrder");
CREATE UNIQUE INDEX "RestaurantTable_clientId_name_key" ON "RestaurantTable"("clientId", "name");
CREATE INDEX "RestaurantTable_clientId_isActive_isReservable_idx" ON "RestaurantTable"("clientId", "isActive", "isReservable");
CREATE INDEX "RestaurantTable_diningAreaId_idx" ON "RestaurantTable"("diningAreaId");
CREATE UNIQUE INDEX "RestaurantTableCombination_clientId_name_key" ON "RestaurantTableCombination"("clientId", "name");
CREATE INDEX "RestaurantTableCombination_clientId_isActive_idx" ON "RestaurantTableCombination"("clientId", "isActive");
CREATE INDEX "RestaurantTableCombinationMember_tableId_idx" ON "RestaurantTableCombinationMember"("tableId");
CREATE INDEX "RestaurantReservation_clientId_startsAt_idx" ON "RestaurantReservation"("clientId", "startsAt");
CREATE INDEX "RestaurantReservation_clientId_status_idx" ON "RestaurantReservation"("clientId", "status");
CREATE INDEX "RestaurantReservation_callId_idx" ON "RestaurantReservation"("callId");
CREATE INDEX "RestaurantReservation_preferredAreaId_idx" ON "RestaurantReservation"("preferredAreaId");
CREATE INDEX "RestaurantReservationTable_tableId_idx" ON "RestaurantReservationTable"("tableId");

ALTER TABLE "RestaurantSettings"
ADD CONSTRAINT "RestaurantSettings_clientId_fkey"
FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "DiningArea"
ADD CONSTRAINT "DiningArea_clientId_fkey"
FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "RestaurantTable"
ADD CONSTRAINT "RestaurantTable_clientId_fkey"
FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "RestaurantTable"
ADD CONSTRAINT "RestaurantTable_diningAreaId_fkey"
FOREIGN KEY ("diningAreaId") REFERENCES "DiningArea"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "RestaurantTableCombination"
ADD CONSTRAINT "RestaurantTableCombination_clientId_fkey"
FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "RestaurantTableCombinationMember"
ADD CONSTRAINT "RestaurantTableCombinationMember_combinationId_fkey"
FOREIGN KEY ("combinationId") REFERENCES "RestaurantTableCombination"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "RestaurantTableCombinationMember"
ADD CONSTRAINT "RestaurantTableCombinationMember_tableId_fkey"
FOREIGN KEY ("tableId") REFERENCES "RestaurantTable"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "RestaurantReservation"
ADD CONSTRAINT "RestaurantReservation_clientId_fkey"
FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "RestaurantReservation"
ADD CONSTRAINT "RestaurantReservation_callId_fkey"
FOREIGN KEY ("callId") REFERENCES "Call"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "RestaurantReservation"
ADD CONSTRAINT "RestaurantReservation_preferredAreaId_fkey"
FOREIGN KEY ("preferredAreaId") REFERENCES "DiningArea"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "RestaurantReservationTable"
ADD CONSTRAINT "RestaurantReservationTable_reservationId_fkey"
FOREIGN KEY ("reservationId") REFERENCES "RestaurantReservation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "RestaurantReservationTable"
ADD CONSTRAINT "RestaurantReservationTable_tableId_fkey"
FOREIGN KEY ("tableId") REFERENCES "RestaurantTable"("id") ON DELETE CASCADE ON UPDATE CASCADE;
