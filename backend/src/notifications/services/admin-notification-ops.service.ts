import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import {
  NotificationCategory,
  OutboxStatus,
  Prisma,
  PushDeliveryStatus,
  Role,
  SubscriptionStatus,
} from '@prisma/client';
import { format } from 'date-fns';
import { toZonedTime } from 'date-fns-tz';
import { PrismaService } from '../../prisma/prisma.service';
import {
  EVENT_CATEGORY_MAP,
  NotificationEventType,
} from '../contracts/notification-events';
import type { WorkerHealthSnapshot } from '../contracts/worker-health.contract';
import {
  ListOpsDeliveriesQueryDto,
  ListOpsEventsQueryDto,
  ListOpsOutboxQueryDto,
} from '../dto/ops-query.dto';
import {
  decodeOpsCursor,
  encodeOpsCursor,
  maskPushEndpoint,
  sanitizeDeliveryOperationalError,
  sanitizeOutboxOperationalError,
} from '../utils/ops-cursor-and-masking';
import {
  classifyOperationalError,
  redactSensitiveString,
} from '../utils/operational-error-sanitizer';
import { NotificationOutboxWorker } from '../workers/notification-outbox.worker';
import { PushDeliveryWorker } from '../workers/push-delivery.worker';
import {
  NotificationRetentionWorker,
  RETENTION_SCHEDULE_TIMEZONE,
  getNextRetentionRunAt,
} from '../workers/notification-retention.worker';
import { NotificationAlertEvaluatorService } from './notification-alert-evaluator.service';
import { NotificationOpsEventsService } from './notification-ops-events.service';
import { resolveRetentionCutoffs } from './notification-retention.service';
import { PushDeliveryProcessorService } from './push-delivery-processor.service';
import { SystemAlertEscalationService } from './system-alert-escalation.service';
import { WebPushSenderService } from './web-push-sender.service';

export type TelemetryAvailabilityStatus =
  | 'OK'
  | 'PARTIAL_UNAVAILABLE'
  | 'UNAVAILABLE';

export interface RetentionBacklogProbes {
  outbox: boolean | null;
  deliveries: boolean | null;
  notifications: boolean | null;
  subscriptions: boolean | null;
  anyEligibleBacklog: boolean | null;
  probeStatus: TelemetryAvailabilityStatus;
  backlogStatus: 'NO_ELIGIBLE_BACKLOG' | 'BACKLOG_PRESENT' | 'UNKNOWN';
}

export interface OpsOutboxItemDto {
  id: string;
  eventType: string;
  category: NotificationCategory | null;
  status: OutboxStatus;
  retryCount: number;
  maxRetries: number;
  leaseExpired: boolean;
  errorCategory: string | null;
  sanitizedError: string | null;
  scheduledAt: string;
  claimedAt: string | null;
  claimExpiresAt: string | null;
  processedAt: string | null;
  failedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface OpsDeliveryItemDto {
  id: string;
  notificationId: string;
  eventType: string | null;
  category: NotificationCategory | null;
  status: PushDeliveryStatus;
  isAmbiguous: boolean;
  isAcknowledged: boolean;
  failureClassification: 'NONE' | 'FAILED' | 'AMBIGUOUS_DELIVERY';
  leaseExpired: boolean;
  attemptCount: number;
  maxAttempts: number;
  responseStatusCode: number | null;
  errorCategory: string | null;
  sanitizedError: string | null;
  subscriptionStatus: SubscriptionStatus | null;
  deviceLabel: string | null;
  endpointHost: string | null;
  endpointSuffix: string | null;
  recipientRole: Role | null;
  createdAt: string;
  lastAttemptAt: string | null;
  nextAttemptAt: string | null;
  claimExpiresAt: string | null;
  finalizedAt: string | null;
}

function buildUnknownWorkerSnapshot(
  workerName: 'outbox' | 'push' | 'retention',
  nowIso: string,
): WorkerHealthSnapshot {
  return {
    workerName,
    enabled: false,
    running: false,
    status: 'UNKNOWN',
    disabledReason: null,
    lastPollAt: null,
    lastRunAt: null,
    lastSuccessAt: null,
    lastErrorAt: null,
    lastErrorCategory: null,
    lastErrorCode: null,
    consecutiveFailures: 0,
    lastDurationMs: null,
    currentBacklog: null,
    startedAt: null,
    stoppedAt: null,
    updatedAt: nowIso,
    isRunning: false,
    isShuttingDown: false,
    pollIntervalMs: null,
    lastBatchCounts: null,
    retention: null,
  };
}

function resolveNotificationCategory(
  eventType: string,
): NotificationCategory | null {
  return EVENT_CATEGORY_MAP[eventType as NotificationEventType] ?? null;
}

/**
 * Read-only operational inspection service for SUPER_ADMIN monitoring (Phase H3).
 * Strict guarantees:
 * - Zero mutations to notifications, outbox, push deliveries, subscriptions, or retention data
 * - Zero raw payload JSON, subscription endpoint URLs, VAPID/session secrets, or customer/admin PII
 * - Coerces zero probe failures into false/0 (preserves null / UNKNOWN tri-state)
 */
@Injectable()
export class AdminNotificationOpsService {
  private readonly logger = new Logger(AdminNotificationOpsService.name);
  private readonly alertEvaluator: NotificationAlertEvaluatorService;
  private readonly opsEvents: NotificationOpsEventsService;

