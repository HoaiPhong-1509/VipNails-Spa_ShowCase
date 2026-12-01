import type { OperationalErrorCategory } from '../utils/operational-error-sanitizer';
import type { RetentionDeletedCounts } from '../services/notification-retention.service';

export type WorkerName = 'outbox' | 'push' | 'retention';

/**
 * Operational lifecycle status for an in-process background worker.
 *
 * - HEALTHY: Enabled, configured, running as expected, no active poll/batch errors.
 * - WARNING: Enabled and running, but experienced partial batch errors or hit retention batch limit.
 * - DEGRADED: Enabled and running, but experiencing poll/DB failures or full batch failure.
 * - DISABLED: Intentionally disabled by configuration (e.g. env flag or NODE_ENV=test).
 * - NOT_CONFIGURED: Enabled by intent, but required runtime credentials/config (e.g. VAPID) are missing.
 * - STOPPED: Gracefully shut down or unexpectedly stopped without an active scheduler loop.
 * - UNKNOWN: Worker has not yet completed initialization / telemetry is unavailable.
 */
export type WorkerHealthStatus =
  | 'HEALTHY'
  | 'WARNING'
  | 'DEGRADED'
  | 'DISABLED'
  | 'NOT_CONFIGURED'
  | 'STOPPED'
  | 'UNKNOWN';

export type WorkerDisabledReason =
  | 'ENV_FLAG'
  | 'TEST_ENV'
  | 'MISSING_VAPID_CONFIG'
  | null;

export interface WorkerBatchSummary {
  claimed: number;
  succeeded: number;
  failed: number;
  retried?: number;
  expired?: number;
  cancelled?: number;
}

export interface RetentionExecutionSummary {
  /** UTC timestamp corresponding to the scheduled 04:30 America/New_York slot of the last cycle */
  lastScheduledRunAt: string | null;
  /** Local America/New_York YYYY-MM-DD business date of the last retention cycle */
  lastScheduledBusinessDate: string | null;
  /** UTC timestamp when the last retention run began executing */
  lastStartedAt: string | null;
  /** UTC timestamp when the last retention run completed (even if BATCH_LIMIT_REACHED) */
  lastCompletedAt: string | null;
  /** Outcome classification of the last retention run */
  lastExecutionStatus:
    | 'EXECUTED'
    | 'SKIPPED_LOCKED'
    | 'LOCKED_MID_RUN'
    | 'BATCH_LIMIT_REACHED'
    | 'FAILED'
    | 'NEVER_RUN';
  /** Per-entity row deletion counts from the last retention execution (null before first run) */
  lastDeletedCounts: RetentionDeletedCounts | null;
  /** Number of batches executed during the last retention run (null before first run) */
  lastBatchCount: number | null;
  /** Whether the 50-batch safety cap was reached during the last retention run */
  batchLimitReached: boolean | null;
  /** Number of consecutive retention runs hitting BATCH_LIMIT_REACHED */
  consecutiveBatchLimitHits?: number;
  /** Conservative backlog indicator when safely known (true on BATCH_LIMIT_REACHED; null when unprobed) */
  remainingBacklog: boolean | null;
  timezone: string;
  scheduleTime: string;
  nextRunAtUtc: string | null;
}

/**
 * Unified worker health snapshot returned by all notification domain workers.
 *
 * Field semantics:
 * - workerName: Stable identifier ('outbox' | 'push' | 'retention').
 * - enabled: True only when both configuration-enabled and configuredReady.
 * - running: True when actively scheduled/ticking and not stopped/shutting down.
 * - status: Lifecycle classification distinguishing HEALTHY/WARNING/DEGRADED/DISABLED/NOT_CONFIGURED/STOPPED/UNKNOWN.
 * - disabledReason: Explains why enabled is false without conflating env disablement and missing config.
 * - lastPollAt: Latest completed poll/cycle check timestamp (including empty polls).
 * - lastRunAt: Latest timestamp when non-empty work was actually processed (or retention lock attempted).
 * - lastSuccessAt: Latest timestamp of a fully successful non-empty processing run (never updated on batch/item failures or empty idle polls).
 * - lastErrorAt: Timestamp of the most recent poll, batch, or cycle error.
 * - lastErrorCategory: Sanitized stable error classification (never exposes raw exception messages, URLs, keys, or PII).
 * - consecutiveFailures: Count of consecutive failed polls/cycles/runs; reset to 0 on recovery.
 * - lastDurationMs: Elapsed duration in milliseconds of the last completed poll or retention run.
 * - currentBacklog: Optional queue backlog count if safely known without fabrication (null in process-local workers).
 * - startedAt: Timestamp when the worker entered running mode.
 * - stoppedAt: Timestamp when the worker stopped or began shutdown.
 * - updatedAt: Timestamp when this health snapshot was constructed.
 */
export interface WorkerHealthSnapshot {
  workerName: WorkerName;
  enabled: boolean;
  running: boolean;
  status: WorkerHealthStatus;
  disabledReason: WorkerDisabledReason;
  lastPollAt: string | null;
  lastRunAt: string | null;
  lastSuccessAt: string | null;
  lastErrorAt: string | null;
  lastErrorCategory: OperationalErrorCategory | null;
  lastErrorCode: string | null;
  consecutiveFailures: number;
  lastDurationMs: number | null;
  currentBacklog: number | null;
  startedAt: string | null;
  stoppedAt: string | null;
  updatedAt: string;
  /** Whether a poll tick / cycle is actively executing right now */
  isRunning: boolean;
  isShuttingDown: boolean;
  pollIntervalMs?: number | null;
  lastBatchCounts?: WorkerBatchSummary | null;
  retention?: RetentionExecutionSummary | null;
}
