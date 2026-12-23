ALTER TABLE "Call" ADD COLUMN "reviewedAt" TIMESTAMP(3);

CREATE INDEX "Call_reviewedAt_idx" ON "Call"("reviewedAt");