  constructor(
    private readonly prisma: PrismaService,
    @Optional() alertEvaluator?: NotificationAlertEvaluatorService,
    @Optional() opsEvents?: NotificationOpsEventsService,
    @Optional() private readonly outboxWorker?: NotificationOutboxWorker,
    @Optional() private readonly pushDeliveryWorker?: PushDeliveryWorker,
    @Optional()
    private readonly retentionWorker?: NotificationRetentionWorker,
    @Optional() private readonly webPushSender?: WebPushSenderService,
    @Optional()
    private readonly pushDeliveryProcessor?: PushDeliveryProcessorService,
    @Optional()
    private readonly escalationService?: SystemAlertEscalationService,
  ) {
    this.alertEvaluator =
      alertEvaluator ?? new NotificationAlertEvaluatorService();
    this.opsEvents = opsEvents ?? new NotificationOpsEventsService();
  }

  getWorkersStatus(): {
    evaluatedAt: string;
    workers: {
      outbox: WorkerHealthSnapshot;
      push: WorkerHealthSnapshot;
      retention: WorkerHealthSnapshot;
    };
  } {
    const nowIso = new Date().toISOString();
    return {
      evaluatedAt: nowIso,
      workers: {
        outbox:
          this.outboxWorker?.getWorkerStatus() ??
          buildUnknownWorkerSnapshot('outbox', nowIso),
        push:
          this.pushDeliveryWorker?.getWorkerStatus() ??
          buildUnknownWorkerSnapshot('push', nowIso),
        retention:
          this.retentionWorker?.getWorkerStatus() ??
          buildUnknownWorkerSnapshot('retention', nowIso),
      },
    };
  }

  getRecentEvents(query: ListOpsEventsQueryDto) {
    const capacity = this.opsEvents.capacity;
    const requestedLimit = Math.max(
      1,
      Math.min(capacity, Math.floor(query.limit ?? 50)),
    );
    const snapshot = this.opsEvents.getRecentEvents(capacity);

    let filtered = snapshot.events;
    if (query.workerName) {
      filtered = filtered.filter((e) => e.workerName === query.workerName);
    }
    if (query.severity) {
      filtered = filtered.filter((e) => e.severity === query.severity);
    }

    const sliced = filtered.slice(0, requestedLimit);

    return {
      events: sliced,
      limit: requestedLimit,
      filteredCount: filtered.length,
      capacity: snapshot.capacity,
      currentCount: snapshot.currentCount,
      totalRecordedSinceBoot: snapshot.totalRecordedSinceBoot,
      persistence: snapshot.persistence,
    };
  }

  async listOutbox(query: ListOpsOutboxQueryDto) {
    const now = new Date();
    const limit = query.limit ?? 20;
    const sortOrder = query.sortOrder ?? 'desc';
    const { fromDate, toDate } = this.parseDateBounds(query.from, query.to);

    const andFilters: Prisma.NotificationOutboxWhereInput[] = [];
    if (query.status) {
      andFilters.push({ status: query.status });
    }
    if (query.eventType) {
      andFilters.push({ eventType: query.eventType });
    }
    if (query.expiredLeaseOnly) {
      andFilters.push({
        status: OutboxStatus.CLAIMED,
        claimExpiresAt: { lt: now },
      });
    }
    if (query.retryingOnly) {
      andFilters.push({
        status: OutboxStatus.PENDING,
        retryCount: { gt: 0 },
      });
    }
    if (fromDate || toDate) {
      andFilters.push({
        createdAt: {
          ...(fromDate ? { gte: fromDate } : {}),
          ...(toDate ? { lte: toDate } : {}),
        },
      });
    }
    if (query.cursor) {
      const { cursorDate, cursorId } = decodeOpsCursor(query.cursor);
      const op = sortOrder === 'asc' ? 'gt' : 'lt';
      andFilters.push({
        OR: [
          { createdAt: { [op]: cursorDate } },
          { createdAt: cursorDate, id: { [op]: cursorId } },
        ],
      });
    }

    const where: Prisma.NotificationOutboxWhereInput =
      andFilters.length > 0 ? { AND: andFilters } : {};

    try {
      const [
        rows,
        statusCounts,
        retryingPending,
        expiredClaimedLeases,
        oldestPending,
      ] = await Promise.all([
        this.prisma.notificationOutbox.findMany({
          where,
          take: limit + 1,
          orderBy: [{ createdAt: sortOrder }, { id: sortOrder }],
          // Strictly omit raw `payload` JSON and `deduplicationKey`
          select: {
            id: true,
            eventType: true,
            status: true,
            retryCount: true,
            maxRetries: true,
            lastError: true,
            scheduledAt: true,
            claimedAt: true,
            claimExpiresAt: true,
            processedAt: true,
            failedAt: true,
            createdAt: true,
            updatedAt: true,
          },
        }),
        this.prisma.notificationOutbox.groupBy({
          by: ['status'],
          _count: { id: true },
        }),
        this.prisma.notificationOutbox.count({
          where: {
            status: OutboxStatus.PENDING,
            retryCount: { gt: 0 },
          },
        }),
        this.prisma.notificationOutbox.count({
          where: {
            status: OutboxStatus.CLAIMED,
            claimExpiresAt: { lt: now },
          },
        }),
        this.prisma.notificationOutbox.findFirst({
          where: { status: OutboxStatus.PENDING },
          orderBy: { createdAt: 'asc' },
          select: { createdAt: true },
        }),
      ]);

      const hasMore = rows.length > limit;
      const sliced = hasMore ? rows.slice(0, limit) : rows;
      const last = sliced.length > 0 ? sliced[sliced.length - 1] : null;
      const nextCursor =
        hasMore && last ? encodeOpsCursor(last.createdAt, last.id) : null;

      const items: OpsOutboxItemDto[] = sliced.map((row) => {
        const errInfo = sanitizeOutboxOperationalError(row.lastError);
        const leaseExpired =
          row.status === OutboxStatus.CLAIMED &&
          row.claimExpiresAt !== null &&
          row.claimExpiresAt.getTime() < now.getTime();

        return {
          id: row.id,
          eventType: row.eventType,
          category: resolveNotificationCategory(row.eventType),
          status: row.status,
          retryCount: row.retryCount,
          maxRetries: row.maxRetries,
          leaseExpired,
          errorCategory: errInfo.errorCategory,
          sanitizedError: errInfo.sanitizedError,
          scheduledAt: row.scheduledAt.toISOString(),
          claimedAt: row.claimedAt?.toISOString() ?? null,
          claimExpiresAt: row.claimExpiresAt?.toISOString() ?? null,
          processedAt: row.processedAt?.toISOString() ?? null,
          failedAt: row.failedAt?.toISOString() ?? null,
          createdAt: row.createdAt.toISOString(),
          updatedAt: row.updatedAt.toISOString(),
        };
      });

      const countsMap: Record<OutboxStatus, number> = {
        [OutboxStatus.PENDING]: 0,
        [OutboxStatus.CLAIMED]: 0,
        [OutboxStatus.PROCESSED]: 0,
        [OutboxStatus.FAILED]: 0,
      };
      for (const group of statusCounts) {
        countsMap[group.status] = group._count.id;
      }

      const oldestPendingAgeSeconds = oldestPending
        ? Math.max(
            0,
            Math.floor(
              (now.getTime() - oldestPending.createdAt.getTime()) / 1000,
            ),
          )
        : null;

      return {
        items,
        pagination: {
          limit,
          sortOrder,
          nextCursor,
          hasMore,
        },
        summary: {
          counts: {
            ...countsMap,
            retryingPending,
            expiredClaimedLeases,
          },
          oldestPendingAt: oldestPending?.createdAt.toISOString() ?? null,
          oldestPendingAgeSeconds,
        },
        evaluatedAt: now.toISOString(),
      };
    } catch (error: unknown) {
      if (error instanceof BadRequestException) {
        throw error;
      }
      const classified = classifyOperationalError(error, 'DATABASE_ERROR');
      this.logger.error(
        JSON.stringify({
          event: 'ops.outbox.query_failed',
          errorCategory: classified.category,
          errorCode: classified.code,
        }),
      );
      throw new ServiceUnavailableException(
        'Notification outbox telemetry is temporarily unavailable.',
      );
    }
  }

