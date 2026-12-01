-- AlterTable
ALTER TABLE "NotificationPreference" ADD COLUMN "quietHoursStart" VARCHAR(5),
ADD COLUMN "quietHoursEnd" VARCHAR(5);

-- AlterTable
ALTER TABLE "PushDelivery" ADD COLUMN "expiresAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "PushDelivery_status_nextAttemptAt_createdAt_idx" ON "PushDelivery"("status", "nextAttemptAt", "createdAt");

