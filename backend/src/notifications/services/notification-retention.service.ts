import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { classifyOperationalError } from '../utils/operational-error-sanitizer';

export const NOTIFICATION_RETENTION_ADVISORY_LOCK_ID = '738291048572910485';

export interface RetentionCleanOptions {
  outboxProcessedCutoffDays?: number; // Default 30 days (owner-approved)
  outboxFailedCutoffDays?: number; // Default 90 days (owner-approved)
  deliveryCutoffDays?: number; // Default 30 days (owner-approved)
  notificationCutoffDays?: number; // Default 180 days (owner-approved)
  subscriptionCutoffDays?: number; // Default 60 days (owner-approved)
  batchLimit?: number; // Default 1000 records per category to keep VPS load low
  maxBatches?: number; // Default 50 batches per run
}

export interface RetentionDeletedCounts {
  outbox: number;
  deliveries: number;
  notifications: number;
  subscriptions: number;
}

export interface RetentionCleanResult {
  executed: boolean;
  reason?: string;
  deletedCounts: RetentionDeletedCounts;
  batchesExecuted: number;
  batchLimitReached: boolean;
  durationMs: number;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export function parsePositiveRetentionDays(
  explicitValue: number | undefined,
  rawEnv: string | undefined,
  defaultDays: number,
): number {
  if (typeof explicitValue === 'number' && Number.isFinite(explicitValue)) {
    return Math.max(1, Math.floor(explicitValue));
  }
  const parsed = rawEnv !== undefined ? parseInt(rawEnv, 10) : NaN;
  if (!Number.isFinite(parsed) || parsed < 1) {
    return defaultDays;
  }
  return parsed;
}

export interface RetentionCutoffs {
  windowsDays: {
    notification: number;
    outboxProcessed: number;
    outboxFailed: number;
    delivery: number;
    subscription: number;
  };
  outboxProcessedCutoff: Date;
  outboxFailedCutoff: Date;
  deliveryCutoff: Date;
  notifCutoff: Date;
  subCutoff: Date;
}

/**
 * Computes retention window days and exact cutoff timestamps using approved defaults
 * (Notification 180d, Outbox PROCESSED 30d, Outbox FAILED 90d, PushDelivery 30d, PushSubscription 60d).
 */
export function resolveRetentionCutoffs(
  options?: RetentionCleanOptions,
  nowMs: number = Date.now(),
): RetentionCutoffs {
  const outboxProcessed = parsePositiveRetentionDays(
    options?.outboxProcessedCutoffDays,
    process.env.RETENTION_OUTBOX_PROCESSED_DAYS,
    30,
  );
  const outboxFailed = parsePositiveRetentionDays(
    options?.outboxFailedCutoffDays,
    process.env.RETENTION_OUTBOX_FAILED_DAYS,
    90,
  );
  const delivery = parsePositiveRetentionDays(
    options?.deliveryCutoffDays,
    process.env.RETENTION_DELIVERY_DAYS,
    30,
  );
  const notification = parsePositiveRetentionDays(
    options?.notificationCutoffDays,
    process.env.RETENTION_NOTIFICATION_DAYS,
    180,
  );
  const subscription = parsePositiveRetentionDays(
    options?.subscriptionCutoffDays,
    process.env.RETENTION_SUBSCRIPTION_DAYS,
    60,
  );

  return {
    windowsDays: {
      notification,
      outboxProcessed,
      outboxFailed,
      delivery,
      subscription,
    },
    outboxProcessedCutoff: new Date(nowMs - outboxProcessed * MS_PER_DAY),
    outboxFailedCutoff: new Date(nowMs - outboxFailed * MS_PER_DAY),
    deliveryCutoff: new Date(nowMs - delivery * MS_PER_DAY),
    notifCutoff: new Date(nowMs - notification * MS_PER_DAY),
    subCutoff: new Date(nowMs - subscription * MS_PER_DAY),
  };
}

@Injectable()
export class NotificationRetentionService {
  private readonly logger = new Logger(NotificationRetentionService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Cleans expired notification records in strict foreign-key safe order,
   * running in batches (LIMIT 1000, 50ms pause) guarded by PostgreSQL advisory lock (P2-2).
   *
   * Owner-approved retention windows:
   * - Notification: 180 days (createdAt)
   * - NotificationOutbox PROCESSED: 30 days (processedAt)
   * - NotificationOutbox FAILED: 90 days (failedAt)
   * - PushDelivery terminal (ACCEPTED/FAILED/EXPIRED/CANCELLED): 30 days (finalizedAt)
   * - PushSubscription REVOKED/EXPIRED: 60 days (revokedAt / expiredAt), only when no PushDelivery FK remains
   */
  async cleanExpiredRecords(
    options?: RetentionCleanOptions,
  ): Promise<RetentionCleanResult> {
    const startTime = Date.now();

    const {
      windowsDays: {
        outboxProcessed: outboxProcessedDays,
        outboxFailed: outboxFailedDays,
        delivery: deliveryDays,
        notification: notifDays,
        subscription: subDays,
      },
      outboxProcessedCutoff,
      outboxFailedCutoff,
      deliveryCutoff,
      notifCutoff,
      subCutoff,
    } = resolveRetentionCutoffs(options);
    const batchLimit = Math.max(1, Math.floor(options?.batchLimit ?? 1000));
    const maxBatches = Math.max(1, Math.floor(options?.maxBatches ?? 50));

    this.logger.log(
      JSON.stringify({
        event: 'retention.cleanup.started',
        cutoffsDays: {
          notification: notifDays,
          outboxProcessed: outboxProcessedDays,
          outboxFailed: outboxFailedDays,
          delivery: deliveryDays,
          subscription: subDays,
        },
        batchLimit,
        maxBatches,
      }),
    );

    const deletedCounts: RetentionDeletedCounts = {
      outbox: 0,
      deliveries: 0,
      notifications: 0,
      subscriptions: 0,
    };

    let executed = false;
    let lockSkipped = false;
    let interruptedByLock = false;
    let hitBatchCeiling = false;
    let batchesExecuted = 0;

    try {
      for (let batch = 0; batch < maxBatches; batch++) {
        const batchDeleted = await this.prisma.$transaction(
          async (tx) => {
            // 1. Acquire transaction advisory lock (D4 mutual exclusion)
            const lockResult = await tx.$queryRaw<Array<{ locked: boolean }>>`
              SELECT pg_try_advisory_xact_lock(${BigInt(NOTIFICATION_RETENTION_ADVISORY_LOCK_ID)}) as locked;
            `;

            const isLocked = Boolean(
              Array.isArray(lockResult) && lockResult[0]?.locked,
            );
            if (!isLocked) {
              return {
                locked: false,
                outbox: 0,
                deliveries: 0,
                notifications: 0,
                subscriptions: 0,
              };
            }

            // 2. Step 1: Clean PROCESSED (30d) and FAILED (90d) outbox records
            // Notification.outboxId uses ON DELETE SET NULL, preserving any surviving Notifications.
            const outboxDel = await tx.$executeRaw`
              WITH to_delete AS (
                SELECT id FROM "NotificationOutbox"
                WHERE (status = 'PROCESSED' AND "processedAt" < ${outboxProcessedCutoff})
                   OR (status = 'FAILED' AND "failedAt" < ${outboxFailedCutoff})
                LIMIT ${batchLimit}
              )
              DELETE FROM "NotificationOutbox" WHERE id IN (SELECT id FROM to_delete);
            `;

            // 3. Step 2: Clean terminal push deliveries (30d) before PushSubscription check (Restrict FK)
            const deliveriesDel = await tx.$executeRaw`
              WITH to_delete AS (
                SELECT id FROM "PushDelivery"
                WHERE status IN ('ACCEPTED', 'FAILED', 'EXPIRED', 'CANCELLED')
                  AND "finalizedAt" < ${deliveryCutoff}
                LIMIT ${batchLimit}
              )
              DELETE FROM "PushDelivery" WHERE id IN (SELECT id FROM to_delete);
            `;

            // 4. Step 3: Clean old notifications (180d); cascades NotificationRecipient and any remaining PushDelivery
            const notificationsDel = await tx.$executeRaw`
              WITH to_delete AS (
                SELECT id FROM "Notification"
                WHERE "createdAt" < ${notifCutoff}
                LIMIT ${batchLimit}
              )
              DELETE FROM "Notification" WHERE id IN (SELECT id FROM to_delete);
            `;

            // 5. Step 4: Clean revoked or expired push subscriptions (60d) with no referencing deliveries
            const subscriptionsDel = await tx.$executeRaw`
              WITH to_delete AS (
                SELECT s.id FROM "PushSubscription" s
                WHERE (
                  (s.status = 'REVOKED' AND s."revokedAt" < ${subCutoff})
                  OR (s.status = 'EXPIRED' AND s."expiredAt" < ${subCutoff})
                )
                AND NOT EXISTS (
                  SELECT 1 FROM "PushDelivery" d WHERE d."pushSubscriptionId" = s.id
                )
                LIMIT ${batchLimit}
              )
              DELETE FROM "PushSubscription" WHERE id IN (SELECT id FROM to_delete);
            `;

            return {
              locked: true,
              outbox: Number(outboxDel),
              deliveries: Number(deliveriesDel),
              notifications: Number(notificationsDel),
              subscriptions: Number(subscriptionsDel),
            };
          },
          { timeout: 30000 },
        );

        if (!batchDeleted.locked) {
          if (batch === 0) {
            lockSkipped = true;
          } else {
            interruptedByLock = true;
          }
          break;
        }

        executed = true;
        batchesExecuted++;
        deletedCounts.outbox += batchDeleted.outbox;
        deletedCounts.deliveries += batchDeleted.deliveries;
        deletedCounts.notifications += batchDeleted.notifications;
        deletedCounts.subscriptions += batchDeleted.subscriptions;

        // Continue if any category hit batchLimit (deliveries purge can also unblock subscription deletes)
        const moreRemaining =
          batchDeleted.outbox >= batchLimit ||
          batchDeleted.deliveries >= batchLimit ||
          batchDeleted.notifications >= batchLimit ||
          batchDeleted.subscriptions >= batchLimit;

        if (!moreRemaining) {
          break;
        }

        if (batch === maxBatches - 1) {
          hitBatchCeiling = true;
          break;
        }

        // Pause 50ms between batches to release database resources on VPS
        await sleep(50);
      }

      const durationMs = Date.now() - startTime;
      if (lockSkipped) {
        this.logger.warn(
          JSON.stringify({
            event: 'retention.cleanup.skipped',
            reason: 'LOCKED',
            lockId: NOTIFICATION_RETENTION_ADVISORY_LOCK_ID,
            durationMs,
          }),
        );
        return {
          executed: false,
          reason: 'LOCKED',
          deletedCounts,
          batchesExecuted,
          batchLimitReached: false,
          durationMs,
        };
      }

      if (interruptedByLock) {
        this.logger.warn(
          JSON.stringify({
            event: 'retention.cleanup.completed',
            reason: 'LOCKED_MID_RUN',
            batchesExecuted,
            deletedCounts,
            durationMs,
          }),
        );
        return {
          executed: true,
          reason: 'LOCKED_MID_RUN',
          deletedCounts,
          batchesExecuted,
          batchLimitReached: false,
          durationMs,
        };
      }

      if (hitBatchCeiling) {
        this.logger.warn(
          JSON.stringify({
            event: 'retention.cleanup.completed',
            reason: 'BATCH_LIMIT_REACHED',
            batchesExecuted,
            deletedCounts,
            durationMs,
          }),
        );
        return {
          executed: true,
          reason: 'BATCH_LIMIT_REACHED',
          deletedCounts,
          batchesExecuted,
          batchLimitReached: true,
          durationMs,
        };
      }

      if (executed) {
        this.logger.log(
          JSON.stringify({
            event: 'retention.cleanup.completed',
            batchesExecuted,
            deletedCounts,
            durationMs,
          }),
        );
      }

      return {
        executed: true,
        deletedCounts,
        batchesExecuted,
        batchLimitReached: false,
        durationMs,
      };
    } catch (err: unknown) {
      const durationMs = Date.now() - startTime;
      const classified = classifyOperationalError(err, 'DATABASE_ERROR');
      this.logger.error(
        JSON.stringify({
          event: 'retention.cleanup.failed',
          batchesExecuted,
          deletedCounts,
          durationMs,
          errorCategory: classified.category,
          errorCode: classified.code,
        }),
      );
      throw err;
    }
  }
}
