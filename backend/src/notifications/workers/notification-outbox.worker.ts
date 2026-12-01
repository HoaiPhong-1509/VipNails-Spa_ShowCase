import {
  Injectable,
  Logger,
  OnModuleInit,
  BeforeApplicationShutdown,
  Optional,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import { NotificationOutboxProcessorService } from '../services/notification-outbox-processor.service';
import { NotificationOpsEventsService } from '../services/notification-ops-events.service';
import {
  WorkerBatchSummary,
  WorkerDisabledReason,
  WorkerHealthSnapshot,
  WorkerHealthStatus,
} from '../contracts/worker-health.contract';
import {
  OperationalErrorCategory,
  classifyOperationalError,
} from '../utils/operational-error-sanitizer';

@Injectable()
export class NotificationOutboxWorker
  implements OnModuleInit, BeforeApplicationShutdown
{
  private readonly logger = new Logger(NotificationOutboxWorker.name);

  private readonly pollIntervalMs: number;
  private readonly batchSize: number;
  private readonly leaseMs: number;
  private readonly shutdownTimeoutMs: number;
  private readonly isEnabled: boolean;
  private readonly disabledReason: WorkerDisabledReason;
  private readonly opsEvents: NotificationOpsEventsService;

  private hasInitialized = false;
  private isShuttingDown = false;
  private isTickRunning = false;
  private timer: NodeJS.Timeout | null = null;
  private activeTickPromise: Promise<number> | null = null;

  private startedAt: Date | null = null;
  private stoppedAt: Date | null = null;
  private lastPollAt: Date | null = null;
  private lastRunAt: Date | null = null;
  private lastSuccessAt: Date | null = null;
  private lastErrorAt: Date | null = null;
  private lastErrorCategory: OperationalErrorCategory | null = null;
  private lastErrorCode: string | null = null;
  private consecutiveFailures = 0;
  private pollConsecutiveFailures = 0;
  private batchConsecutiveFailures = 0;
  private unresolvedBatchSeverity: 'WARNING' | 'DEGRADED' | null = null;
  private lastDurationMs: number | null = null;
  private lastBatchCounts: WorkerBatchSummary | null = null;
  private lastPollFailed = false;
  private healthDegraded = false;
  private lastBatchHadProgress = false;

  constructor(
    private readonly processorService: NotificationOutboxProcessorService,
    @Optional() opsEvents?: NotificationOpsEventsService,
  ) {
    this.opsEvents = opsEvents ?? new NotificationOpsEventsService();
    this.pollIntervalMs = parseInt(
      process.env.NOTIFICATION_OUTBOX_POLL_INTERVAL_MS || '5000',
      10,
    );
    this.batchSize = parseInt(
      process.env.NOTIFICATION_OUTBOX_BATCH_SIZE || '20',
      10,
    );
    this.leaseMs = parseInt(
      process.env.NOTIFICATION_OUTBOX_LEASE_MS || '60000',
      10,
    );
    this.shutdownTimeoutMs = parseInt(
      process.env.NOTIFICATION_WORKER_SHUTDOWN_TIMEOUT_MS || '5000',
      10,
    );

    const envEnabled = process.env.NOTIFICATION_WORKER_ENABLED;
    if (envEnabled !== undefined) {
      this.isEnabled = envEnabled === 'true';
      this.disabledReason = this.isEnabled ? null : 'ENV_FLAG';
    } else {
      this.isEnabled = process.env.NODE_ENV !== 'test';
      this.disabledReason = this.isEnabled ? null : 'TEST_ENV';
    }
  }

  private computeStatus(): WorkerHealthStatus {
    if (!this.isEnabled) {
      return 'DISABLED';
    }
    if (this.isShuttingDown || this.stoppedAt !== null) {
      return 'STOPPED';
    }
    if (this.hasInitialized && !this.isTickRunning && this.timer === null) {
      return 'STOPPED';
    }
    if (!this.hasInitialized && this.lastPollAt === null) {
      return 'UNKNOWN';
    }
    if (this.lastPollFailed || this.pollConsecutiveFailures > 0) {
      return 'DEGRADED';
    }
    if (this.unresolvedBatchSeverity !== null) {
      if (
        this.unresolvedBatchSeverity === 'DEGRADED' ||
        this.consecutiveFailures >= 3
      ) {
        return 'DEGRADED';
      }
      return 'WARNING';
    }
    if (this.lastBatchCounts && this.lastBatchCounts.failed > 0) {
      if (
        this.lastBatchCounts.succeeded === 0 ||
        this.consecutiveFailures >= 3
      ) {
        return 'DEGRADED';
      }
      return 'WARNING';
    }
    if (this.consecutiveFailures > 0) {
      return 'DEGRADED';
    }
    return 'HEALTHY';
  }

  getWorkerStatus(): WorkerHealthSnapshot {
    const status = this.computeStatus();
    const running =
      this.isEnabled &&
      !this.isShuttingDown &&
      status !== 'STOPPED' &&
      (this.isTickRunning || this.timer !== null);

    return {
      workerName: 'outbox',
      enabled: this.isEnabled,
      running,
      status,
      disabledReason: this.disabledReason,
      lastPollAt: this.lastPollAt?.toISOString() ?? null,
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
      isRunning: this.isTickRunning,
      isShuttingDown: this.isShuttingDown,
      pollIntervalMs: this.pollIntervalMs,
      lastBatchCounts: this.lastBatchCounts
        ? { ...this.lastBatchCounts }
        : null,
      retention: null,
    };
  }

  onModuleInit(): void {
    this.hasInitialized = true;
    if (!this.isEnabled) {
      this.opsEvents.recordEvent({
        event: 'worker.disabled',
        severity: 'INFO',
        workerName: 'outbox',
        logger: this.logger,
        message: 'NotificationOutboxWorker is DISABLED (test or env flag).',
        details: {
          disabledReason: this.disabledReason,
        },
      });
      return;
    }

    this.startedAt = new Date();
    this.stoppedAt = null;
    this.opsEvents.recordEvent({
      event: 'worker.started',
      severity: 'INFO',
      workerName: 'outbox',
      logger: this.logger,
      message: `Starting NotificationOutboxWorker (interval: ${this.pollIntervalMs}ms, batchSize: ${this.batchSize}, lease: ${this.leaseMs}ms)...`,
      details: {
        pollIntervalMs: this.pollIntervalMs,
        batchSize: this.batchSize,
        leaseMs: this.leaseMs,
      },
    });
    this.scheduleNextTick(0);
  }

  async beforeApplicationShutdown(): Promise<void> {
    this.logger.log('NotificationOutboxWorker stopping gracefully...');
    this.isShuttingDown = true;

    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }

    const waitStart = Date.now();
    if (this.activeTickPromise) {
      this.logger.log(
        `Waiting up to ${this.shutdownTimeoutMs}ms for active outbox worker tick to complete...`,
      );
      let shutdownTimer: NodeJS.Timeout | undefined;
      try {
        const timeoutPromise = new Promise((resolve) => {
          shutdownTimer = setTimeout(resolve, this.shutdownTimeoutMs);
        });
        await Promise.race([this.activeTickPromise, timeoutPromise]);
      } catch (err: unknown) {
        const classified = classifyOperationalError(err, 'SHUTDOWN');
        this.logger.error(
          JSON.stringify({
            event: 'worker.shutdown_wait_error',
            workerName: 'outbox',
            errorCategory: classified.category,
            errorCode: classified.code,
          }),
        );
      } finally {
        if (shutdownTimer) clearTimeout(shutdownTimer);
      }
    }

    this.stoppedAt = new Date();
    this.opsEvents.recordEvent({
      event: 'worker.stopped',
      severity: 'INFO',
      workerName: 'outbox',
      durationMs: Date.now() - waitStart,
      logger: this.logger,
      message: 'NotificationOutboxWorker stopped successfully.',
      details: { reason: 'graceful_shutdown' },
    });
  }

  /**
   * Performs a single execution cycle of the outbox worker:
   * 1. Claims a batch of items (using FOR UPDATE SKIP LOCKED).
   * 2. Processes all claimed items.
   * 3. Tracks accurate poll/run/success/error/duration telemetry.
   */
  async pollOnce(): Promise<number> {
    if (this.isTickRunning) {
      return 0;
    }

    this.isTickRunning = true;
    const pollStartMs = Date.now();
    const correlationId = randomUUID();
    this.lastBatchHadProgress = false;

    this.opsEvents.recordEvent({
      event: 'worker.poll.started',
      severity: 'DEBUG',
      workerName: 'outbox',
      correlationId,
      storeInRingBuffer: false,
      logger: this.logger,
    });

    try {
      const claimedItems = await this.processorService.claimBatch(
        this.batchSize,
        this.leaseMs,
      );

      this.lastPollAt = new Date();

      if (claimedItems.length === 0) {
        this.lastDurationMs = Date.now() - pollStartMs;
        const hadPollFailure =
          this.lastPollFailed || this.pollConsecutiveFailures > 0;
        this.lastPollFailed = false;
        this.pollConsecutiveFailures = 0;

        // Only reset counts/health when there is NO unresolved batch processing failure;
        // an empty poll proves DB polling is healthy, not that failed batch items recovered.
        if (this.unresolvedBatchSeverity === null) {
          this.lastBatchCounts = { claimed: 0, succeeded: 0, failed: 0 };
          this.consecutiveFailures = 0;
          this.healthDegraded = false;

          if (hadPollFailure) {
            this.opsEvents.recordEvent({
              event: 'worker.health.recovered',
              severity: 'INFO',
              workerName: 'outbox',
              correlationId,
              durationMs: this.lastDurationMs,
              logger: this.logger,
              details: { recoveredBy: 'empty_poll' },
            });
          }
        } else {
          this.consecutiveFailures = this.batchConsecutiveFailures;
        }

        this.opsEvents.recordEvent({
          event: 'worker.poll.completed',
          severity: 'DEBUG',
          workerName: 'outbox',
          correlationId,
          durationMs: this.lastDurationMs,
          claimedCount: 0,
          succeededCount: 0,
          failedCount: 0,
          storeInRingBuffer: false,
          logger: this.logger,
        });

        return 0;
      }

      const { processed, failed } =
        await this.processorService.processBatch(claimedItems);
      const now = new Date();
      this.lastRunAt = now;
      this.lastPollAt = now;
      this.lastDurationMs = Date.now() - pollStartMs;
      this.lastPollFailed = false;
      this.pollConsecutiveFailures = 0;
      this.lastBatchCounts = {
        claimed: claimedItems.length,
        succeeded: processed,
        failed,
      };
      this.lastBatchHadProgress = processed > 0;

      if (failed === 0) {
        this.lastSuccessAt = now;
        const wasDegraded =
          this.healthDegraded ||
          this.consecutiveFailures > 0 ||
          this.unresolvedBatchSeverity !== null;
        this.unresolvedBatchSeverity = null;
        this.batchConsecutiveFailures = 0;
        this.consecutiveFailures = 0;
        this.healthDegraded = false;

        if (wasDegraded) {
          this.opsEvents.recordEvent({
            event: 'worker.health.recovered',
            severity: 'INFO',
            workerName: 'outbox',
            correlationId,
            durationMs: this.lastDurationMs,
            claimedCount: claimedItems.length,
            succeededCount: processed,
            failedCount: 0,
            logger: this.logger,
            details: { recoveredBy: 'batch_success' },
          });
        }

        this.opsEvents.recordEvent({
          event: 'worker.batch.completed',
          severity: 'INFO',
          workerName: 'outbox',
          correlationId,
          durationMs: this.lastDurationMs,
          claimedCount: claimedItems.length,
          succeededCount: processed,
          failedCount: 0,
          logger: this.logger,
        });
      } else {
        this.batchConsecutiveFailures++;
        this.consecutiveFailures =
          this.pollConsecutiveFailures + this.batchConsecutiveFailures;
        this.unresolvedBatchSeverity = processed > 0 ? 'WARNING' : 'DEGRADED';
        this.lastErrorAt = now;
        this.lastErrorCategory = 'WORKER_ERROR';
        this.lastErrorCode =
          processed > 0
            ? 'OUTBOX_BATCH_PARTIAL_FAILURE'
            : 'OUTBOX_BATCH_FAILED';

        this.opsEvents.recordEvent({
          event:
            processed > 0
              ? 'worker.batch.partial_failure'
              : 'worker.batch.failed',
          severity: processed > 0 ? 'WARN' : 'ERROR',
          workerName: 'outbox',
          correlationId,
          durationMs: this.lastDurationMs,
          claimedCount: claimedItems.length,
          succeededCount: processed,
          failedCount: failed,
          errorCategory: this.lastErrorCategory,
          errorCode: this.lastErrorCode,
          logger: this.logger,
          details: { consecutiveFailures: this.consecutiveFailures },
        });

        if (!this.healthDegraded) {
          this.healthDegraded = true;
          this.opsEvents.recordEvent({
            event: 'worker.health.degraded',
            severity: 'WARN',
            workerName: 'outbox',
            correlationId,
            errorCategory: this.lastErrorCategory,
            errorCode: this.lastErrorCode,
            logger: this.logger,
            details: { consecutiveFailures: this.consecutiveFailures },
          });
        }
      }

      this.opsEvents.recordEvent({
        event: 'worker.poll.completed',
        severity: 'DEBUG',
        workerName: 'outbox',
        correlationId,
        durationMs: this.lastDurationMs,
        claimedCount: claimedItems.length,
        succeededCount: processed,
        failedCount: failed,
        storeInRingBuffer: false,
        logger: this.logger,
      });

      return claimedItems.length;
    } catch (error: unknown) {
      const now = new Date();
      const classified = classifyOperationalError(error, 'DATABASE_ERROR');
      this.lastPollAt = now;
      this.lastDurationMs = Date.now() - pollStartMs;
      this.lastPollFailed = true;
      this.pollConsecutiveFailures++;
      this.consecutiveFailures =
        this.pollConsecutiveFailures + this.batchConsecutiveFailures;
      this.lastErrorAt = now;
      this.lastErrorCategory = classified.category;
      this.lastErrorCode = classified.code;

      this.opsEvents.recordEvent({
        event: 'worker.poll.failed',
        severity: 'ERROR',
        workerName: 'outbox',
        correlationId,
        durationMs: this.lastDurationMs,
        errorCategory: classified.category,
        errorCode: classified.code,
        logger: this.logger,
        details: { consecutiveFailures: this.consecutiveFailures },
      });

      if (!this.healthDegraded) {
        this.healthDegraded = true;
        this.opsEvents.recordEvent({
          event: 'worker.health.degraded',
          severity: 'WARN',
          workerName: 'outbox',
          correlationId,
          errorCategory: classified.category,
          errorCode: classified.code,
          logger: this.logger,
          details: { consecutiveFailures: this.consecutiveFailures },
        });
      }

      return 0;
    } finally {
      this.isTickRunning = false;
    }
  }

  /**
   * Internal loop scheduler. Strictly uses non-overlapping setTimeout
   * to guarantee subsequent ticks never overlap on single VPS 2 vCPU.
   */
  private scheduleNextTick(delayMs: number): void {
    if (this.isShuttingDown) {
      return;
    }

    this.timer = setTimeout(() => {
      this.timer = null;
      if (this.isShuttingDown) return;

      void (async () => {
        this.activeTickPromise = this.pollOnce();
        let claimedCount = 0;
        try {
          claimedCount = await this.activeTickPromise;
        } finally {
          this.activeTickPromise = null;
        }

        if (!this.isShuttingDown) {
          const nextDelay =
            claimedCount === this.batchSize && this.lastBatchHadProgress
              ? 100
              : this.pollIntervalMs;
          this.scheduleNextTick(nextDelay);
        }
      })();
    }, delayMs);
  }
}
