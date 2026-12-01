import { Injectable, Logger, Optional } from '@nestjs/common';
import {
  PushDelivery,
  PushDeliveryStatus,
  SubscriptionStatus,
  Notification,
  PushSubscription,
  AdminUser,
  NotificationPreference,
  NotificationCategory,
  Role,
} from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { redactSensitiveString } from '../utils/operational-error-sanitizer';
import { NotificationOpsEventsService } from './notification-ops-events.service';
import {
  WebPushSenderService,
  WebPushSendResult,
} from './web-push-sender.service';
import {
  NOTIFICATION_EVENT_TYPES,
  isDirectlyAffectedSecurityEvent,
} from '../contracts/notification-events';

export interface PushDeliveryWithDetails extends PushDelivery {
  notification: Notification;
  pushSubscription: PushSubscription & {
    adminUser?:
      | (Partial<AdminUser> & {
          id: string;
          role: Role;
          isActive: boolean;
          lockedUntil?: Date | null;
          notificationPreferences?: NotificationPreference[];
        })
      | null;
  };
}

export interface DeliveryBatchResult {
  claimed: number;
  accepted: number;
  retried: number;
  failed: number;
  expired: number;
  cancelled: number;
}

export const AMBIGUOUS_DELIVERY_PREFIX = '[AMBIGUOUS_DELIVERY]';
export const AMBIGUOUS_LEASE_EXPIRED_ERROR =
  '[AMBIGUOUS_DELIVERY] Worker lease expired after dispatch attempt started; provider delivery could not be confirmed.';

@Injectable()
export class PushDeliveryProcessorService {
  private readonly logger = new Logger(PushDeliveryProcessorService.name);
  private readonly concurrency: number;
  private readonly opsEvents: NotificationOpsEventsService;
  private consecutiveVapidAuthErrors = 0;

  constructor(
    private readonly prisma: PrismaService,
    private readonly webPushSender: WebPushSenderService,
    @Optional() opsEvents?: NotificationOpsEventsService,
  ) {
    this.opsEvents = opsEvents ?? new NotificationOpsEventsService();
    this.concurrency = parseInt(process.env.PUSH_WORKER_CONCURRENCY || '5', 10);
  }

  getConsecutiveVapidAuthErrors(): number {
    return this.consecutiveVapidAuthErrors;
  }