  async listDeliveries(query: ListOpsDeliveriesQueryDto) {
    const now = new Date();
    const oneHourAgo = new Date(now.getTime() - 60 * 60 * 1000);
    const limit = query.limit ?? 20;
    const sortOrder = query.sortOrder ?? 'desc';
    const { fromDate, toDate } = this.parseDateBounds(query.from, query.to);

    const andFilters: Prisma.PushDeliveryWhereInput[] = [];
    if (query.status) {
      andFilters.push({ status: query.status });
    }
    if (query.eventType) {
      andFilters.push({
        notification: {
          eventType: query.eventType,
        },
      });
    }
    if (query.ambiguousOnly || query.failedType === 'AMBIGUOUS') {
      andFilters.push({
        status: PushDeliveryStatus.FAILED,
        lastError: { startsWith: '[AMBIGUOUS_DELIVERY]' },
      });
    } else if (query.failedType === 'STANDARD') {
      andFilters.push({
        status: PushDeliveryStatus.FAILED,
        OR: [
          { lastError: null },
          { NOT: { lastError: { startsWith: '[AMBIGUOUS_DELIVERY]' } } },
        ],
      });
    }
    if (query.unacknowledgedAmbiguousOnly) {
      andFilters.push({
        status: PushDeliveryStatus.FAILED,
        lastError: { startsWith: '[AMBIGUOUS_DELIVERY]' },
        NOT: {
          lastError: { startsWith: '[AMBIGUOUS_DELIVERY][ACKNOWLEDGED]' },
        },
      });
    }
    if (fromDate || toDate) {
      andFilters.push({
        createdAt: {
          ...(fromDate ? { gte: fromDate } : {}),
          ...(toDate ? { lte: toDate } : {}),
        },
      });
    }
    if (query.cursor) {
      const { cursorDate, cursorId } = decodeOpsCursor(query.cursor);
      const op = sortOrder === 'asc' ? 'gt' : 'lt';
      andFilters.push({
        OR: [
          { createdAt: { [op]: cursorDate } },
          { createdAt: cursorDate, id: { [op]: cursorId } },
        ],
      });
    }

    const where: Prisma.PushDeliveryWhereInput =
      andFilters.length > 0 ? { AND: andFilters } : {};

    try {
      const [
        rows,
        statusCounts,
        ambiguousFailed,
        ambiguousUnacknowledged,
        failedLast1h,
        expiredClaimedLeases,
      ] = await Promise.all([
        this.prisma.pushDelivery.findMany({
          where,
          take: limit + 1,
          orderBy: [{ createdAt: sortOrder }, { id: sortOrder }],
          // Strictly omit subscription p256dh/auth, admin email, and notification body/metadata
          select: {
            id: true,
            notificationId: true,
            status: true,
            attemptCount: true,
            maxAttempts: true,
            responseStatusCode: true,
            lastError: true,
            lastAttemptAt: true,
            nextAttemptAt: true,
            acceptedAt: true,
            finalizedAt: true,
            claimedAt: true,
            claimExpiresAt: true,
            createdAt: true,
            updatedAt: true,
            notification: {
              select: {
                eventType: true,
                category: true,
              },
            },
            pushSubscription: {
              select: {
                status: true,
                deviceLabel: true,
                endpoint: true,
                adminUser: {
                  select: {
                    role: true,
                  },
                },
              },
            },
          },
        }),
        this.prisma.pushDelivery.groupBy({
          by: ['status'],
          _count: { id: true },
        }),
        this.prisma.pushDelivery.count({
          where: {
            status: PushDeliveryStatus.FAILED,
            lastError: { startsWith: '[AMBIGUOUS_DELIVERY]' },
          },
        }),
        this.prisma.pushDelivery.count({
          where: {
            status: PushDeliveryStatus.FAILED,
            lastError: { startsWith: '[AMBIGUOUS_DELIVERY]' },
            NOT: {
              lastError: { startsWith: '[AMBIGUOUS_DELIVERY][ACKNOWLEDGED]' },
            },
          },
        }),
        this.prisma.pushDelivery.count({
          where: {
            status: PushDeliveryStatus.FAILED,
            finalizedAt: { gte: oneHourAgo },
          },
        }),
        this.prisma.pushDelivery.count({
          where: {
            status: PushDeliveryStatus.CLAIMED,
            claimExpiresAt: { lt: now },
          },
        }),
      ]);

      const hasMore = rows.length > limit;
      const sliced = hasMore ? rows.slice(0, limit) : rows;
      const last = sliced.length > 0 ? sliced[sliced.length - 1] : null;
      const nextCursor =
        hasMore && last ? encodeOpsCursor(last.createdAt, last.id) : null;

      const items: OpsDeliveryItemDto[] = sliced.map((row) => {
        const errInfo = sanitizeDeliveryOperationalError(
          row.status,
          row.responseStatusCode,
          row.lastError,
        );
        const masked = maskPushEndpoint(row.pushSubscription?.endpoint);
        const leaseExpired =
          row.status === PushDeliveryStatus.CLAIMED &&
          row.claimExpiresAt !== null &&
          row.claimExpiresAt.getTime() < now.getTime();
        const rawLabel = row.pushSubscription?.deviceLabel?.trim() || null;
        const safeDeviceLabel = rawLabel ? rawLabel.slice(0, 60) : null;

        return {
          id: row.id,
          notificationId: row.notificationId,
          eventType: row.notification?.eventType ?? null,
          category: row.notification?.category ?? null,
          status: row.status,
          isAmbiguous: errInfo.isAmbiguous,
          isAcknowledged: errInfo.isAcknowledged,
          failureClassification: errInfo.failureClassification,
          leaseExpired,
          attemptCount: row.attemptCount,
          maxAttempts: row.maxAttempts,
          responseStatusCode: row.responseStatusCode,
          errorCategory: errInfo.errorCategory,
          sanitizedError: errInfo.sanitizedError,
          subscriptionStatus: row.pushSubscription?.status ?? null,
          deviceLabel: safeDeviceLabel,
          endpointHost: masked.endpointHost,
          endpointSuffix: masked.endpointSuffix,
          recipientRole: row.pushSubscription?.adminUser?.role ?? null,
          createdAt: row.createdAt.toISOString(),
          lastAttemptAt: row.lastAttemptAt?.toISOString() ?? null,
          nextAttemptAt: row.nextAttemptAt?.toISOString() ?? null,
          claimExpiresAt: row.claimExpiresAt?.toISOString() ?? null,
          finalizedAt: row.finalizedAt?.toISOString() ?? null,
        };
      });

      const countsMap: Record<PushDeliveryStatus, number> = {
        [PushDeliveryStatus.PENDING]: 0,
        [PushDeliveryStatus.CLAIMED]: 0,
        [PushDeliveryStatus.RETRY]: 0,
        [PushDeliveryStatus.ACCEPTED]: 0,
        [PushDeliveryStatus.FAILED]: 0,
        [PushDeliveryStatus.EXPIRED]: 0,
        [PushDeliveryStatus.CANCELLED]: 0,
      };
      for (const group of statusCounts) {
        countsMap[group.status] = group._count.id;
      }

      const standardFailed = Math.max(0, countsMap.FAILED - ambiguousFailed);

      return {
        items,
        pagination: {
          limit,
          sortOrder,
          nextCursor,
          hasMore,
        },
        summary: {
          counts: {
            ...countsMap,
            standardFailed,
            ambiguousFailed,
            ambiguousUnacknowledged,
            failedLast1h,
            expiredClaimedLeases,
          },
        },
        evaluatedAt: now.toISOString(),
      };
    } catch (error: unknown) {
      if (error instanceof BadRequestException) {
        throw error;
      }
      const classified = classifyOperationalError(error, 'DATABASE_ERROR');
      this.logger.error(
        JSON.stringify({
          event: 'ops.deliveries.query_failed',
          errorCategory: classified.category,
          errorCode: classified.code,
        }),
      );
      throw new ServiceUnavailableException(
        'Push delivery telemetry is temporarily unavailable.',
      );
    }
  }

