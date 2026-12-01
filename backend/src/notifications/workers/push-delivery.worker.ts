import {
  Injectable,
  Logger,
  OnModuleInit,
  BeforeApplicationShutdown,
  Optional,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import { PushDeliveryProcessorService } from '../services/push-delivery-processor.service';
import { WebPushSenderService } from '../services/web-push-sender.service';
import { SystemAlertEscalationService } from '../services/system-alert-escalation.service';
import { NotificationOpsEventsService } from '../services/notification-ops-events.service';
import { PrismaService } from '../../prisma/prisma.service';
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
export class PushDeliveryWorker
  implements OnModuleInit, BeforeApplicationShutdown
{
  private readonly logger = new Logger(PushDeliveryWorker.name);

  private readonly pollIntervalMs: number;
  private readonly batchSize: number;
  private readonly leaseMs: number;
  private readonly shutdownTimeoutMs: number;
  private readonly isEnabled: boolean;
  private readonly envDisabledReason: WorkerDisabledReason;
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
    private readonly processorService: PushDeliveryProcessorService,
    private readonly webPushSender: WebPushSenderService,
    @Optional()
    private readonly escalationService?: SystemAlertEscalationService,
    @Optional() private readonly prisma?: PrismaService,
    @Optional() opsEvents?: NotificationOpsEventsService,
  ) {
    this.opsEvents = opsEvents ?? new NotificationOpsEventsService();
    this.pollIntervalMs = parseInt(
      process.env.PUSH_DELIVERY_POLL_INTERVAL_MS || '3000',
      10,
    );
    this.batchSize = parseInt(process.env.PUSH_DELIVERY_BATCH_SIZE || '20', 10);
    this.leaseMs = parseInt(process.env.PUSH_DELIVERY_LEASE_MS || '30000', 10);
    this.shutdownTimeoutMs = parseInt(
      process.env.PUSH_WORKER_SHUTDOWN_TIMEOUT_MS || '5000',
      10,
    );

    const envEnabled = process.env.PUSH_WORKER_ENABLED;
    if (envEnabled !== undefined) {
      this.isEnabled = envEnabled === 'true';
      this.envDisabledReason = this.isEnabled ? null : 'ENV_FLAG';
    } else {
      this.isEnabled = process.env.NODE_ENV !== 'test';
      this.envDisabledReason = this.isEnabled ? null : 'TEST_ENV';
    }
  }

  private resolveEnablement(): {
    enabled: boolean;
    disabledReason: WorkerDisabledReason;
    vapidConfigured: boolean;
  } {
    if (!this.isEnabled) {
      return {
        enabled: false,
        disabledReason: this.envDisabledReason,
        vapidConfigured: this.webPushSender.isConfigured(),
      };
    }

    const vapidConfigured = this.webPushSender.isConfigured();
    if (!vapidConfigured) {
      return {
        enabled: false,
        disabledReason: 'MISSING_VAPID_CONFIG',
        vapidConfigured: false,
      };
    }

    return {
      enabled: true,
      disabledReason: null,
      vapidConfigured: true,
    };
  }

  private computeStatus(
    enablement: ReturnType<PushDeliveryWorker['resolveEnablement']>,
  ): WorkerHealthStatus {
    if (!this.isEnabled) {
      return 'DISABLED';
    }
    if (!enablement.vapidConfigured) {
      return 'NOT_CONFIGURED';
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
    if (this.lastBatchCounts) {
      const errorTotal =
        this.lastBatchCounts.failed + (this.lastBatchCounts.retried ?? 0);
      if (errorTotal > 0) {
        const cleanSuccesses =
          this.lastBatchCounts.succeeded +
          (this.lastBatchCounts.expired ?? 0) +
          (this.lastBatchCounts.cancelled ?? 0);
        if (cleanSuccesses === 0 || this.consecutiveFailures >= 3) {
          return 'DEGRADED';
        }
        return 'WARNING';
      }
    }
    if (this.consecutiveFailures > 0) {
      return 'DEGRADED';
    }
    return 'HEALTHY';
  }

  getWorkerStatus(): WorkerHealthSnapshot {
    const enablement = this.resolveEnablement();
    const status = this.computeStatus(enablement);
    const running =
      enablement.enabled &&
      !this.isShuttingDown &&
      status !== 'STOPPED' &&
      (this.isTickRunning || this.timer !== null);

    return {
      workerName: 'push',
      enabled: enablement.enabled,
      running,
      status,
      disabledReason: enablement.disabledReason,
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
        workerName: 'push',
        logger: this.logger,
        message: 'PushDeliveryWorker is DISABLED (test or env flag).',
        details: {
          disabledReason: this.envDisabledReason,
        },
      });
      return;
    }

    if (!this.webPushSender.isConfigured()) {
      this.lastErrorAt = new Date();
      this.lastErrorCategory = 'CONFIGURATION_ERROR';
      this.lastErrorCode = 'MISSING_VAPID_CONFIG';
      this.opsEvents.recordEvent({
        event: 'worker.disabled',
        severity: 'WARN',
        workerName: 'push',
        errorCategory: 'CONFIGURATION_ERROR',
        errorCode: 'MISSING_VAPID_CONFIG',
        logger: this.logger,
        message:
          'PushDeliveryWorker is DISABLED because VAPID credentials are not configured.',
        details: {
          disabledReason: 'MISSING_VAPID_CONFIG',
        },
      });
      return;
    }

    this.startedAt = new Date();
    this.stoppedAt = null;
    this.opsEvents.recordEvent({
      event: 'worker.started',
      severity: 'INFO',
      workerName: 'push',
      logger: this.logger,
      message: `Starting PushDeliveryWorker (interval: ${this.pollIntervalMs}ms, batchSize: ${this.batchSize}, lease: ${this.leaseMs}ms)...`,
      details: {
        pollIntervalMs: this.pollIntervalMs,
        batchSize: this.batchSize,
        leaseMs: this.leaseMs,
      },
    });
    this.scheduleNextTick(0);
  }

  async beforeApplicationShutdown(): Promise<void> {
    this.logger.log('PushDeliveryWorker stopping gracefully...');
    this.isShuttingDown = true;

    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }

    const waitStart = Date.now();
    if (this.activeTickPromise) {
      this.logger.log(
        `Waiting up to ${this.shutdownTimeoutMs}ms for active push worker tick to complete...`,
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
            workerName: 'push',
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
      workerName: 'push',
      durationMs: Date.now() - waitStart,
      logger: this.logger,
      message: 'PushDeliveryWorker stopped successfully.',
      details: { reason: 'graceful_shutdown' },
    });
  }

  /**
   * Performs a single execution cycle of the push delivery worker:
   * 1. Claims a batch of items (using FOR UPDATE SKIP LOCKED).
   * 2. Processes all claimed items outside DB transactions.
   * 3. Checks pending SYSTEM escalation fallbacks.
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
      workerName: 'push',
      correlationId,
      storeInRingBuffer: false,
      logger: this.logger,
    });

    try {
      const claimedItems = await this.processorService.claimBatch(
        this.batchSize,
        this.leaseMs,
      );

      let batchResult: {
        claimed: number;
        accepted: number;
        retried: number;
        failed: number;
        expired: number;
        cancelled: number;
      } | null = null;

      if (claimedItems.length > 0) {
        batchResult = await this.processorService.processBatch(claimedItems);
      }

      // P0-1(b): Check for unacknowledged SYSTEM notifications exceeding escalation window
      if (this.escalationService && this.prisma) {
        await this.escalationService.checkPendingSystemEscalations(this.prisma);
      }

      const now = new Date();
      this.lastPollAt = now;
      this.lastDurationMs = Date.now() - pollStartMs;
      const hadPollFailure =
        this.lastPollFailed || this.pollConsecutiveFailures > 0;
      this.lastPollFailed = false;
      this.pollConsecutiveFailures = 0;

      if (!batchResult) {
        // Only reset health/counts when there is NO unresolved batch failure;
        // an empty poll proves DB polling recovered, not that failed deliveries recovered.
        if (this.unresolvedBatchSeverity === null) {
          this.lastBatchCounts = {
            claimed: 0,
            succeeded: 0,
            failed: 0,
            retried: 0,
            expired: 0,
            cancelled: 0,
          };
          this.consecutiveFailures = 0;
          this.healthDegraded = false;

          if (hadPollFailure) {
            this.opsEvents.recordEvent({
              event: 'worker.health.recovered',
              severity: 'INFO',
              workerName: 'push',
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
          workerName: 'push',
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

      this.lastRunAt = now;
      this.lastBatchCounts = {
        claimed: claimedItems.length,
        succeeded: batchResult.accepted,
        failed: batchResult.failed,
        retried: batchResult.retried,
        expired: batchResult.expired,
        cancelled: batchResult.cancelled,
      };
      const cleanOutcomes =
        batchResult.accepted + batchResult.expired + batchResult.cancelled;
      const errorOutcomes = batchResult.failed + batchResult.retried;
      this.lastBatchHadProgress = cleanOutcomes > 0;

      if (errorOutcomes === 0) {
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
            workerName: 'push',
            correlationId,
            durationMs: this.lastDurationMs,
            claimedCount: claimedItems.length,
            succeededCount: cleanOutcomes,
            failedCount: 0,
            logger: this.logger,
            details: { recoveredBy: 'batch_success' },
          });
        }

        this.opsEvents.recordEvent({
          event: 'worker.batch.completed',
          severity: 'INFO',
          workerName: 'push',
          correlationId,
          durationMs: this.lastDurationMs,
          claimedCount: claimedItems.length,
          succeededCount: cleanOutcomes,
          failedCount: 0,
          logger: this.logger,
          details: {
            accepted: batchResult.accepted,
            expired: batchResult.expired,
            cancelled: batchResult.cancelled,
          },
        });
      } else {
        this.batchConsecutiveFailures++;
        this.consecutiveFailures =
          this.pollConsecutiveFailures + this.batchConsecutiveFailures;
        this.unresolvedBatchSeverity =
          cleanOutcomes > 0 ? 'WARNING' : 'DEGRADED';
        this.lastErrorAt = now;
        this.lastErrorCategory =
          batchResult.failed > 0 ? 'PROVIDER_ERROR' : 'NETWORK_ERROR';
        this.lastErrorCode =
          cleanOutcomes > 0
            ? 'PUSH_BATCH_PARTIAL_FAILURE'
            : 'PUSH_BATCH_FAILED';

        this.opsEvents.recordEvent({
          event:
            cleanOutcomes > 0
              ? 'worker.batch.partial_failure'
              : 'worker.batch.failed',
          severity: cleanOutcomes > 0 ? 'WARN' : 'ERROR',
          workerName: 'push',
          correlationId,
          durationMs: this.lastDurationMs,
          claimedCount: claimedItems.length,
          succeededCount: cleanOutcomes,
          failedCount: batchResult.failed,
          errorCategory: this.lastErrorCategory,
          errorCode: this.lastErrorCode,
          logger: this.logger,
          details: {
            accepted: batchResult.accepted,
            retried: batchResult.retried,
            expired: batchResult.expired,
            cancelled: batchResult.cancelled,
            consecutiveFailures: this.consecutiveFailures,
          },
        });

        if (!this.healthDegraded) {
          this.healthDegraded = true;
          this.opsEvents.recordEvent({
            event: 'worker.health.degraded',
            severity: 'WARN',
            workerName: 'push',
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
        workerName: 'push',
        correlationId,
        durationMs: this.lastDurationMs,
        claimedCount: claimedItems.length,
        succeededCount: cleanOutcomes,
        failedCount: batchResult.failed,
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
        workerName: 'push',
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
          workerName: 'push',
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
