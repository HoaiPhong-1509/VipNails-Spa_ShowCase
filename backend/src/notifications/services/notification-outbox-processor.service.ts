import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import {
  Prisma,
  NotificationOutbox,
  OutboxStatus,
  NotificationCategory,
  PushDeliveryStatus,
} from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { extractDirectSecurityTargetAdminId } from '../contracts/notification-events';
import { NotificationContentFormatter } from '../formatters/notification-content.formatter';
import { NotificationRecipientResolverService } from './notification-recipient-resolver.service';
import { SystemAlertEscalationService } from './system-alert-escalation.service';
import {
  OPERATIONAL_EVENT_BUS,
  type OperationalEventBus,
} from '../../operational-events/operational-event-bus';
import { emitNotificationUnreadChangedSafe } from '../../operational-events/operational-events.types';

export interface BatchProcessResult {
  processed: number;
  failed: number;
}

class StaleOutboxLeaseError extends Error {
  constructor(itemId: string) {
    super(
      `Outbox item ${itemId} lease was reclaimed or finalized by another worker.`,
    );
    this.name = 'StaleOutboxLeaseError';
  }
}

function buildClaimFenceWhere(
  item: NotificationOutbox,
): Prisma.NotificationOutboxWhereInput {
  return {
    id: item.id,
    status: OutboxStatus.CLAIMED,
    ...(item.claimedAt ? { claimedAt: item.claimedAt } : {}),
  };
}

@Injectable()
export class NotificationOutboxProcessorService {
  private readonly logger = new Logger(NotificationOutboxProcessorService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly formatter: NotificationContentFormatter,
    private readonly recipientResolver: NotificationRecipientResolverService,
    @Optional()
    private readonly escalationService?: SystemAlertEscalationService,
    @Optional()
    @Inject(OPERATIONAL_EVENT_BUS)
    private readonly operationalEventBus?: OperationalEventBus,
  ) {}

  /**
   * Claims a batch of claimable outbox items using PostgreSQL FOR UPDATE SKIP LOCKED
   * and clock_timestamp() for monotonic, distributed-safe atomic leases.
   * Also reclaims stale leases where claimExpiresAt < clock_timestamp().
   */
  async claimBatch(
    batchSize: number = 20,
    leaseMs: number = 60000,
  ): Promise<NotificationOutbox[]> {
    return this.prisma.$queryRaw<NotificationOutbox[]>`
      WITH claimable AS (
        SELECT "id"
        FROM "NotificationOutbox"
        WHERE ("status" = 'PENDING'::"OutboxStatus" AND "scheduledAt" <= clock_timestamp())
           OR ("status" = 'CLAIMED'::"OutboxStatus" AND "claimExpiresAt" < clock_timestamp())
        ORDER BY "scheduledAt" ASC, "createdAt" ASC
        LIMIT ${batchSize}
        FOR UPDATE SKIP LOCKED
      )
      UPDATE "NotificationOutbox" o
      SET "status" = 'CLAIMED'::"OutboxStatus",
          "claimedAt" = clock_timestamp(),
          "claimExpiresAt" = clock_timestamp() + (${leaseMs} * interval '1 millisecond'),
          "updatedAt" = clock_timestamp()
      FROM claimable
      WHERE o."id" = claimable."id"
      RETURNING o.*;
    `;
  }

