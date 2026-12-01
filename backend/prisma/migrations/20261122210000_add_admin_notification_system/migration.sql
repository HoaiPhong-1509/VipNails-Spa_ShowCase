-- CreateEnum
CREATE TYPE "OutboxStatus" AS ENUM ('PENDING', 'CLAIMED', 'PROCESSED', 'FAILED');

-- CreateEnum
CREATE TYPE "NotificationCategory" AS ENUM ('APPOINTMENT', 'SECURITY', 'SYSTEM');

-- CreateEnum
CREATE TYPE "SubscriptionStatus" AS ENUM ('ACTIVE', 'REVOKED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "PushDeliveryStatus" AS ENUM ('PENDING', 'CLAIMED', 'ACCEPTED', 'RETRY', 'FAILED', 'EXPIRED', 'CANCELLED');

-- CreateTable
CREATE TABLE "NotificationOutbox" (
    "id" UUID NOT NULL,
    "eventType" VARCHAR(100) NOT NULL,
    "deduplicationKey" VARCHAR(255) NOT NULL,
    "payload" JSONB NOT NULL,
    "status" "OutboxStatus" NOT NULL DEFAULT 'PENDING',
    "retryCount" INTEGER NOT NULL DEFAULT 0,
    "maxRetries" INTEGER NOT NULL DEFAULT 3,
    "lastError" TEXT,
    "scheduledAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "claimedAt" TIMESTAMP(3),
    "claimExpiresAt" TIMESTAMP(3),
    "processedAt" TIMESTAMP(3),
    "failedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "NotificationOutbox_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Notification" (
    "id" UUID NOT NULL,
    "outboxId" UUID,
    "eventType" VARCHAR(100) NOT NULL,
    "category" "NotificationCategory" NOT NULL,
    "title" VARCHAR(255) NOT NULL,
    "body" TEXT NOT NULL,
    "entityType" VARCHAR(50),
    "entityId" UUID,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NotificationRecipient" (
    "id" UUID NOT NULL,
    "notificationId" UUID NOT NULL,
    "adminUserId" UUID NOT NULL,
    "isRead" BOOLEAN NOT NULL DEFAULT false,
    "readAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "NotificationRecipient_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NotificationPreference" (
    "id" UUID NOT NULL,
    "adminUserId" UUID NOT NULL,
    "category" "NotificationCategory" NOT NULL,
    "inAppEnabled" BOOLEAN NOT NULL DEFAULT true,
    "pushEnabled" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "NotificationPreference_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PushSubscription" (
    "id" UUID NOT NULL,
    "adminUserId" UUID NOT NULL,
    "endpoint" TEXT NOT NULL,
    "p256dh" TEXT NOT NULL,
    "auth" TEXT NOT NULL,
    "userAgent" TEXT,
    "deviceLabel" VARCHAR(100),
    "status" "SubscriptionStatus" NOT NULL DEFAULT 'ACTIVE',
    "lastDeliveredAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "expiredAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PushSubscription_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PushDelivery" (
    "id" UUID NOT NULL,
    "notificationId" UUID NOT NULL,
    "pushSubscriptionId" UUID NOT NULL,
    "status" "PushDeliveryStatus" NOT NULL DEFAULT 'PENDING',
    "claimToken" UUID,
    "attemptCount" INTEGER NOT NULL DEFAULT 0,
    "maxAttempts" INTEGER NOT NULL DEFAULT 3,
    "nextAttemptAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP,
    "lastAttemptAt" TIMESTAMP(3),
    "acceptedAt" TIMESTAMP(3),
    "finalizedAt" TIMESTAMP(3),
    "claimedAt" TIMESTAMP(3),
    "claimExpiresAt" TIMESTAMP(3),
    "responseStatusCode" INTEGER,
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PushDelivery_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "NotificationOutbox_deduplicationKey_key" ON "NotificationOutbox"("deduplicationKey");

-- CreateIndex
CREATE INDEX "NotificationOutbox_status_scheduledAt_createdAt_idx" ON "NotificationOutbox"("status", "scheduledAt", "createdAt");

-- CreateIndex
CREATE INDEX "NotificationOutbox_status_claimExpiresAt_idx" ON "NotificationOutbox"("status", "claimExpiresAt");

-- CreateIndex
CREATE INDEX "NotificationOutbox_status_processedAt_idx" ON "NotificationOutbox"("status", "processedAt");

-- CreateIndex
CREATE INDEX "NotificationOutbox_status_failedAt_idx" ON "NotificationOutbox"("status", "failedAt");

-- CreateIndex
CREATE UNIQUE INDEX "Notification_outboxId_key" ON "Notification"("outboxId");

-- CreateIndex
CREATE INDEX "Notification_category_createdAt_idx" ON "Notification"("category", "createdAt");

-- CreateIndex
CREATE INDEX "Notification_createdAt_idx" ON "Notification"("createdAt");

-- CreateIndex
CREATE INDEX "NotificationRecipient_adminUserId_isRead_createdAt_idx" ON "NotificationRecipient"("adminUserId", "isRead", "createdAt");

-- CreateIndex
CREATE INDEX "NotificationRecipient_adminUserId_createdAt_idx" ON "NotificationRecipient"("adminUserId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "NotificationRecipient_notificationId_adminUserId_key" ON "NotificationRecipient"("notificationId", "adminUserId");

-- CreateIndex
CREATE UNIQUE INDEX "NotificationPreference_adminUserId_category_key" ON "NotificationPreference"("adminUserId", "category");

-- CreateIndex
CREATE UNIQUE INDEX "PushSubscription_endpoint_key" ON "PushSubscription"("endpoint");

-- CreateIndex
CREATE INDEX "PushSubscription_adminUserId_status_idx" ON "PushSubscription"("adminUserId", "status");

-- CreateIndex
CREATE INDEX "PushSubscription_status_revokedAt_idx" ON "PushSubscription"("status", "revokedAt");

-- CreateIndex
CREATE INDEX "PushSubscription_status_expiredAt_idx" ON "PushSubscription"("status", "expiredAt");

-- CreateIndex
CREATE INDEX "PushDelivery_status_nextAttemptAt_idx" ON "PushDelivery"("status", "nextAttemptAt");

-- CreateIndex
CREATE INDEX "PushDelivery_status_claimExpiresAt_idx" ON "PushDelivery"("status", "claimExpiresAt");

-- CreateIndex
CREATE INDEX "PushDelivery_pushSubscriptionId_createdAt_idx" ON "PushDelivery"("pushSubscriptionId", "createdAt");

-- CreateIndex
CREATE INDEX "PushDelivery_status_finalizedAt_idx" ON "PushDelivery"("status", "finalizedAt");

-- CreateIndex
CREATE UNIQUE INDEX "PushDelivery_notificationId_pushSubscriptionId_key" ON "PushDelivery"("notificationId", "pushSubscriptionId");

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_outboxId_fkey" FOREIGN KEY ("outboxId") REFERENCES "NotificationOutbox"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NotificationRecipient" ADD CONSTRAINT "NotificationRecipient_notificationId_fkey" FOREIGN KEY ("notificationId") REFERENCES "Notification"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NotificationRecipient" ADD CONSTRAINT "NotificationRecipient_adminUserId_fkey" FOREIGN KEY ("adminUserId") REFERENCES "AdminUser"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NotificationPreference" ADD CONSTRAINT "NotificationPreference_adminUserId_fkey" FOREIGN KEY ("adminUserId") REFERENCES "AdminUser"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PushSubscription" ADD CONSTRAINT "PushSubscription_adminUserId_fkey" FOREIGN KEY ("adminUserId") REFERENCES "AdminUser"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PushDelivery" ADD CONSTRAINT "PushDelivery_notificationId_fkey" FOREIGN KEY ("notificationId") REFERENCES "Notification"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PushDelivery" ADD CONSTRAINT "PushDelivery_pushSubscriptionId_fkey" FOREIGN KEY ("pushSubscriptionId") REFERENCES "PushSubscription"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- State & Lease Integrity CHECK Constraints (Hardened at Phase 1.7)
ALTER TABLE "NotificationOutbox" ADD CONSTRAINT "chk_notification_outbox_claimed_lease" CHECK (status <> 'CLAIMED' OR ("claimedAt" IS NOT NULL AND "claimExpiresAt" IS NOT NULL AND "claimExpiresAt" > "claimedAt"));
ALTER TABLE "NotificationOutbox" ADD CONSTRAINT "chk_notification_outbox_processed_at" CHECK (status <> 'PROCESSED' OR "processedAt" IS NOT NULL);
ALTER TABLE "NotificationOutbox" ADD CONSTRAINT "chk_notification_outbox_failed_at" CHECK (status <> 'FAILED' OR "failedAt" IS NOT NULL);
ALTER TABLE "NotificationOutbox" ADD CONSTRAINT "chk_notification_outbox_retry_bounds" CHECK ("retryCount" >= 0 AND "maxRetries" >= 0);

ALTER TABLE "PushDelivery" ADD CONSTRAINT "chk_push_delivery_claimed_lease" CHECK (status <> 'CLAIMED' OR ("claimToken" IS NOT NULL AND "claimedAt" IS NOT NULL AND "claimExpiresAt" IS NOT NULL AND "claimExpiresAt" > "claimedAt"));
ALTER TABLE "PushDelivery" ADD CONSTRAINT "chk_push_delivery_terminal_finalized" CHECK (status NOT IN ('ACCEPTED', 'FAILED', 'EXPIRED', 'CANCELLED') OR "finalizedAt" IS NOT NULL);
ALTER TABLE "PushDelivery" ADD CONSTRAINT "chk_push_delivery_attempt_bounds" CHECK ("attemptCount" >= 0 AND "maxAttempts" >= 1);