  /**
   * 1. Atomically quarantines expired CLAIMED leases where dispatch had already started
   *    (lastAttemptAt >= claimedAt) into FAILED [AMBIGUOUS_DELIVERY], preventing resend.
   * 2. Claims claimable PENDING / RETRY rows or pre-dispatch expired CLAIMED rows
   *    (lastAttemptAt IS NULL OR lastAttemptAt < claimedAt) via FOR UPDATE SKIP LOCKED.
   */
  async claimBatch(
    batchSize: number = 20,
    leaseMs: number = 30000,
  ): Promise<PushDeliveryWithDetails[]> {
    // 1. Atomic stale-lease post-dispatch quarantine pass
    const quarantinedRows = await this.prisma.$queryRaw<
      Array<{ id: string; notificationId: string; attemptCount: number }>
    >`
      UPDATE "PushDelivery"
      SET "status" = 'FAILED'::"PushDeliveryStatus",
          "finalizedAt" = clock_timestamp(),
          "attemptCount" = "attemptCount" + 1,
          "responseStatusCode" = NULL,
          "lastError" = ${AMBIGUOUS_LEASE_EXPIRED_ERROR},
          "claimToken" = NULL,
          "claimedAt" = NULL,
          "claimExpiresAt" = NULL,
          "updatedAt" = clock_timestamp()
      WHERE "status" = 'CLAIMED'::"PushDeliveryStatus"
        AND "claimExpiresAt" < clock_timestamp()
        AND "lastAttemptAt" IS NOT NULL
        AND "lastAttemptAt" >= "claimedAt"
      RETURNING "id", "notificationId", "attemptCount";
    `;

    if (Array.isArray(quarantinedRows)) {
      for (const q of quarantinedRows) {
        this.opsEvents.recordEvent({
          event: 'push.delivery.ambiguous_quarantined',
          severity: 'ERROR',
          workerName: 'push',
          targetId: q.id,
          errorCategory: 'PROVIDER_ERROR',
          errorCode: 'AMBIGUOUS_LEASE_EXPIRED',
          logger: this.logger,
          details: {
            deliveryId: q.id,
            notificationId: q.notificationId,
            attemptCount: q.attemptCount,
            trigger: 'lease_expired_post_dispatch',
          },
        });
      }
    }

    // 2. Atomically claim eligible rows with CTE (excludes post-dispatch CLAIMED rows)
    const claimedRows = await this.prisma.$queryRaw<PushDelivery[]>`
      WITH claimable AS (
        SELECT "id"
        FROM "PushDelivery"
        WHERE ("status" IN ('PENDING'::"PushDeliveryStatus", 'RETRY'::"PushDeliveryStatus") AND "nextAttemptAt" <= clock_timestamp())
           OR (
             "status" = 'CLAIMED'::"PushDeliveryStatus"
             AND "claimExpiresAt" < clock_timestamp()
             AND ("lastAttemptAt" IS NULL OR "lastAttemptAt" < "claimedAt")
           )
        ORDER BY "nextAttemptAt" ASC, "createdAt" ASC
        LIMIT ${batchSize}
        FOR UPDATE SKIP LOCKED
      )
      UPDATE "PushDelivery" d
      SET "status" = 'CLAIMED'::"PushDeliveryStatus",
          "claimToken" = gen_random_uuid(),
          "claimedAt" = clock_timestamp(),
          "claimExpiresAt" = clock_timestamp() + (${leaseMs} * interval '1 millisecond'),
          "updatedAt" = clock_timestamp()
      FROM claimable
      WHERE d."id" = claimable."id"
      RETURNING d.*;
    `;

    if (!claimedRows || claimedRows.length === 0) {
      return [];
    }

    // 2. Fetch full relations for claimed items
    const claimedIds = claimedRows.map((r) => r.id);
    const deliveries = await this.prisma.pushDelivery.findMany({
      where: { id: { in: claimedIds } },
      include: {
        notification: true,
        pushSubscription: {
          include: {
            adminUser: {
              include: {
                notificationPreferences: true,
              },
            },
          },
        },
      },
    });

    // Match exact claimTokens from the atomic update
    const tokenMap = new Map(claimedRows.map((r) => [r.id, r.claimToken]));
    return deliveries
      .filter((d) => d.claimToken === tokenMap.get(d.id))
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  }

  /**
   * Helper to atomically cancel a claimed delivery with reason.
   */
  private async cancelDelivery(
    deliveryId: string,
    claimToken: string,
    reason: string,
  ): Promise<void> {
    await this.prisma.pushDelivery.updateMany({
      where: {
        id: deliveryId,
        status: PushDeliveryStatus.CLAIMED,
        claimToken,
      },
      data: {
        status: PushDeliveryStatus.CANCELLED,
        finalizedAt: new Date(),
        claimToken: null,
        claimedAt: null,
        claimExpiresAt: null,
        lastError: reason,
      },
    });
  }