  /**
   * Executes strictly read-only, O(1) index-backed LIMIT 1 existence probes
   * for the 4 retention entity groups without acquiring locks or deleting rows.
   * Preserves tri-state `boolean | null` semantics (null = probe error, never false/0).
   */
  async probeRetentionBacklogReadOnly(
    nowMs: number = Date.now(),
  ): Promise<RetentionBacklogProbes> {
    const cutoffs = resolveRetentionCutoffs(undefined, nowMs);

    const outboxProbe = (async (): Promise<boolean | null> => {
      try {
        const [processedHit, failedHit] = await Promise.all([
          this.prisma.notificationOutbox.findFirst({
            where: {
              status: OutboxStatus.PROCESSED,
              processedAt: { lt: cutoffs.outboxProcessedCutoff },
            },
            select: { id: true },
          }),
          this.prisma.notificationOutbox.findFirst({
            where: {
              status: OutboxStatus.FAILED,
              failedAt: { lt: cutoffs.outboxFailedCutoff },
            },
            select: { id: true },
          }),
        ]);
        return Boolean(processedHit || failedHit);
      } catch (err: unknown) {
        const classified = classifyOperationalError(err, 'DATABASE_ERROR');
        this.logger.warn(
          JSON.stringify({
            event: 'ops.retention.probe_failed',
            probe: 'outbox',
            errorCategory: classified.category,
          }),
        );
        return null;
      }
    })();

    const deliveriesProbe = (async (): Promise<boolean | null> => {
      try {
        const terminalStatuses: PushDeliveryStatus[] = [
          PushDeliveryStatus.ACCEPTED,
          PushDeliveryStatus.FAILED,
          PushDeliveryStatus.EXPIRED,
          PushDeliveryStatus.CANCELLED,
        ];
        const hits = await Promise.all(
          terminalStatuses.map((status) =>
            this.prisma.pushDelivery.findFirst({
              where: {
                status,
                finalizedAt: { lt: cutoffs.deliveryCutoff },
              },
              select: { id: true },
            }),
          ),
        );
        return hits.some(Boolean);
      } catch (err: unknown) {
        const classified = classifyOperationalError(err, 'DATABASE_ERROR');
        this.logger.warn(
          JSON.stringify({
            event: 'ops.retention.probe_failed',
            probe: 'deliveries',
            errorCategory: classified.category,
          }),
        );
        return null;
      }
    })();

    const notificationsProbe = (async (): Promise<boolean | null> => {
      try {
        const hit = await this.prisma.notification.findFirst({
          where: { createdAt: { lt: cutoffs.notifCutoff } },
          select: { id: true },
        });
        return Boolean(hit);
      } catch (err: unknown) {
        const classified = classifyOperationalError(err, 'DATABASE_ERROR');
        this.logger.warn(
          JSON.stringify({
            event: 'ops.retention.probe_failed',
            probe: 'notifications',
            errorCategory: classified.category,
          }),
        );
        return null;
      }
    })();

    const subscriptionsProbe = (async (): Promise<boolean | null> => {
      try {
        const [revokedHit, expiredHit] = await Promise.all([
          this.prisma.pushSubscription.findFirst({
            where: {
              status: SubscriptionStatus.REVOKED,
              revokedAt: { lt: cutoffs.subCutoff },
              deliveries: { none: {} },
            },
            select: { id: true },
          }),
          this.prisma.pushSubscription.findFirst({
            where: {
              status: SubscriptionStatus.EXPIRED,
              expiredAt: { lt: cutoffs.subCutoff },
              deliveries: { none: {} },
            },
            select: { id: true },
          }),
        ]);
        return Boolean(revokedHit || expiredHit);
      } catch (err: unknown) {
        const classified = classifyOperationalError(err, 'DATABASE_ERROR');
        this.logger.warn(
          JSON.stringify({
            event: 'ops.retention.probe_failed',
            probe: 'subscriptions',
            errorCategory: classified.category,
          }),
        );
        return null;
      }
    })();

    const [outbox, deliveries, notifications, subscriptions] =
      await Promise.all([
        outboxProbe,
        deliveriesProbe,
        notificationsProbe,
        subscriptionsProbe,
      ]);

    const probeValues = [outbox, deliveries, notifications, subscriptions];
    const nullCount = probeValues.filter((v) => v === null).length;

    let anyEligibleBacklog: boolean | null;
    if (probeValues.some((v) => v === true)) {
      anyEligibleBacklog = true;
    } else if (nullCount > 0) {
      anyEligibleBacklog = null;
    } else {
      anyEligibleBacklog = false;
    }

    const probeStatus: TelemetryAvailabilityStatus =
      nullCount === 0
        ? 'OK'
        : nullCount === probeValues.length
          ? 'UNAVAILABLE'
          : 'PARTIAL_UNAVAILABLE';

    const backlogStatus: RetentionBacklogProbes['backlogStatus'] =
      anyEligibleBacklog === true
        ? 'BACKLOG_PRESENT'
        : anyEligibleBacklog === false
          ? 'NO_ELIGIBLE_BACKLOG'
          : 'UNKNOWN';

    return {
      outbox,
      deliveries,
      notifications,
      subscriptions,
      anyEligibleBacklog,
      probeStatus,
      backlogStatus,
    };
  }