  /**
   * Processes a single claimed outbox item atomically within a transaction:
   * 1. Formats notification title/body/metadata.
   * 2. Resolves in-app recipients and push delivery subscriptions.
   * 3. Creates Notification, NotificationRecipient, and PushDelivery records.
   * 4. Updates NotificationOutbox to PROCESSED.
   * If any step fails, catches error and increments retryCount with exponential backoff or marks FAILED.
   */
  async processItem(item: NotificationOutbox): Promise<boolean> {
    try {
      const payload = (item.payload || {}) as Record<string, unknown>;
      const actorAdminId =
        typeof payload.actorAdminId === 'string' ? payload.actorAdminId : null;

      // Format notification content (throws on unknown eventType)
      const formatted = this.formatter.format(item.eventType, payload);
      const targetAdminUserId = extractDirectSecurityTargetAdminId(
        item.eventType,
        payload,
      );

      let createdNotificationId: string | null = null;
      let createdNotificationAt = new Date();
      let newlyCreatedRecipientAdminIds: string[] = [];

      await this.prisma.$transaction(async (tx) => {
        // Resolve recipients
        const { inAppRecipientAdminIds, targetPushSubscriptionIds } =
          await this.recipientResolver.resolveRecipients(
            tx,
            item.eventType,
            formatted.category,
            actorAdminId,
            targetAdminUserId,
          );

        // Find or create Notification (idempotent on outboxId)
        const existingNotification = await tx.notification.findUnique({
          where: { outboxId: item.id },
        });
        let notification = existingNotification;

        if (!notification) {
          notification = await tx.notification.create({
            data: {
              outboxId: item.id,
              eventType: item.eventType,
              category: formatted.category,
              title: formatted.title,
              body: formatted.body,
              entityType: formatted.entityType,
              entityId: formatted.entityId,
              metadata: formatted.metadata as Prisma.InputJsonValue,
            },
          });
        }

        createdNotificationId = notification.id;
        createdNotificationAt =
          notification.createdAt instanceof Date
            ? notification.createdAt
            : new Date();

        // Fan-out In-App Recipients (atomic DB RETURNING of exact inserted rows)
        const uniqueInAppRecipientIds = Array.from(
          new Set(
            inAppRecipientAdminIds.filter(
              (id): id is string => typeof id === 'string' && id.length > 0,
            ),
          ),
        );

        if (uniqueInAppRecipientIds.length > 0) {
          const createdRecipients =
            await tx.notificationRecipient.createManyAndReturn({
              data: uniqueInAppRecipientIds.map((adminUserId) => ({
                notificationId: notification.id,
                adminUserId,
                isRead: false,
              })),
              skipDuplicates: true,
              select: { adminUserId: true },
            });

          newlyCreatedRecipientAdminIds = Array.from(
            new Set(
              createdRecipients
                .map((row) => row.adminUserId)
                .filter(
                  (id): id is string => typeof id === 'string' && id.length > 0,
                ),
            ),
          );
        }

        // Fan-out Push Deliveries (PENDING) with category TTL-derived expiresAt (P1-1 & P1-3)
        if (targetPushSubscriptionIds.length > 0) {
          const ttlSeconds =
            formatted.category === NotificationCategory.APPOINTMENT
              ? 14400
              : 86400;
          const expiresAt = new Date(Date.now() + ttlSeconds * 1000);

          await tx.pushDelivery.createMany({
            data: targetPushSubscriptionIds.map((pushSubscriptionId) => ({
              notificationId: notification.id,
              pushSubscriptionId,
              status: PushDeliveryStatus.PENDING,
              attemptCount: 0,
              maxAttempts: 3,
              nextAttemptAt: new Date(),
              expiresAt,
            })),
            skipDuplicates: true,
          });
        }

        // Finalize Outbox record to PROCESSED only if our CLAIMED lease still owns it
        const finalizeRes = await tx.notificationOutbox.updateMany({
          where: buildClaimFenceWhere(item),
          data: {
            status: OutboxStatus.PROCESSED,
            processedAt: new Date(),
            claimedAt: null,
            claimExpiresAt: null,
            lastError: null,
          },
        });
        if (finalizeRes.count === 0) {
          throw new StaleOutboxLeaseError(item.id);
        }
      });

      // Emit near-realtime unread signal strictly after transaction commit
      if (
        this.operationalEventBus &&
        createdNotificationId &&
        newlyCreatedRecipientAdminIds.length > 0
      ) {
        emitNotificationUnreadChangedSafe(
          this.operationalEventBus,
          this.logger,
          {
            notificationId: createdNotificationId,
            createdAt: createdNotificationAt,
            recipientAdminIds: newlyCreatedRecipientAdminIds,
          },
        );
      }

      // P0-1(b): Immediate escalation if Super Admin has no active push subscriptions
      if (
        formatted.category === NotificationCategory.SYSTEM &&
        createdNotificationId
      ) {
        const candidateAdmins = await this.prisma.adminUser.findMany({
          where: {
            role: 'SUPER_ADMIN',
            isActive: true,
            OR: [{ lockedUntil: null }, { lockedUntil: { lte: new Date() } }],
          },
          select: { id: true },
        });

        const activeSubCount = await this.prisma.pushSubscription.count({
          where: {
            adminUserId: { in: candidateAdmins.map((a) => a.id) },
            status: 'ACTIVE',
          },
        });

        if (activeSubCount === 0 && this.escalationService) {
          await this.escalationService.sendEscalationAlert({
            notificationId: createdNotificationId,
            eventType: item.eventType,
            title: formatted.title,
            body: formatted.body,
            reason:
              'Super Admin has no ACTIVE push subscriptions. Immediate email escalation triggered.',
          });
        }
      }

      return true;
    } catch (error: any) {
      if (error instanceof StaleOutboxLeaseError) {
        this.logger.warn(error.message);
        return false;
      }
      await this.handleItemFailure(item, error);
      return false;
    }
  }

  /**
   * Handles failure for an individual outbox item:
   * Increments retry count with exponential backoff or transitions to terminal FAILED state.
   */
  private async handleItemFailure(
    item: NotificationOutbox,
    error: unknown,
  ): Promise<void> {
    const nextRetryCount = item.retryCount + 1;
    const rawErrorMessage =
      error instanceof Error ? error.message : String(error);
    const lastError = rawErrorMessage.slice(0, 1000);

    this.logger.warn(
      `Failed processing outbox item ${item.id} (attempt ${nextRetryCount}/${item.maxRetries}): ${lastError}`,
    );

    try {
      const fenceWhere = buildClaimFenceWhere(item);
      const updateRes =
        nextRetryCount >= item.maxRetries
          ? await this.prisma.notificationOutbox.updateMany({
              where: fenceWhere,
              data: {
                status: OutboxStatus.FAILED,
                failedAt: new Date(),
                claimedAt: null,
                claimExpiresAt: null,
                retryCount: nextRetryCount,
                lastError,
              },
            })
          : await this.prisma.notificationOutbox.updateMany({
              where: fenceWhere,
              data: {
                status: OutboxStatus.PENDING,
                scheduledAt: new Date(
                  Date.now() + 5000 * Math.pow(2, nextRetryCount - 1),
                ),
                claimedAt: null,
                claimExpiresAt: null,
                retryCount: nextRetryCount,
                lastError,
              },
            });

      if (updateRes.count === 0) {
        this.logger.warn(
          `Fenced outbox failure update for ${item.id} affected 0 rows (lease reclaimed or already finalized).`,
        );
      }
    } catch (updateErr: unknown) {
      const updateErrMsg =
        updateErr instanceof Error ? updateErr.message : String(updateErr);
      this.logger.error(
        `Failed updating outbox failure state for ${item.id}: ${updateErrMsg}`,
      );
    }
  }

  /**
   * Processes a batch of claimed items. One item's failure does NOT abort the batch.
   */
  async processBatch(items: NotificationOutbox[]): Promise<BatchProcessResult> {
    let processed = 0;
    let failed = 0;

    for (const item of items) {
      const ok = await this.processItem(item);
      if (ok) {
        processed++;
      } else {
        failed++;
      }
    }

    return { processed, failed };
  }
}
