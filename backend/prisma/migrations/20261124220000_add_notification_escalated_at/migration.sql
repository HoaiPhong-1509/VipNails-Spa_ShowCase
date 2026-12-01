-- Migration 20261124220000_add_notification_escalated_at
-- Add escalatedAt to Notification to support idempotent email escalation checks (R2)
ALTER TABLE "Notification" ADD COLUMN IF NOT EXISTS "escalatedAt" TIMESTAMP(3);

-- Index for scanning unescalated SYSTEM notifications past threshold
CREATE INDEX IF NOT EXISTS "Notification_category_escalatedAt_createdAt_idx"
  ON "Notification"("category", "escalatedAt", "createdAt");
