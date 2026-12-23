ALTER TABLE "Client"
ADD COLUMN "whatsappAutoReplyEnabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "whatsappAutoReplyConfidenceThreshold" INTEGER NOT NULL DEFAULT 82,
ADD COLUMN "whatsappHumanReviewKeywords" TEXT;

ALTER TABLE "GuestConversation"
ADD COLUMN "aiConfidence" INTEGER,
ADD COLUMN "aiDecision" TEXT,
ADD COLUMN "aiDecisionReason" TEXT,
ADD COLUMN "needsHumanReview" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "autoRepliedAt" TIMESTAMP(3);

CREATE TABLE "GuestKnowledgeItem" (
  "id" TEXT NOT NULL,
  "clientId" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "category" TEXT,
  "content" TEXT NOT NULL,
  "exampleQuestion" TEXT,
  "exampleAnswer" TEXT,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "GuestKnowledgeItem_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "GuestKnowledgeItem_clientId_isActive_idx" ON "GuestKnowledgeItem"("clientId", "isActive");
CREATE INDEX "GuestKnowledgeItem_clientId_category_idx" ON "GuestKnowledgeItem"("clientId", "category");

ALTER TABLE "GuestKnowledgeItem"
ADD CONSTRAINT "GuestKnowledgeItem_clientId_fkey"
FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;