  async getRetentionStatus() {
    const now = new Date();
    const { windowsDays } = resolveRetentionCutoffs(undefined, now.getTime());
    const workerSnapshot =
      this.retentionWorker?.getWorkerStatus() ??
      buildUnknownWorkerSnapshot('retention', now.toISOString());

    const enabled = workerSnapshot.enabled;
    const retention = workerSnapshot.retention;
    const state = !enabled ? 'DISABLED' : workerSnapshot.status;

    const { nextRunUtc } = getNextRetentionRunAt(
      now,
      retention?.lastScheduledBusinessDate ?? null,
      RETENTION_SCHEDULE_TIMEZONE,
    );
    const nextRunAtUtc = retention?.nextRunAtUtc ?? nextRunUtc.toISOString();
    const nextRunAtLocal = format(
      toZonedTime(new Date(nextRunAtUtc), RETENTION_SCHEDULE_TIMEZONE),
      'yyyy-MM-dd HH:mm:ss zzz',
    );

    const remainingBacklog = await this.probeRetentionBacklogReadOnly(
      now.getTime(),
    );

    return {
      enabled,
      state,
      disabledReason: workerSnapshot.disabledReason,
      timezone: RETENTION_SCHEDULE_TIMEZONE,
      scheduleTime: '04:30',
      nextRunAtUtc,
      nextRunAtLocal,
      windowsDays,
      worker: workerSnapshot,
      execution: retention,
      remainingBacklog,
      evaluatedAt: now.toISOString(),
    };
  }

