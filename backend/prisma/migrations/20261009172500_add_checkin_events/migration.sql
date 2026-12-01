-- CreateEnum
CREATE TYPE "EventRewardType" AS ENUM ('FIXED_AMOUNT', 'PERCENTAGE', 'FREE_ITEM', 'CUSTOM');

-- CreateEnum
CREATE TYPE "EventTriggerType" AS ENUM ('VISIT_COUNT', 'FIRST_VISIT', 'EVERY_VISIT');

-- CreateTable
CREATE TABLE "CheckinEvent" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "triggerType" "EventTriggerType" NOT NULL DEFAULT 'VISIT_COUNT',
    "targetVisits" INTEGER NOT NULL DEFAULT 5,
    "rewardType" "EventRewardType" NOT NULL DEFAULT 'FIXED_AMOUNT',
    "rewardValue" DECIMAL(10,2) NOT NULL DEFAULT 10,
    "rewardTitle" TEXT NOT NULL,
    "customMessage" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "startDate" TIMESTAMP(3),
    "endDate" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CheckinEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CheckinRewardClaim" (
    "id" UUID NOT NULL,
    "eventId" UUID NOT NULL,
    "customerId" UUID NOT NULL,
    "customerPhone" TEXT NOT NULL,
    "customerName" TEXT NOT NULL,
    "claimCode" TEXT NOT NULL,
    "rewardSummary" TEXT NOT NULL,
    "visitsCompleted" INTEGER NOT NULL,
    "isRedeemed" BOOLEAN NOT NULL DEFAULT false,
    "redeemedAt" TIMESTAMP(3),
    "redeemedByAdminId" UUID,
    "appointmentId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CheckinRewardClaim_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CheckinEvent_isActive_idx" ON "CheckinEvent"("isActive");

-- CreateIndex
CREATE UNIQUE INDEX "CheckinRewardClaim_claimCode_key" ON "CheckinRewardClaim"("claimCode");

-- CreateIndex
CREATE INDEX "CheckinRewardClaim_customerPhone_idx" ON "CheckinRewardClaim"("customerPhone");

-- CreateIndex
CREATE INDEX "CheckinRewardClaim_isRedeemed_idx" ON "CheckinRewardClaim"("isRedeemed");

-- CreateIndex
CREATE INDEX "CheckinRewardClaim_createdAt_idx" ON "CheckinRewardClaim"("createdAt");

-- AddForeignKey
ALTER TABLE "CheckinRewardClaim" ADD CONSTRAINT "CheckinRewardClaim_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "CheckinEvent"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CheckinRewardClaim" ADD CONSTRAINT "CheckinRewardClaim_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE;