  /**
   * Processes a single claimed PushDelivery outside of database transactions:
   * 1. Validates subscription status.
   * 2. Re-validates admin active/lock status, role matrix, and preferences at delivery time (P0-3c).
   * 3. Checks TTL expiresAt boundary (P1-1).
   * 4. Applies burst collapsing if excessive notifications (P0-4b).
   * 5. Calls Web Push transport.
   * 6. Performs fencing update on PushDelivery using claimToken.
   */
  async processDelivery(
    item: PushDeliveryWithDetails,
  ): Promise<
    'ACCEPTED' | 'RETRY' | 'FAILED' | 'EXPIRED' | 'CANCELLED' | 'SKIPPED'
  > {
    const claimToken = item.claimToken;
    if (!claimToken) {
      this.logger.warn(`Delivery ${item.id} has no claimToken. Skipping.`);
      return 'SKIPPED';
    }

    // 1. Check if subscription was revoked / expired before HTTP call
    if (item.pushSubscription.status !== SubscriptionStatus.ACTIVE) {
      this.logger.debug(
        `PushSubscription ${item.pushSubscriptionId} is ${item.pushSubscription.status}. Cancelling delivery ${item.id}.`,
      );
      await this.cancelDelivery(
        item.id,
        claimToken,
        `PushSubscription is ${item.pushSubscription.status}`,
      );
      return 'CANCELLED';
    }

    // 2. P0-3c: Delivery-time revalidation
    const admin = item.pushSubscription.adminUser;
    if (!admin || !admin.isActive) {
      this.logger.debug(
        `Admin user for delivery ${item.id} is inactive or missing. Cancelling.`,
      );
      await this.cancelDelivery(
        item.id,
        claimToken,
        'Admin user is deactivated or not found',
      );
      return 'CANCELLED';
    }

    if (admin.lockedUntil && admin.lockedUntil.getTime() > Date.now()) {
      this.logger.debug(
        `Admin user ${admin.id} is locked. Cancelling delivery ${item.id}.`,
      );
      await this.cancelDelivery(
        item.id,
        claimToken,
        'Admin user account is locked',
      );
      return 'CANCELLED';
    }

    // Role Matrix D3 check + Pre-Phase H directly affected security target exception
    const category = item.notification.category;
    const eventType = item.notification.eventType;
    const isDirectSecurityTarget =
      category === NotificationCategory.SECURITY &&
      isDirectlyAffectedSecurityEvent(eventType) &&
      item.notification.entityType === 'ADMIN_USER' &&
      item.notification.entityId === admin.id;

    let eligible = false;
    if (admin.role === Role.SUPER_ADMIN || isDirectSecurityTarget) {
      eligible = true;
    } else if (admin.role === Role.ADMIN) {
      if (category === NotificationCategory.APPOINTMENT) {
        eligible = true;
      } else if (category === NotificationCategory.SECURITY) {
        eligible =
          eventType === NOTIFICATION_EVENT_TYPES.SECURITY_ACCOUNT_LOCKED;
      }
    } else if (admin.role === Role.MANAGER) {
      eligible = category === NotificationCategory.APPOINTMENT;
    }

    if (!eligible) {
      this.logger.debug(
        `Event ${eventType} / Category ${category} not allowed for admin role ${admin.role}. Cancelling delivery ${item.id}.`,
      );
      await this.cancelDelivery(
        item.id,
        claimToken,
        `Event ${eventType} / Category ${category} is not permitted for role ${admin.role}`,
      );
      return 'CANCELLED';
    }

    // Preference check
    const pref = admin.notificationPreferences?.find(
      (p) => p.category === category,
    );
    if (pref && !pref.pushEnabled) {
      this.logger.debug(
        `Push disabled for category ${category} by admin ${admin.id}. Cancelling delivery ${item.id}.`,
      );
      await this.cancelDelivery(
        item.id,
        claimToken,
        `Push notification disabled for category ${category}`,
      );
      return 'CANCELLED';
    }

    // 3. P1-1: Check if delivery has reached expiresAt before network send (fallback to 24h if null)
    const effectiveExpiresAt =
      item.expiresAt ||
      new Date(item.createdAt.getTime() + 24 * 60 * 60 * 1000);
    if (effectiveExpiresAt.getTime() <= Date.now()) {
      this.logger.debug(
        `Delivery ${item.id} has reached effectiveExpiresAt. Marking EXPIRED.`,
      );
      await this.prisma.pushDelivery.updateMany({
        where: { id: item.id, status: PushDeliveryStatus.CLAIMED, claimToken },
        data: {
          status: PushDeliveryStatus.EXPIRED,
          finalizedAt: new Date(),
          claimToken: null,
          claimedAt: null,
          claimExpiresAt: null,
          lastError: 'Delivery TTL expired before send attempt',
        },
      });
      return 'EXPIRED';
    }

    // 4. P0-4b: Push burst collapsing (> burstLimit pushes in burstWindowMinutes -> collapsed summary body)
    const burstWindowMinutes = parseInt(
      process.env.PUSH_BURST_WINDOW_MINUTES || '5',
      10,
    );
    const burstLimit = parseInt(process.env.PUSH_BURST_LIMIT || '5', 10);
    const burstWindowStart = new Date(
      Date.now() - burstWindowMinutes * 60 * 1000,
    );

    const recentDeliveriesCount = await this.prisma.pushDelivery.count({
      where: {
        pushSubscription: { adminUserId: admin.id },
        createdAt: { gte: burstWindowStart },
        status: {
          in: [PushDeliveryStatus.ACCEPTED, PushDeliveryStatus.CLAIMED],
        },
        id: { not: item.id },
      },
    });

    let wirePayload = this.webPushSender.buildWirePayload(item.notification);
    if (
      recentDeliveriesCount >= burstLimit &&
      category !== NotificationCategory.SYSTEM &&
      category !== NotificationCategory.SECURITY
    ) {
      const totalCount = recentDeliveriesCount + 1;
      wirePayload = {
        ...wirePayload,
        title: 'VIP Nails & Spa',
        body: `Bạn có ${totalCount} thông báo mới`,
        tag: `burst:${admin.id}`,
      };
    }

    // Step 5 (H4 Crash-After-Send Fence): Record attempt dispatch timestamp BEFORE opening any socket.
    // Uses PostgreSQL clock_timestamp() + GREATEST(..., claimedAt) so node/PG clock skew cannot defeat
    // stale-lease post-dispatch quarantine. Released immediately before network I/O (zero long DB lock).
    const preSendMarker = await this.prisma.$queryRaw<Array<{ id: string }>>`
      UPDATE "PushDelivery"
      SET "lastAttemptAt" = GREATEST(clock_timestamp(), "claimedAt"),
          "updatedAt" = clock_timestamp()
      WHERE "id" = ${item.id}::uuid
        AND "status" = 'CLAIMED'::"PushDeliveryStatus"
        AND "claimToken" = ${claimToken}::uuid
      RETURNING "id";
    `;

    if (!Array.isArray(preSendMarker) || preSendMarker.length === 0) {
      this.logger.warn(
        `Pre-send fence failed for delivery ${item.id} (lease expired or cancelled before socket creation). Skipping network call.`,
      );
      return 'SKIPPED';
    }

    // Call Web Push network service OUTSIDE DB transaction (Zero DB lock during network call)
    const sendResult = await this.webPushSender.sendNotification(
      {
        endpoint: item.pushSubscription.endpoint,
        p256dh: item.pushSubscription.p256dh,
        auth: item.pushSubscription.auth,
      },
      wirePayload,
    );

    // Handle response and update with claimToken fencing
    return this.handleSendResult(item, claimToken, sendResult);
  }