  async getOpsSummary() {
    const now = new Date();
    const oneHourAgo = new Date(now.getTime() - 60 * 60 * 1000);
    const workers = this.getWorkersStatus().workers;

    let telemetryFailures = 0;
    const totalProbes = 10;

    const safeProbe = async <T>(
      label: string,
      fn: () => Promise<T>,
    ): Promise<{ ok: boolean; value: T | null }> => {
      try {
        return { ok: true, value: await fn() };
      } catch (error: unknown) {
        telemetryFailures++;
        const classified = classifyOperationalError(error, 'DATABASE_ERROR');
        this.logger.warn(
          JSON.stringify({
            event: 'ops.summary.probe_failed',
            probe: label,
            errorCategory: classified.category,
            errorCode: classified.code,
          }),
        );
        return { ok: false, value: null };
      }
    };

    const [
      outboxGroupRes,
      retryingOutboxRes,
      expiredOutboxLeasesRes,
      oldestOutboxRes,
      deliveryGroupRes,
      expiredDeliveryLeasesRes,
      ambiguousUnacknowledgedRes,
      failedDeliveries1hRes,
      vapidAuthStateRes,
      subscriptionGroupRes,
    ] = await Promise.all([
      safeProbe('outbox_group', () =>
        this.prisma.notificationOutbox.groupBy({
          by: ['status'],
          _count: { id: true },
        }),
      ),
      safeProbe('outbox_retrying', () =>
        this.prisma.notificationOutbox.count({
          where: { status: OutboxStatus.PENDING, retryCount: { gt: 0 } },
        }),
      ),
      safeProbe('outbox_expired_leases', () =>
        this.prisma.notificationOutbox.count({
          where: {
            status: OutboxStatus.CLAIMED,
            claimExpiresAt: { lt: now },
          },
        }),
      ),
      safeProbe('outbox_oldest_pending', () =>
        this.prisma.notificationOutbox.findFirst({
          where: { status: OutboxStatus.PENDING },
          orderBy: { createdAt: 'asc' },
          select: { createdAt: true },
        }),
      ),
      safeProbe('delivery_group', () =>
        this.prisma.pushDelivery.groupBy({
          by: ['status'],
          _count: { id: true },
        }),
      ),
      safeProbe('delivery_expired_leases', () =>
        this.prisma.pushDelivery.count({
          where: {
            status: PushDeliveryStatus.CLAIMED,
            claimExpiresAt: { lt: now },
          },
        }),
      ),
      safeProbe('delivery_ambiguous_unack', () =>
        this.prisma.pushDelivery.count({
          where: {
            status: PushDeliveryStatus.FAILED,
            lastError: { startsWith: '[AMBIGUOUS_DELIVERY]' },
            NOT: {
              lastError: { startsWith: '[AMBIGUOUS_DELIVERY][ACKNOWLEDGED]' },
            },
          },
        }),
      ),
      safeProbe('delivery_failed_1h', () =>
        this.prisma.pushDelivery.count({
          where: {
            status: PushDeliveryStatus.FAILED,
            finalizedAt: { gte: oneHourAgo },
          },
        }),
      ),
      safeProbe('vapid_auth_1h', async () => {
        const [count1h, latestAuthFail, latestAccepted] = await Promise.all([
          this.prisma.pushDelivery.count({
            where: {
              status: PushDeliveryStatus.FAILED,
              responseStatusCode: { in: [401, 403] },
              finalizedAt: { gte: oneHourAgo },
            },
          }),
          this.prisma.pushDelivery.findFirst({
            where: {
              status: PushDeliveryStatus.FAILED,
              responseStatusCode: { in: [401, 403] },
              finalizedAt: { gte: oneHourAgo },
            },
            orderBy: { finalizedAt: 'desc' },
            select: { finalizedAt: true },
          }),
          this.prisma.pushDelivery.findFirst({
            where: { status: PushDeliveryStatus.ACCEPTED },
            orderBy: { acceptedAt: 'desc' },
            select: { acceptedAt: true },
          }),
        ]);

        const recoveredByNewerAccepted =
          latestAuthFail?.finalizedAt &&
          latestAccepted?.acceptedAt &&
          latestAccepted.acceptedAt.getTime() >
            latestAuthFail.finalizedAt.getTime();

        return {
          count1h,
          activeUnrecoveredCount: recoveredByNewerAccepted ? 0 : count1h,
        };
      }),
      safeProbe('subscription_group', () =>
        this.prisma.pushSubscription.groupBy({
          by: ['status'],
          _count: { id: true },
        }),
      ),
    ]);

    const retentionProbes = workers.retention.enabled
      ? await this.probeRetentionBacklogReadOnly(now.getTime())
      : null;

    const outboxGroup = outboxGroupRes.value;
    const retryingOutbox = retryingOutboxRes.value;
    const expiredOutboxLeases = expiredOutboxLeasesRes.value;
    const deliveryGroup = deliveryGroupRes.value;
    const expiredDeliveryLeases = expiredDeliveryLeasesRes.value;
    const ambiguousUnacknowledged = ambiguousUnacknowledgedRes.value;
    const failedDeliveries1h = failedDeliveries1hRes.value;
    const vapidAuthState = vapidAuthStateRes.value;
    const subscriptionGroup = subscriptionGroupRes.value;

    const outboxCounts: Record<OutboxStatus, number> | null = outboxGroup
      ? {
          [OutboxStatus.PENDING]: 0,
          [OutboxStatus.CLAIMED]: 0,
          [OutboxStatus.PROCESSED]: 0,
          [OutboxStatus.FAILED]: 0,
        }
      : null;
    if (outboxGroup && outboxCounts) {
      for (const row of outboxGroup) {
        outboxCounts[row.status] = row._count.id;
      }
    }

    const deliveryCounts: Record<PushDeliveryStatus, number> | null =
      deliveryGroup
        ? {
            [PushDeliveryStatus.PENDING]: 0,
            [PushDeliveryStatus.CLAIMED]: 0,
            [PushDeliveryStatus.RETRY]: 0,
            [PushDeliveryStatus.ACCEPTED]: 0,
            [PushDeliveryStatus.FAILED]: 0,
            [PushDeliveryStatus.EXPIRED]: 0,
            [PushDeliveryStatus.CANCELLED]: 0,
          }
        : null;
    if (deliveryGroup && deliveryCounts) {
      for (const row of deliveryGroup) {
        deliveryCounts[row.status] = row._count.id;
      }
    }

    const subCounts: Record<SubscriptionStatus, number> | null =
      subscriptionGroup
        ? {
            [SubscriptionStatus.ACTIVE]: 0,
            [SubscriptionStatus.REVOKED]: 0,
            [SubscriptionStatus.EXPIRED]: 0,
          }
        : null;
    if (subscriptionGroup && subCounts) {
      for (const row of subscriptionGroup) {
        subCounts[row.status] = row._count.id;
      }
    }

    const outboxPendingCount = outboxCounts ? outboxCounts.PENDING : null;
    // Distinguish DB query error (ok === false -> null/UNKNOWN) from empty queue (ok === true, value === null -> 0)
    const oldestPendingAgeSeconds = !oldestOutboxRes.ok
      ? null
      : oldestOutboxRes.value === null
        ? outboxPendingCount === 0
          ? 0
          : null
        : Math.max(
            0,
            Math.floor(
              (now.getTime() - oldestOutboxRes.value.createdAt.getTime()) /
                1000,
            ),
          );

    const consecutiveVapidAuthErrors = this.pushDeliveryProcessor
      ? this.pushDeliveryProcessor.getConsecutiveVapidAuthErrors()
      : null;

    const evaluation = this.alertEvaluator.evaluate({
      now,
      outboxPendingCount,
      oldestPendingOutboxAgeSeconds:
        outboxPendingCount === null ? null : oldestPendingAgeSeconds,
      pushRetryCount: deliveryCounts ? deliveryCounts.RETRY : null,
      pushFailed1hCount: failedDeliveries1h,
      vapidAuth401_403Count1h: vapidAuthState
        ? vapidAuthState.activeUnrecoveredCount
        : null,
      consecutiveVapidAuthErrors,
      outboxWorker: workers.outbox,
      pushWorker: workers.push,
      retentionWorker: workers.retention,
      retentionRemainingBacklogAny: retentionProbes
        ? retentionProbes.anyEligibleBacklog
        : null,
    });

    const telemetryStatus: TelemetryAvailabilityStatus =
      telemetryFailures === 0
        ? 'OK'
        : telemetryFailures >= totalProbes
          ? 'UNAVAILABLE'
          : 'PARTIAL_UNAVAILABLE';

    return {
      overallStatus: evaluation.overallStatus,
      telemetryStatus,
      evaluatedAt: evaluation.evaluatedAt,
      alerts: evaluation.alerts,
      alertCounts: evaluation.counts,
      queues: {
        outbox: {
          counts: outboxCounts,
          retryingPending: retryingOutbox,
          expiredClaimedLeases: expiredOutboxLeases,
          oldestPendingAgeSeconds:
            outboxPendingCount === 0 ? null : oldestPendingAgeSeconds,
        },
        deliveries: {
          counts: deliveryCounts,
          failedLast1h: failedDeliveries1h,
          expiredClaimedLeases: expiredDeliveryLeases,
          ambiguousUnacknowledged,
        },
      },
      subscriptions: subCounts,
      vapid: {
        configured: this.webPushSender
          ? this.webPushSender.isConfigured()
          : false,
        hasPublicKey: Boolean(this.webPushSender?.getPublicKey()),
        consecutiveAuthErrors: consecutiveVapidAuthErrors,
        authErrors1h: vapidAuthState ? vapidAuthState.count1h : null,
        recentAuthFailureActive:
          evaluation.alerts.find((a) => a.code === 'VAPID_AUTH_ERROR')
            ?.status === 'CRITICAL',
      },
      smtp: {
        configured: this.escalationService
          ? this.escalationService.isSmtpConfigured()
          : Boolean(process.env.SMTP_HOST?.trim()),
      },
      workers,
    };
  }

