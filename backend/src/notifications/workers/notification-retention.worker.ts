import {
  Injectable,
  OnModuleInit,
  OnModuleDestroy,
  Logger,
  Optional,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import { addDays, format } from 'date-fns';
import { fromZonedTime, toZonedTime } from 'date-fns-tz';
import { getBusinessDateString } from '../../utils/date.util';
import {
  NotificationRetentionService,
  RetentionDeletedCounts,
} from '../services/notification-retention.service';
import { NotificationOpsEventsService } from '../services/notification-ops-events.service';
import {
  RetentionExecutionSummary,
  WorkerDisabledReason,
  WorkerHealthSnapshot,
  WorkerHealthStatus,
} from '../contracts/worker-health.contract';
import {
  OperationalErrorCategory,
  classifyOperationalError,
} from '../utils/operational-error-sanitizer';

export const RETENTION_SCHEDULE_TIMEZONE = 'America/New_York';
export const RETENTION_SCHEDULE_TIME = '04:30:00.000';

/**
 * Computes the next UTC instant corresponding to 04:30 America/New_York,
 * advancing to the following local calendar day if today's 04:30 has already passed
 * or already executed for that local business date (safe across DST transitions).
 */
export function getNextRetentionRunAt(
  now: Date = new Date(),
  lastExecutedBusinessDate: string | null = null,
  timezone: string = RETENTION_SCHEDULE_TIMEZONE,
): { nextRunUtc: Date; businessDate: string } {
  const todayStr = getBusinessDateString(now, timezone);
  const todayTargetUtc = fromZonedTime(
    `${todayStr}T${RETENTION_SCHEDULE_TIME}`,
    timezone,
  );

  if (
    lastExecutedBusinessDate !== todayStr &&
    todayTargetUtc.getTime() > now.getTime()
  ) {
    return { nextRunUtc: todayTargetUtc, businessDate: todayStr };
  }

  // Anchor at noon in the target timezone before addDays(1) to avoid midnight DST edge shifts
  const todayNoonUtc = fromZonedTime(`${todayStr}T12:00:00.000`, timezone);
  const tomorrowStr = format(
    addDays(toZonedTime(todayNoonUtc, timezone), 1),
    'yyyy-MM-dd',
  );
  const tomorrowTargetUtc = fromZonedTime(
    `${tomorrowStr}T${RETENTION_SCHEDULE_TIME}`,
    timezone,
  );

  return { nextRunUtc: tomorrowTargetUtc, businessDate: tomorrowStr };
}

@Injectable()
export class NotificationRetentionWorker
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(NotificationRetentionWorker.name);
  private readonly opsEvents: NotificationOpsEventsService;

  private scheduleTimer: NodeJS.Timeout | null = null;
  private hasInitialized = false;
  private isRunning = false;
  private isStopped = false;

  private startedAt: Date | null = null;
  private stoppedAt: Date | null = null;
  private lastScheduledRunAt: Date | null = null;
  private lastExecutedBusinessDate: string | null = null;
  private lastRunAt: Date | null = null;
  private lastCompletedAt: Date | null = null;
  private lastSuccessAt: Date | null = null;
  private lastErrorAt: Date | null = null;
  private lastErrorCategory: OperationalErrorCategory | null = null;
  private lastErrorCode: string | null = null;
  private consecutiveFailures = 0;
  private lastDurationMs: number | null = null;
  private nextRunAt: Date | null = null;
  private lastExecutionStatus: RetentionExecutionSummary['lastExecutionStatus'] =
    'NEVER_RUN';
  private lastDeletedCounts: RetentionDeletedCounts | null = null;
  private lastBatchCount: number | null = null;
  private batchLimitReached: boolean | null = null;
  private consecutiveBatchLimitHits = 0;
  private remainingBacklog: boolean | null = null;
  private healthDegraded = false;

  constructor(
    private readonly retentionService: NotificationRetentionService,
    @Optional() opsEvents?: NotificationOpsEventsService,
  ) {
    this.opsEvents = opsEvents ?? new NotificationOpsEventsService();
  }

  private isConfigEnabled(): {
    enabled: boolean;
    disabledReason: WorkerDisabledReason;
  } {
    const enabled = process.env.NOTIFICATION_RETENTION_ENABLED === 'true';
    return {
      enabled,
      disabledReason: enabled ? null : 'ENV_FLAG',
    };
  }

  private computeStatus(enabled: boolean): WorkerHealthStatus {
    if (!enabled) {
      return 'DISABLED';
    }
    if (this.isStopped || this.stoppedAt !== null) {
      return 'STOPPED';
    }
    if (this.hasInitialized && !this.isRunning && this.scheduleTimer === null) {
      return 'STOPPED';
    }
    if (!this.hasInitialized && this.lastRunAt === null) {
      return 'UNKNOWN';
    }
    if (this.consecutiveFailures > 0 || this.lastExecutionStatus === 'FAILED') {
      return 'DEGRADED';
    }
    if (
      this.batchLimitReached === true ||
      this.lastExecutionStatus === 'SKIPPED_LOCKED' ||
      this.lastExecutionStatus === 'LOCKED_MID_RUN'
    ) {
      return 'WARNING';
    }
    return 'HEALTHY';
  }

  getWorkerStatus(): WorkerHealthSnapshot {
    const { enabled, disabledReason } = this.isConfigEnabled();
    const status = this.computeStatus(enabled);
    const running =
      enabled &&
      !this.isStopped &&
      status !== 'STOPPED' &&
      (this.isRunning || this.scheduleTimer !== null);

    return {
      workerName: 'retention',
      enabled,
      running,
      status,
      disabledReason,
      lastPollAt: this.lastRunAt?.toISOString() ?? null,
      lastRunAt: this.lastRunAt?.toISOString() ?? null,
      lastSuccessAt: this.lastSuccessAt?.toISOString() ?? null,
      lastErrorAt: this.lastErrorAt?.toISOString() ?? null,
      lastErrorCategory: this.lastErrorCategory,
      lastErrorCode: this.lastErrorCode,
      consecutiveFailures: this.consecutiveFailures,
      lastDurationMs: this.lastDurationMs,
      currentBacklog: null,
      startedAt: this.startedAt?.toISOString() ?? null,
      stoppedAt: this.stoppedAt?.toISOString() ?? null,
      updatedAt: new Date().toISOString(),
      isRunning: this.isRunning,
      isShuttingDown: this.isStopped,
      pollIntervalMs: null,
      lastBatchCounts: null,
      retention: {
        lastScheduledRunAt: this.lastScheduledRunAt?.toISOString() ?? null,
        lastScheduledBusinessDate: this.lastExecutedBusinessDate,
        lastStartedAt: this.lastRunAt?.toISOString() ?? null,
        lastCompletedAt: this.lastCompletedAt?.toISOString() ?? null,
        lastExecutionStatus: this.lastExecutionStatus,
        lastDeletedCounts: this.lastDeletedCounts
          ? { ...this.lastDeletedCounts }
          : null,
        lastBatchCount: this.lastBatchCount,
        batchLimitReached: this.batchLimitReached,
        consecutiveBatchLimitHits: this.consecutiveBatchLimitHits,
        remainingBacklog: this.remainingBacklog,
        timezone: RETENTION_SCHEDULE_TIMEZONE,
        scheduleTime: '04:30',
        nextRunAtUtc: this.nextRunAt?.toISOString() ?? null,
      },
    };
  }

  onModuleInit(): void {
    this.hasInitialized = true;
    this.isStopped = false;
    this.stoppedAt = null;
    const { enabled, disabledReason } = this.isConfigEnabled();

    if (!enabled) {
      this.opsEvents.recordEvent({
        event: 'worker.disabled',
        severity: 'INFO',
        workerName: 'retention',
        logger: this.logger,
        message:
          'NotificationRetentionWorker is DISABLED (NOTIFICATION_RETENTION_ENABLED is not "true" - NOT PRODUCTION APPROVED).',
        details: {
          disabledReason,
          timezone: RETENTION_SCHEDULE_TIMEZONE,
          scheduleTime: '04:30',
        },
      });
      return;
    }

    this.startedAt = new Date();
    this.scheduleNextRun();
    this.opsEvents.recordEvent({
      event: 'worker.started',
      severity: 'INFO',
      workerName: 'retention',
      logger: this.logger,
      details: {
        timezone: RETENTION_SCHEDULE_TIMEZONE,
        scheduleTime: '04:30',
        nextRunAtUtc: this.nextRunAt?.toISOString() ?? null,
      },
    });
  }

  private scheduleNextRun(now: Date = new Date()): void {
    if (this.isStopped) {
      return;
    }

    if (this.scheduleTimer) {
      clearTimeout(this.scheduleTimer);
      this.scheduleTimer = null;
    }

    const { nextRunUtc, businessDate } = getNextRetentionRunAt(
      now,
      this.lastExecutedBusinessDate,
      RETENTION_SCHEDULE_TIMEZONE,
    );
    this.nextRunAt = nextRunUtc;
    const delayMs = Math.max(0, nextRunUtc.getTime() - now.getTime());

    this.logger.log(
      JSON.stringify({
        event: 'retention.worker.scheduled',
        timezone: RETENTION_SCHEDULE_TIMEZONE,
        scheduleTime: '04:30',
        scheduledBusinessDate: businessDate,
        nextRunAtUtc: nextRunUtc.toISOString(),
        delayMs,
      }),
    );

    this.scheduleTimer = setTimeout(() => {
      this.scheduleTimer = null;
      void (async () => {
        await this.executeRetentionCycle(businessDate, nextRunUtc);
        if (!this.isStopped) {
          this.scheduleNextRun(new Date());
        }
      })();
    }, delayMs);
  }

  async executeRetentionCycle(
    scheduledBusinessDate?: string,
    scheduledRunUtc?: Date,
  ): Promise<void> {
    if (this.isRunning) {
      this.logger.warn(
        JSON.stringify({
          event: 'retention.worker.overlap_skipped',
          scheduledBusinessDate: scheduledBusinessDate ?? null,
        }),
      );
      return;
    }

    const correlationId = randomUUID();
    const businessDate =
      scheduledBusinessDate ??
      getBusinessDateString(new Date(), RETENTION_SCHEDULE_TIMEZONE);
    const cycleStartMs = Date.now();
    const startedAt = new Date();

    // Record local calendar date before running so sub-millisecond timer jitter cannot schedule a duplicate same-day run
    this.lastExecutedBusinessDate = businessDate;
    this.lastScheduledRunAt =
      scheduledRunUtc ?? this.nextRunAt ?? this.lastScheduledRunAt ?? startedAt;
    this.isRunning = true;
    this.lastRunAt = startedAt;

    this.opsEvents.recordEvent({
      event: 'retention.run.started',
      severity: 'INFO',
      workerName: 'retention',
      correlationId,
      logger: this.logger,
      details: {
        businessDate,
        scheduledRunAt: this.lastScheduledRunAt.toISOString(),
      },
    });

    try {
      const result = await this.retentionService.cleanExpiredRecords();
      const completedAt = new Date();
      this.lastCompletedAt = completedAt;
      this.lastDurationMs =
        typeof result?.durationMs === 'number'
          ? result.durationMs
          : Date.now() - cycleStartMs;
      this.lastDeletedCounts = result?.deletedCounts
        ? { ...result.deletedCounts }
        : { outbox: 0, deliveries: 0, notifications: 0, subscriptions: 0 };

      const hitBatchLimit =
        Boolean(result?.batchLimitReached) ||
        result?.reason === 'BATCH_LIMIT_REACHED';
      this.batchLimitReached = hitBatchLimit;
      this.lastBatchCount =
        typeof result?.batchesExecuted === 'number'
          ? result.batchesExecuted
          : null;
      this.remainingBacklog = hitBatchLimit ? true : null;

      if (!result?.executed || result?.reason === 'LOCKED') {
        this.lastExecutionStatus = 'SKIPPED_LOCKED';
        this.opsEvents.recordEvent({
          event: 'retention.run.completed',
          severity: 'WARN',
          workerName: 'retention',
          correlationId,
          durationMs: this.lastDurationMs,
          logger: this.logger,
          details: {
            businessDate,
            executionStatus: this.lastExecutionStatus,
            executed: false,
            reason: result?.reason ?? 'LOCKED',
          },
        });
      } else if (result?.reason === 'LOCKED_MID_RUN') {
        this.lastExecutionStatus = 'LOCKED_MID_RUN';
        this.opsEvents.recordEvent({
          event: 'retention.run.completed',
          severity: 'WARN',
          workerName: 'retention',
          correlationId,
          durationMs: this.lastDurationMs,
          logger: this.logger,
          details: {
            businessDate,
            executionStatus: this.lastExecutionStatus,
            batchesExecuted: this.lastBatchCount,
            outboxDeleted: this.lastDeletedCounts.outbox,
            deliveriesDeleted: this.lastDeletedCounts.deliveries,
            notificationsDeleted: this.lastDeletedCounts.notifications,
            subscriptionsDeleted: this.lastDeletedCounts.subscriptions,
          },
        });
      } else if (hitBatchLimit) {
        this.lastExecutionStatus = 'BATCH_LIMIT_REACHED';
        this.consecutiveFailures = 0;
        this.consecutiveBatchLimitHits++;
        this.healthDegraded = true;

        this.opsEvents.recordEvent({
          event: 'retention.batch_limit_reached',
          severity: 'WARN',
          workerName: 'retention',
          correlationId,
          durationMs: this.lastDurationMs,
          logger: this.logger,
          details: {
            businessDate,
            batchesExecuted: this.lastBatchCount,
            batchLimitReached: true,
            outboxDeleted: this.lastDeletedCounts.outbox,
            deliveriesDeleted: this.lastDeletedCounts.deliveries,
            notificationsDeleted: this.lastDeletedCounts.notifications,
            subscriptionsDeleted: this.lastDeletedCounts.subscriptions,
          },
        });

        this.opsEvents.recordEvent({
          event: 'retention.run.completed',
          severity: 'WARN',
          workerName: 'retention',
          correlationId,
          durationMs: this.lastDurationMs,
          logger: this.logger,
          details: {
            businessDate,
            executionStatus: this.lastExecutionStatus,
            batchesExecuted: this.lastBatchCount,
            batchLimitReached: true,
          },
        });
      } else {
        this.lastExecutionStatus = 'EXECUTED';
        this.lastSuccessAt = completedAt;
        const wasDegraded = this.healthDegraded || this.consecutiveFailures > 0;
        this.consecutiveFailures = 0;
        this.consecutiveBatchLimitHits = 0;
        this.healthDegraded = false;

        if (wasDegraded) {
          this.opsEvents.recordEvent({
            event: 'worker.health.recovered',
            severity: 'INFO',
            workerName: 'retention',
            correlationId,
            durationMs: this.lastDurationMs,
            logger: this.logger,
            details: { recoveredBy: 'retention_cycle_completed' },
          });
        }

        this.opsEvents.recordEvent({
          event: 'retention.run.completed',
          severity: 'INFO',
          workerName: 'retention',
          correlationId,
          durationMs: this.lastDurationMs,
          logger: this.logger,
          details: {
            businessDate,
            executionStatus: this.lastExecutionStatus,
            batchesExecuted: this.lastBatchCount,
            outboxDeleted: this.lastDeletedCounts.outbox,
            deliveriesDeleted: this.lastDeletedCounts.deliveries,
            notificationsDeleted: this.lastDeletedCounts.notifications,
            subscriptionsDeleted: this.lastDeletedCounts.subscriptions,
          },
        });
      }
    } catch (err: unknown) {
      const failedAt = new Date();
      const classified = classifyOperationalError(err, 'DATABASE_ERROR');
      this.lastCompletedAt = failedAt;
      this.lastDurationMs = Date.now() - cycleStartMs;
      this.lastExecutionStatus = 'FAILED';
      this.lastErrorAt = failedAt;
      this.lastErrorCategory = classified.category;
      this.lastErrorCode = classified.code;
      this.consecutiveFailures++;

      this.opsEvents.recordEvent({
        event: 'retention.run.failed',
        severity: 'ERROR',
        workerName: 'retention',
        correlationId,
        durationMs: this.lastDurationMs,
        errorCategory: classified.category,
        errorCode: classified.code,
        logger: this.logger,
        details: {
          businessDate,
          consecutiveFailures: this.consecutiveFailures,
        },
      });

      if (!this.healthDegraded) {
        this.healthDegraded = true;
        this.opsEvents.recordEvent({
          event: 'worker.health.degraded',
          severity: 'WARN',
          workerName: 'retention',
          correlationId,
          errorCategory: classified.category,
          errorCode: classified.code,
          logger: this.logger,
          details: { consecutiveFailures: this.consecutiveFailures },
        });
      }
    } finally {
      this.isRunning = false;
    }
  }

  onModuleDestroy(): void {
    this.isStopped = true;
    this.stoppedAt = new Date();
    if (this.scheduleTimer) {
      clearTimeout(this.scheduleTimer);
      this.scheduleTimer = null;
    }
    this.opsEvents.recordEvent({
      event: 'worker.stopped',
      severity: 'INFO',
      workerName: 'retention',
      logger: this.logger,
      message: 'NotificationRetentionWorker stopped.',
      details: { reason: 'module_destroy' },
    });
  }
}