  private recordLateAckAfterLeaseLoss(
    item: PushDeliveryWithDetails,
    statusCode: number | null,
  ): void {
    this.opsEvents.recordEvent({
      event: 'push.delivery.late_ack_after_lease_loss',
      severity: 'WARN',
      workerName: 'push',
      targetId: item.id,
      logger: this.logger,
      details: {
        deliveryId: item.id,
        notificationId: item.notificationId,
        responseStatusCode: statusCode,
      },
    });
  }

  /**
   * Applies RFC 8030 + H1/H4 conservative network-boundary rules with claimToken fencing.
   */
  private async handleSendResult(
    item: PushDeliveryWithDetails,
    claimToken: string,
    sendResult: WebPushSendResult,
  ): Promise<'ACCEPTED' | 'RETRY' | 'FAILED' | 'EXPIRED' | 'SKIPPED'> {
    const statusCode = sendResult.statusCode;

    // 1. Success: strictly HTTP 201 Created (RFC 8030 provider acceptance)
    if (sendResult.ok && statusCode === 201) {
      this.consecutiveVapidAuthErrors = 0;
      const updateRes = await this.prisma.pushDelivery.updateMany({
        where: {
          id: item.id,
          status: PushDeliveryStatus.CLAIMED,
          claimToken,
        },
        data: {
          status: PushDeliveryStatus.ACCEPTED,
          acceptedAt: new Date(),
          finalizedAt: new Date(),
          lastAttemptAt: new Date(),
          attemptCount: { increment: 1 },
          responseStatusCode: statusCode,
          lastError: null,
          claimToken: null,
          claimedAt: null,
          claimExpiresAt: null,
        },
      });

      if (updateRes.count === 0) {
        this.recordLateAckAfterLeaseLoss(item, statusCode);
        return 'SKIPPED';
      }

      // Update subscription's lastDeliveredAt
      await this.prisma.pushSubscription.updateMany({
        where: {
          id: item.pushSubscriptionId,
          status: SubscriptionStatus.ACTIVE,
        },
        data: { lastDeliveredAt: new Date() },
      });

      return 'ACCEPTED';
    }

    // 2. 404 Not Found or 410 Gone: subscription unregistered / expired
    if (statusCode === 404 || statusCode === 410) {
      this.logger.log(
        `Subscription ${item.pushSubscriptionId} reported ${statusCode} Gone/NotFound. Auto-expiring subscription and cancelling sibling deliveries.`,
      );

      let updated = false;
      let cancelledSiblingDeliveries = 0;
      await this.prisma.$transaction(async (tx) => {
        const updateRes = await tx.pushDelivery.updateMany({
          where: {
            id: item.id,
            status: PushDeliveryStatus.CLAIMED,
            claimToken,
          },
          data: {
            status: PushDeliveryStatus.EXPIRED,
            finalizedAt: new Date(),
            lastAttemptAt: new Date(),
            attemptCount: { increment: 1 },
            responseStatusCode: statusCode,
            lastError:
              redactSensitiveString(sendResult.errorMessage, 250) ||
              `Subscription expired (${statusCode})`,
            claimToken: null,
            claimedAt: null,
            claimExpiresAt: null,
          },
        });

        if (updateRes.count === 1) {
          updated = true;
          // Mark subscription as EXPIRED
          await tx.pushSubscription.updateMany({
            where: {
              id: item.pushSubscriptionId,
              status: SubscriptionStatus.ACTIVE,
            },
            data: {
              status: SubscriptionStatus.EXPIRED,
              expiredAt: new Date(),
            },
          });

          // Cancel sibling pending/retry deliveries for this subscription
          const cancelRes = await tx.pushDelivery.updateMany({
            where: {
              pushSubscriptionId: item.pushSubscriptionId,
              status: {
                in: [PushDeliveryStatus.PENDING, PushDeliveryStatus.RETRY],
              },
            },
            data: {
              status: PushDeliveryStatus.CANCELLED,
              finalizedAt: new Date(),
              lastError: 'Subscription expired (404/410)',
            },
          });
          cancelledSiblingDeliveries = cancelRes.count;
        }
      });

      if (!updated) {
        this.recordLateAckAfterLeaseLoss(item, statusCode);
        return 'SKIPPED';
      }

      this.opsEvents.recordEvent({
        event: 'push.subscription.expired',
        severity: 'INFO',
        workerName: 'push',
        targetId: item.pushSubscriptionId,
        logger: this.logger,
        details: {
          subscriptionId: item.pushSubscriptionId,
          statusCode,
          cancelledSiblingDeliveries,
        },
      });
      return 'EXPIRED';
    }

    // 3. Conservative Ambiguous Outcome Classification (NEVER auto-retried!):
    // - Post-transmission network timeout/interrupt/reset/unproven statusCode: null failure
    // - HTTP 500, 502, 504 (or non-503 5xx)
    const isRetryableSignal =
      sendResult.networkOutcome === 'PROVIDER_RETRYABLE' ||
      sendResult.networkOutcome === 'KNOWN_NOT_SENT_RETRYABLE' ||
      (sendResult.networkOutcome === undefined &&
        (statusCode === 429 || statusCode === 503));

    const isKnownPermanentError =
      statusCode === 400 ||
      statusCode === 401 ||
      statusCode === 403 ||
      statusCode === 413 ||
      (statusCode !== null && statusCode >= 300 && statusCode < 400) ||
      sendResult.networkOutcome === 'REDIRECT_REJECTED' ||
      sendResult.networkOutcome === 'SSRF_BLOCKED' ||
      sendResult.networkOutcome === 'KNOWN_NOT_SENT_TLS_CERT' ||
      sendResult.networkOutcome === 'PERMANENT_CLIENT_ERROR' ||
      sendResult.networkOutcome === 'VAPID_AUTH_ERROR';

    const isAmbiguous =
      sendResult.ambiguous === true ||
      sendResult.networkOutcome === 'AMBIGUOUS_DELIVERY' ||
      (statusCode !== null && statusCode >= 500 && statusCode !== 503) ||
      (!isRetryableSignal && !isKnownPermanentError);

    if (isAmbiguous) {
      const sanitizedMsg =
        redactSensitiveString(sendResult.errorMessage, 250) ||
        'Delivery outcome uncertain after transmission boundary';
      const markedError = sanitizedMsg.startsWith(AMBIGUOUS_DELIVERY_PREFIX)
        ? sanitizedMsg
        : `${AMBIGUOUS_DELIVERY_PREFIX} ${sanitizedMsg}`;

      const updateRes = await this.prisma.pushDelivery.updateMany({
        where: {
          id: item.id,
          status: PushDeliveryStatus.CLAIMED,
          claimToken,
        },
        data: {
          status: PushDeliveryStatus.FAILED,
          finalizedAt: new Date(),
          lastAttemptAt: new Date(),
          attemptCount: item.attemptCount + 1,
          responseStatusCode: statusCode,
          lastError: markedError,
          claimToken: null,
          claimedAt: null,
          claimExpiresAt: null,
        },
      });

      if (updateRes.count === 0) {
        this.recordLateAckAfterLeaseLoss(item, statusCode);
        return 'SKIPPED';
      }

      this.opsEvents.recordEvent({
        event: 'push.delivery.ambiguous_quarantined',
        severity: 'ERROR',
        workerName: 'push',
        targetId: item.id,
        errorCategory: 'PROVIDER_ERROR',
        errorCode:
          statusCode !== null
            ? `AMBIGUOUS_HTTP_${statusCode}`
            : 'AMBIGUOUS_NETWORK',
        logger: this.logger,
        details: {
          deliveryId: item.id,
          notificationId: item.notificationId,
          attemptCount: item.attemptCount + 1,
          responseStatusCode: statusCode,
          networkPhase: sendResult.networkPhase ?? 'UNPROVEN_FAILURE',
          trigger:
            statusCode !== null
              ? `http_${statusCode}`
              : (sendResult.networkPhase ?? 'post_write_uncertain'),
        },
      });

      return 'FAILED';
    }

    // 4. Permanent client / auth / payload / redirect / SSRF / TLS-cert failures (never retry)
    if (isKnownPermanentError) {
      if (statusCode === 401 || statusCode === 403) {
        this.consecutiveVapidAuthErrors++;
        this.opsEvents.recordEvent({
          event: 'push.vapid.auth_error',
          severity: 'ERROR',
          workerName: 'push',
          targetId: item.id,
          errorCategory: 'AUTHENTICATION_ERROR',
          errorCode: `VAPID_HTTP_${statusCode}`,
          logger: this.logger,
          details: {
            deliveryId: item.id,
            statusCode,
            consecutiveVapidAuthErrors: this.consecutiveVapidAuthErrors,
          },
        });
        if (this.consecutiveVapidAuthErrors >= 3) {
          this.logger.error(
            `Critical: ${this.consecutiveVapidAuthErrors} consecutive VAPID authentication errors (${statusCode}). Check VAPID credentials immediately!`,
          );
        }
      }

      const safeErr =
        redactSensitiveString(sendResult.errorMessage, 250) ||
        `Permanent failure (${sendResult.networkOutcome ?? statusCode ?? 'ERROR'})`;

      const updateRes = await this.prisma.pushDelivery.updateMany({
        where: {
          id: item.id,
          status: PushDeliveryStatus.CLAIMED,
          claimToken,
        },
        data: {
          status: PushDeliveryStatus.FAILED,
          finalizedAt: new Date(),
          lastAttemptAt: new Date(),
          attemptCount: { increment: 1 },
          responseStatusCode: statusCode,
          lastError: safeErr,
          claimToken: null,
          claimedAt: null,
          claimExpiresAt: null,
        },
      });

      if (updateRes.count === 0) {
        this.recordLateAckAfterLeaseLoss(item, statusCode);
        return 'SKIPPED';
      }

      this.opsEvents.recordEvent({
        event: 'push.delivery.failed',
        severity: 'WARN',
        workerName: 'push',
        targetId: item.id,
        errorCategory:
          statusCode === 401 || statusCode === 403
            ? 'AUTHENTICATION_ERROR'
            : 'PROVIDER_ERROR',
        errorCode:
          statusCode !== null
            ? `HTTP_${statusCode}`
            : (sendResult.networkOutcome ?? 'PERMANENT_FAILED'),
        logger: this.logger,
        details: {
          deliveryId: item.id,
          notificationId: item.notificationId,
          statusCode,
          terminalStatus: 'FAILED',
        },
      });

      return 'FAILED';
    }

    // 5. Proven retry-safe outcomes ONLY: HTTP 429, explicit 503, or proven pre-transmission KNOWN_NOT_SENT
    const safeRetryErr =
      redactSensitiveString(sendResult.errorMessage, 250) ||
      'Retryable delivery error';
    const nextAttempt = item.attemptCount + 1;
    if (nextAttempt >= item.maxAttempts) {
      this.logger.warn(
        `Delivery ${item.id} exhausted max attempts (${nextAttempt}/${item.maxAttempts}). Marking FAILED.`,
      );
      const updateRes = await this.prisma.pushDelivery.updateMany({
        where: {
          id: item.id,
          status: PushDeliveryStatus.CLAIMED,
          claimToken,
        },
        data: {
          status: PushDeliveryStatus.FAILED,
          finalizedAt: new Date(),
          lastAttemptAt: new Date(),
          attemptCount: nextAttempt,
          responseStatusCode: statusCode,
          lastError: safeRetryErr,
          claimToken: null,
          claimedAt: null,
          claimExpiresAt: null,
        },
      });

      if (updateRes.count === 0) {
        this.recordLateAckAfterLeaseLoss(item, statusCode);
        return 'SKIPPED';
      }

      this.opsEvents.recordEvent({
        event: 'push.delivery.failed',
        severity: 'ERROR',
        workerName: 'push',
        targetId: item.id,
        errorCategory: statusCode !== null ? 'PROVIDER_ERROR' : 'NETWORK_ERROR',
        errorCode:
          statusCode !== null
            ? `HTTP_${statusCode}_MAX_ATTEMPTS`
            : 'KNOWN_NOT_SENT_MAX_ATTEMPTS',
        logger: this.logger,
        details: {
          deliveryId: item.id,
          notificationId: item.notificationId,
          attemptCount: nextAttempt,
          terminalStatus: 'FAILED',
        },
      });

      return 'FAILED';
    }

    // Calculate retry backoff (respecting Retry-After if provided)
    let backoffMs = 10000 * Math.pow(2, nextAttempt - 1);
    if (sendResult.retryAfterSeconds !== null) {
      // Clamp between 5s and 300s
      backoffMs = Math.min(
        Math.max(sendResult.retryAfterSeconds * 1000, 5000),
        300000,
      );
    }

    const nextAttemptAt = new Date(Date.now() + backoffMs);

    // P1-1: Check if nextAttemptAt exceeds expiresAt boundary (fallback to 24h if null)
    const effectiveExpiresAt =
      item.expiresAt ||
      new Date(item.createdAt.getTime() + 24 * 60 * 60 * 1000);

    if (nextAttemptAt > effectiveExpiresAt) {
      this.logger.warn(
        `Delivery ${item.id} nextAttemptAt (${nextAttemptAt.toISOString()}) exceeds effectiveExpiresAt (${effectiveExpiresAt.toISOString()}). Marking EXPIRED.`,
      );
      const updateRes = await this.prisma.pushDelivery.updateMany({
        where: {
          id: item.id,
          status: PushDeliveryStatus.CLAIMED,
          claimToken,
        },
        data: {
          status: PushDeliveryStatus.EXPIRED,
          finalizedAt: new Date(),
          lastAttemptAt: new Date(),
          attemptCount: nextAttempt,
          responseStatusCode: statusCode,
          lastError: safeRetryErr || 'Delivery expired during retry backoff',
          claimToken: null,
          claimedAt: null,
          claimExpiresAt: null,
        },
      });
      if (updateRes.count === 0) {
        this.recordLateAckAfterLeaseLoss(item, statusCode);
        return 'SKIPPED';
      }
      return 'EXPIRED';
    }

    const updateRes = await this.prisma.pushDelivery.updateMany({
      where: {
        id: item.id,
        status: PushDeliveryStatus.CLAIMED,
        claimToken,
      },
      data: {
        status: PushDeliveryStatus.RETRY,
        lastAttemptAt: new Date(),
        nextAttemptAt,
        attemptCount: nextAttempt,
        responseStatusCode: statusCode,
        lastError: safeRetryErr,
        claimToken: null,
        claimedAt: null,
        claimExpiresAt: null,
      },
    });

    if (updateRes.count === 0) {
      this.recordLateAckAfterLeaseLoss(item, statusCode);
      return 'SKIPPED';
    }
    return 'RETRY';
  }

  /**
   * Processes a batch of claimed PushDeliveries with bounded concurrency.
   */
  async processBatch(
    items: PushDeliveryWithDetails[],
  ): Promise<DeliveryBatchResult> {
    const result: DeliveryBatchResult = {
      claimed: items.length,
      accepted: 0,
      retried: 0,
      failed: 0,
      expired: 0,
      cancelled: 0,
    };

    if (items.length === 0) {
      return result;
    }

    // Bounded concurrency pool
    const queue = [...items];
    const workerPromises = Array.from({
      length: Math.min(this.concurrency, items.length),
    }).map(async () => {
      while (queue.length > 0) {
        const item = queue.shift();
        if (!item) break;

        const outcome = await this.processDelivery(item);
        switch (outcome) {
          case 'ACCEPTED':
            result.accepted++;
            break;
          case 'RETRY':
            result.retried++;
            break;
          case 'FAILED':
            result.failed++;
            break;
          case 'EXPIRED':
            result.expired++;
            break;
          case 'CANCELLED':
            result.cancelled++;
            break;
        }
      }
    });

    await Promise.all(workerPromises);
    return result;
  }
}