  async acknowledgeAmbiguousDelivery(
    deliveryId: string,
    actorAdminId: string,
    rawReason: string,
  ) {
    const trimmedReason = rawReason.trim();
    if (trimmedReason.length < 5 || trimmedReason.length > 300) {
      throw new BadRequestException(
        'Acknowledgement reason must be 5-300 characters.',
      );
    }

    const correlationId = randomUUID();
    const acknowledgedAt = new Date().toISOString();

    const updatedRecord = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.pushDelivery.findUnique({
        where: { id: deliveryId },
        select: {
          id: true,
          notificationId: true,
          status: true,
          lastError: true,
          attemptCount: true,
          responseStatusCode: true,
          finalizedAt: true,
        },
      });

      if (!existing) {
        throw new NotFoundException('Push delivery record not found.');
      }

      if (existing.status !== PushDeliveryStatus.FAILED) {
        throw new ConflictException(
          'Only FAILED ambiguous push deliveries can be acknowledged.',
        );
      }

      if (!existing.lastError?.startsWith('[AMBIGUOUS_DELIVERY]')) {
        throw new ConflictException(
          'Push delivery is not marked as AMBIGUOUS_DELIVERY.',
        );
      }

      if (existing.lastError.startsWith('[AMBIGUOUS_DELIVERY][ACKNOWLEDGED]')) {
        throw new ConflictException(
          'Ambiguous push delivery has already been acknowledged.',
        );
      }

      const nextLastError = existing.lastError.replace(
        /^\[AMBIGUOUS_DELIVERY\]\s*/,
        '[AMBIGUOUS_DELIVERY][ACKNOWLEDGED] ',
      );

      // Atomic conditional update fenced inside DB transaction so concurrent requests
      // cannot double-acknowledge (losing transaction re-evaluates count === 0 -> 409).
      const updateRes = await tx.pushDelivery.updateMany({
        where: {
          id: deliveryId,
          status: PushDeliveryStatus.FAILED,
          lastError: { startsWith: '[AMBIGUOUS_DELIVERY]' },
          NOT: {
            lastError: { startsWith: '[AMBIGUOUS_DELIVERY][ACKNOWLEDGED]' },
          },
        },
        data: {
          lastError: nextLastError,
        },
      });

      if (updateRes.count !== 1) {
        throw new ConflictException(
          'Ambiguous push delivery state changed concurrently or was already acknowledged.',
        );
      }

      return {
        ...existing,
        nextLastError,
      };
    });

    // Record structured operational event strictly AFTER transaction commits
    const safeReason = redactSensitiveString(trimmedReason, 160);
    this.opsEvents.recordEvent({
      event: 'ops.manual.ambiguous_acknowledged',
      severity: 'INFO',
      workerName: 'push',
      correlationId,
      targetId: updatedRecord.id,
      logger: this.logger,
      details: {
        action: 'AMBIGUOUS_ACKNOWLEDGED',
        actorAdminId,
        deliveryId: updatedRecord.id,
        notificationId: updatedRecord.notificationId,
        responseStatusCode: updatedRecord.responseStatusCode,
        reason: safeReason,
        outcome: 'ACKNOWLEDGED_NO_RESEND',
      },
    });

    const errInfo = sanitizeDeliveryOperationalError(
      PushDeliveryStatus.FAILED,
      updatedRecord.responseStatusCode,
      updatedRecord.nextLastError,
    );

    return {
      id: updatedRecord.id,
      notificationId: updatedRecord.notificationId,
      status: PushDeliveryStatus.FAILED,
      isAmbiguous: errInfo.isAmbiguous,
      isAcknowledged: errInfo.isAcknowledged,
      failureClassification: errInfo.failureClassification,
      errorCategory: errInfo.errorCategory,
      sanitizedError: errInfo.sanitizedError,
      attemptCount: updatedRecord.attemptCount,
      responseStatusCode: updatedRecord.responseStatusCode,
      finalizedAt: updatedRecord.finalizedAt?.toISOString() ?? null,
      acknowledgedAt,
      correlationId,
      outcome: 'ACKNOWLEDGED_NO_RESEND' as const,
    };
  }

  private parseDateBounds(
    rawFrom?: string,
    rawTo?: string,
  ): { fromDate?: Date; toDate?: Date } {
    const fromDate = rawFrom ? new Date(rawFrom) : undefined;
    const toDate = rawTo ? new Date(rawTo) : undefined;
    if (fromDate && toDate && fromDate.getTime() > toDate.getTime()) {
      throw new BadRequestException(
        'Invalid date range: "from" must be earlier than or equal to "to".',
      );
    }
    return { fromDate, toDate };
  }
}
