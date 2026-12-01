import { Injectable } from '@nestjs/common';
import type { WorkerHealthSnapshot } from '../contracts/worker-health.contract';

export type OpsOverallStatus = 'HEALTHY' | 'WARNING' | 'CRITICAL' | 'UNKNOWN';

export type AlertRuleStatus =
  | 'HEALTHY'
  | 'WARNING'
  | 'CRITICAL'
  | 'DISABLED'
  | 'NOT_CONFIGURED'
  | 'UNKNOWN';

export type AlertSeverity = 'NONE' | 'WARNING' | 'CRITICAL';

export type AlertCode =
  | 'OUTBOX_PENDING_BACKLOG'
  | 'OUTBOX_OLDEST_PENDING_AGE'
  | 'PUSH_RETRY_BACKLOG'
  | 'PUSH_FAILED_1H_SPIKE'
  | 'VAPID_AUTH_ERROR'
  | 'WORKER_OUTBOX_HEALTH'
  | 'WORKER_PUSH_HEALTH'
  | 'RETENTION_BATCH_LIMIT';

export interface EvaluatedAlert {
  code: AlertCode;
  metricName: string;
  status: AlertRuleStatus;
  severity: AlertSeverity;
  active: boolean;
  observedValue: number | string | boolean | null;
  warningThreshold: number | string | null;
  criticalThreshold: number | string | null;
  unit: 'count' | 'seconds' | 'failures' | 'occurrences' | null;
  message: string;
  evaluatedAt: string;
  triggeredAt: string | null;
}

export interface AlertEvaluationInput {
  now?: Date;
  outboxPendingCount: number | null;
  oldestPendingOutboxAgeSeconds: number | null;
  pushRetryCount: number | null;
  pushFailed1hCount: number | null;
  /** Verified count of unrecovered HTTP 401/403 PushDelivery failures in the last 1h */
  vapidAuth401_403Count1h: number | null;
  /** Structured counter tracked in memory by PushDeliveryProcessorService */
  consecutiveVapidAuthErrors: number | null;
  outboxWorker: WorkerHealthSnapshot | null;
  pushWorker: WorkerHealthSnapshot | null;
  retentionWorker: WorkerHealthSnapshot | null;
  /** Verified tri-state read-only backlog result for retention probes */
  retentionRemainingBacklogAny: boolean | null;
}

export interface AlertEvaluationResult {
  overallStatus: OpsOverallStatus;
  evaluatedAt: string;
  alerts: EvaluatedAlert[];
  counts: {
    critical: number;
    warning: number;
    healthy: number;
    unknown: number;
    disabled: number;
    notConfigured: number;
  };
}

export const HD5_THRESHOLDS = {
  OUTBOX_PENDING_WARNING: 20,
  OUTBOX_PENDING_CRITICAL: 100,
  OUTBOX_AGE_WARNING_SEC: 60,
  OUTBOX_AGE_CRITICAL_SEC: 300,
  PUSH_RETRY_WARNING: 15,
  PUSH_RETRY_CRITICAL: 50,
  PUSH_FAILED_1H_WARNING: 5,
  PUSH_FAILED_1H_CRITICAL: 15,
  VAPID_AUTH_CRITICAL: 1,
  WORKER_MIN_STALL_MS: 60_000,
  WORKER_CONSECUTIVE_FAILURES_CRITICAL: 3,
  RETENTION_CONSECUTIVE_LIMIT_CRITICAL: 2,
} as const;

interface ActiveConditionTracker {
  status: 'WARNING' | 'CRITICAL';
  triggeredAt: string;
}

/**
 * Pure read-only H-D5 alert evaluator.
 * Distinguishes HEALTHY / WARNING / CRITICAL / DISABLED / NOT_CONFIGURED / UNKNOWN,
 * never coerces missing metrics or query errors into 0/HEALTHY,
 * and deduplicates active alerts cleanly by rule code.
 */
@Injectable()
export class NotificationAlertEvaluatorService {
  private readonly activeTrackers = new Map<
    AlertCode,
    ActiveConditionTracker
  >();

  evaluate(input: AlertEvaluationInput): AlertEvaluationResult {
    const now = input.now ?? new Date();
    const evaluatedAt = now.toISOString();

    const alerts: EvaluatedAlert[] = [
      this.evaluateOutboxPending(input.outboxPendingCount, evaluatedAt),
      this.evaluateOutboxOldestAge(
        input.outboxPendingCount,
        input.oldestPendingOutboxAgeSeconds,
        evaluatedAt,
      ),
      this.evaluatePushRetry(input.pushRetryCount, evaluatedAt),
      this.evaluatePushFailed1h(input.pushFailed1hCount, evaluatedAt),
      this.evaluateVapidAuth(
        input.vapidAuth401_403Count1h,
        input.consecutiveVapidAuthErrors,
        input.pushWorker,
        evaluatedAt,
      ),
      this.evaluateLoopWorker(
        'WORKER_OUTBOX_HEALTH',
        'Outbox Worker Health',
        input.outboxWorker,
        now,
        evaluatedAt,
        5000,
      ),
      this.evaluateLoopWorker(
        'WORKER_PUSH_HEALTH',
        'Push Delivery Worker Health',
        input.pushWorker,
        now,
        evaluatedAt,
        3000,
      ),
      this.evaluateRetention(
        input.retentionWorker,
        input.retentionRemainingBacklogAny,
        evaluatedAt,
      ),
    ];

    const counts = {
      critical: 0,
      warning: 0,
      healthy: 0,
      unknown: 0,
      disabled: 0,
      notConfigured: 0,
    };

    for (const alert of alerts) {
      switch (alert.status) {
        case 'CRITICAL':
          counts.critical++;
          break;
        case 'WARNING':
          counts.warning++;
          break;
        case 'HEALTHY':
          counts.healthy++;
          break;
        case 'UNKNOWN':
          counts.unknown++;
          break;
        case 'DISABLED':
          counts.disabled++;
          break;
        case 'NOT_CONFIGURED':
          counts.notConfigured++;
          break;
      }
    }

    let overallStatus: OpsOverallStatus;
    if (counts.critical > 0) {
      overallStatus = 'CRITICAL';
    } else if (counts.warning > 0) {
      overallStatus = 'WARNING';
    } else if (counts.unknown > 0) {
      // Missing DB telemetry or uninitialized active workers prevent falsely claiming HEALTHY
      overallStatus = 'UNKNOWN';
    } else {
      overallStatus = 'HEALTHY';
    }

    return {
      overallStatus,
      evaluatedAt,
      alerts,
      counts,
    };
  }

  private finalizeRule(
    code: AlertCode,
    metricName: string,
    status: AlertRuleStatus,
    observedValue: number | string | boolean | null,
    warningThreshold: number | string | null,
    criticalThreshold: number | string | null,
    unit: EvaluatedAlert['unit'],
    message: string,
    evaluatedAt: string,
  ): EvaluatedAlert {
    let triggeredAt: string | null = null;
    if (status === 'WARNING' || status === 'CRITICAL') {
      const existing = this.activeTrackers.get(code);
      if (existing) {
        existing.status = status;
        triggeredAt = existing.triggeredAt;
      } else {
        triggeredAt = evaluatedAt;
        this.activeTrackers.set(code, { status, triggeredAt });
      }
    } else {
      this.activeTrackers.delete(code);
    }

    const severity: AlertSeverity =
      status === 'CRITICAL'
        ? 'CRITICAL'
        : status === 'WARNING'
          ? 'WARNING'
          : 'NONE';

    return {
      code,
      metricName,
      status,
      severity,
      active: status === 'WARNING' || status === 'CRITICAL',
      observedValue,
      warningThreshold,
      criticalThreshold,
      unit,
      message,
      evaluatedAt,
      triggeredAt,
    };
  }

  private evaluateOutboxPending(
    pendingCount: number | null,
    evaluatedAt: string,
  ): EvaluatedAlert {
    if (pendingCount === null) {
      return this.finalizeRule(
        'OUTBOX_PENDING_BACKLOG',
        'Outbox Pending Count',
        'UNKNOWN',
        null,
        HD5_THRESHOLDS.OUTBOX_PENDING_WARNING,
        HD5_THRESHOLDS.OUTBOX_PENDING_CRITICAL,
        'count',
        'Outbox pending count could not be determined from database telemetry.',
        evaluatedAt,
      );
    }

    if (pendingCount >= HD5_THRESHOLDS.OUTBOX_PENDING_CRITICAL) {
      return this.finalizeRule(
        'OUTBOX_PENDING_BACKLOG',
        'Outbox Pending Count',
        'CRITICAL',
        pendingCount,
        HD5_THRESHOLDS.OUTBOX_PENDING_WARNING,
        HD5_THRESHOLDS.OUTBOX_PENDING_CRITICAL,
        'count',
        `Outbox backlog reached critical threshold (${pendingCount} pending items).`,
        evaluatedAt,
      );
    }

    if (pendingCount >= HD5_THRESHOLDS.OUTBOX_PENDING_WARNING) {
      return this.finalizeRule(
        'OUTBOX_PENDING_BACKLOG',
        'Outbox Pending Count',
        'WARNING',
        pendingCount,
        HD5_THRESHOLDS.OUTBOX_PENDING_WARNING,
        HD5_THRESHOLDS.OUTBOX_PENDING_CRITICAL,
        'count',
        `Outbox backlog reached warning threshold (${pendingCount} pending items).`,
        evaluatedAt,
      );
    }

    return this.finalizeRule(
      'OUTBOX_PENDING_BACKLOG',
      'Outbox Pending Count',
      'HEALTHY',
      pendingCount,
      HD5_THRESHOLDS.OUTBOX_PENDING_WARNING,
      HD5_THRESHOLDS.OUTBOX_PENDING_CRITICAL,
      'count',
      `Outbox pending count is within normal bounds (${pendingCount}).`,
      evaluatedAt,
    );
  }

  private evaluateOutboxOldestAge(
    pendingCount: number | null,
    oldestAgeSeconds: number | null,
    evaluatedAt: string,
  ): EvaluatedAlert {
    if (pendingCount === null) {
      return this.finalizeRule(
        'OUTBOX_OLDEST_PENDING_AGE',
        'Oldest Pending Outbox Age',
        'UNKNOWN',
        null,
        HD5_THRESHOLDS.OUTBOX_AGE_WARNING_SEC,
        HD5_THRESHOLDS.OUTBOX_AGE_CRITICAL_SEC,
        'seconds',
        'Oldest pending outbox age is unavailable because outbox count failed.',
        evaluatedAt,
      );
    }

    if (pendingCount === 0) {
      return this.finalizeRule(
        'OUTBOX_OLDEST_PENDING_AGE',
        'Oldest Pending Outbox Age',
        'HEALTHY',
        0,
        HD5_THRESHOLDS.OUTBOX_AGE_WARNING_SEC,
        HD5_THRESHOLDS.OUTBOX_AGE_CRITICAL_SEC,
        'seconds',
        'No pending outbox items.',
        evaluatedAt,
      );
    }

    if (oldestAgeSeconds === null) {
      return this.finalizeRule(
        'OUTBOX_OLDEST_PENDING_AGE',
        'Oldest Pending Outbox Age',
        'UNKNOWN',
        null,
        HD5_THRESHOLDS.OUTBOX_AGE_WARNING_SEC,
        HD5_THRESHOLDS.OUTBOX_AGE_CRITICAL_SEC,
        'seconds',
        'Oldest pending outbox age query failed while pending items exist.',
        evaluatedAt,
      );
    }

    if (oldestAgeSeconds >= HD5_THRESHOLDS.OUTBOX_AGE_CRITICAL_SEC) {
      return this.finalizeRule(
        'OUTBOX_OLDEST_PENDING_AGE',
        'Oldest Pending Outbox Age',
        'CRITICAL',
        oldestAgeSeconds,
        HD5_THRESHOLDS.OUTBOX_AGE_WARNING_SEC,
        HD5_THRESHOLDS.OUTBOX_AGE_CRITICAL_SEC,
        'seconds',
        `Oldest pending outbox item has waited ${oldestAgeSeconds}s (>= ${HD5_THRESHOLDS.OUTBOX_AGE_CRITICAL_SEC}s).`,
        evaluatedAt,
      );
    }

    if (oldestAgeSeconds >= HD5_THRESHOLDS.OUTBOX_AGE_WARNING_SEC) {
      return this.finalizeRule(
        'OUTBOX_OLDEST_PENDING_AGE',
        'Oldest Pending Outbox Age',
        'WARNING',
        oldestAgeSeconds,
        HD5_THRESHOLDS.OUTBOX_AGE_WARNING_SEC,
        HD5_THRESHOLDS.OUTBOX_AGE_CRITICAL_SEC,
        'seconds',
        `Oldest pending outbox item has waited ${oldestAgeSeconds}s (>= ${HD5_THRESHOLDS.OUTBOX_AGE_WARNING_SEC}s).`,
        evaluatedAt,
      );
    }

    return this.finalizeRule(
      'OUTBOX_OLDEST_PENDING_AGE',
      'Oldest Pending Outbox Age',
      'HEALTHY',
      oldestAgeSeconds,
      HD5_THRESHOLDS.OUTBOX_AGE_WARNING_SEC,
      HD5_THRESHOLDS.OUTBOX_AGE_CRITICAL_SEC,
      'seconds',
      `Oldest pending outbox age is within SLA (${oldestAgeSeconds}s).`,
      evaluatedAt,
    );
  }

  private evaluatePushRetry(
    retryCount: number | null,
    evaluatedAt: string,
  ): EvaluatedAlert {
    if (retryCount === null) {
      return this.finalizeRule(
        'PUSH_RETRY_BACKLOG',
        'Push Delivery Retry Backlog',
        'UNKNOWN',
        null,
        HD5_THRESHOLDS.PUSH_RETRY_WARNING,
        HD5_THRESHOLDS.PUSH_RETRY_CRITICAL,
        'count',
        'Push RETRY count could not be determined from database telemetry.',
        evaluatedAt,
      );
    }

    if (retryCount >= HD5_THRESHOLDS.PUSH_RETRY_CRITICAL) {
      return this.finalizeRule(
        'PUSH_RETRY_BACKLOG',
        'Push Delivery Retry Backlog',
        'CRITICAL',
        retryCount,
        HD5_THRESHOLDS.PUSH_RETRY_WARNING,
        HD5_THRESHOLDS.PUSH_RETRY_CRITICAL,
        'count',
        `Push retry queue reached critical threshold (${retryCount} retrying deliveries).`,
        evaluatedAt,
      );
    }

    if (retryCount >= HD5_THRESHOLDS.PUSH_RETRY_WARNING) {
      return this.finalizeRule(
        'PUSH_RETRY_BACKLOG',
        'Push Delivery Retry Backlog',
        'WARNING',
        retryCount,
        HD5_THRESHOLDS.PUSH_RETRY_WARNING,
        HD5_THRESHOLDS.PUSH_RETRY_CRITICAL,
        'count',
        `Push retry queue reached warning threshold (${retryCount} retrying deliveries).`,
        evaluatedAt,
      );
    }

    return this.finalizeRule(
      'PUSH_RETRY_BACKLOG',
      'Push Delivery Retry Backlog',
      'HEALTHY',
      retryCount,
      HD5_THRESHOLDS.PUSH_RETRY_WARNING,
      HD5_THRESHOLDS.PUSH_RETRY_CRITICAL,
      'count',
      `Push retry queue is within normal bounds (${retryCount}).`,
      evaluatedAt,
    );
  }

  private evaluatePushFailed1h(
    failed1hCount: number | null,
    evaluatedAt: string,
  ): EvaluatedAlert {
    if (failed1hCount === null) {
      return this.finalizeRule(
        'PUSH_FAILED_1H_SPIKE',
        'Push Failures (Last 1 Hour)',
        'UNKNOWN',
        null,
        HD5_THRESHOLDS.PUSH_FAILED_1H_WARNING,
        HD5_THRESHOLDS.PUSH_FAILED_1H_CRITICAL,
        'count',
        'Push FAILED count in the last 1h could not be determined.',
        evaluatedAt,
      );
    }

    if (failed1hCount >= HD5_THRESHOLDS.PUSH_FAILED_1H_CRITICAL) {
      return this.finalizeRule(
        'PUSH_FAILED_1H_SPIKE',
        'Push Failures (Last 1 Hour)',
        'CRITICAL',
        failed1hCount,
        HD5_THRESHOLDS.PUSH_FAILED_1H_WARNING,
        HD5_THRESHOLDS.PUSH_FAILED_1H_CRITICAL,
        'count',
        `Push delivery failures in last 1h reached critical threshold (${failed1hCount}).`,
        evaluatedAt,
      );
    }

    if (failed1hCount >= HD5_THRESHOLDS.PUSH_FAILED_1H_WARNING) {
      return this.finalizeRule(
        'PUSH_FAILED_1H_SPIKE',
        'Push Failures (Last 1 Hour)',
        'WARNING',
        failed1hCount,
        HD5_THRESHOLDS.PUSH_FAILED_1H_WARNING,
        HD5_THRESHOLDS.PUSH_FAILED_1H_CRITICAL,
        'count',
        `Push delivery failures in last 1h reached warning threshold (${failed1hCount}).`,
        evaluatedAt,
      );
    }

    return this.finalizeRule(
      'PUSH_FAILED_1H_SPIKE',
      'Push Failures (Last 1 Hour)',
      'HEALTHY',
      failed1hCount,
      HD5_THRESHOLDS.PUSH_FAILED_1H_WARNING,
      HD5_THRESHOLDS.PUSH_FAILED_1H_CRITICAL,
      'count',
      `Push delivery failures in last 1h are within normal bounds (${failed1hCount}).`,
      evaluatedAt,
    );
  }

  private evaluateVapidAuth(
    vapidAuth401_403Count1h: number | null,
    consecutiveVapidAuthErrors: number | null,
    pushWorker: WorkerHealthSnapshot | null,
    evaluatedAt: string,
  ): EvaluatedAlert {
    // Only evaluate from verified structured signals (HTTP 401/403 status codes & processor auth counter)
    const dbCount =
      vapidAuth401_403Count1h !== null ? vapidAuth401_403Count1h : 0;
    const memCount =
      consecutiveVapidAuthErrors !== null ? consecutiveVapidAuthErrors : 0;
    const verifiedErrors = Math.max(dbCount, memCount);

    if (verifiedErrors >= HD5_THRESHOLDS.VAPID_AUTH_CRITICAL) {
      return this.finalizeRule(
        'VAPID_AUTH_ERROR',
        'VAPID Authentication Errors (HTTP 401/403)',
        'CRITICAL',
        verifiedErrors,
        HD5_THRESHOLDS.VAPID_AUTH_CRITICAL,
        HD5_THRESHOLDS.VAPID_AUTH_CRITICAL,
        'count',
        `Verified Web Push HTTP 401/403 VAPID authentication failures detected (${verifiedErrors}). Check VAPID key configuration immediately.`,
        evaluatedAt,
      );
    }

    if (pushWorker?.status === 'DISABLED') {
      return this.finalizeRule(
        'VAPID_AUTH_ERROR',
        'VAPID Authentication Errors (HTTP 401/403)',
        'DISABLED',
        0,
        HD5_THRESHOLDS.VAPID_AUTH_CRITICAL,
        HD5_THRESHOLDS.VAPID_AUTH_CRITICAL,
        'count',
        'Push worker is intentionally disabled; VAPID authentication monitoring suppressed.',
        evaluatedAt,
      );
    }

    if (pushWorker?.status === 'NOT_CONFIGURED') {
      return this.finalizeRule(
        'VAPID_AUTH_ERROR',
        'VAPID Authentication Errors (HTTP 401/403)',
        'NOT_CONFIGURED',
        null,
        HD5_THRESHOLDS.VAPID_AUTH_CRITICAL,
        HD5_THRESHOLDS.VAPID_AUTH_CRITICAL,
        'count',
        'Web Push VAPID credentials are not configured.',
        evaluatedAt,
      );
    }

    if (
      vapidAuth401_403Count1h === null &&
      consecutiveVapidAuthErrors === null
    ) {
      return this.finalizeRule(
        'VAPID_AUTH_ERROR',
        'VAPID Authentication Errors (HTTP 401/403)',
        'UNKNOWN',
        null,
        HD5_THRESHOLDS.VAPID_AUTH_CRITICAL,
        HD5_THRESHOLDS.VAPID_AUTH_CRITICAL,
        'count',
        'VAPID 401/403 telemetry is unavailable.',
        evaluatedAt,
      );
    }

    if (vapidAuth401_403Count1h === null) {
      return this.finalizeRule(
        'VAPID_AUTH_ERROR',
        'VAPID Authentication Errors (HTTP 401/403)',
        'UNKNOWN',
        null,
        HD5_THRESHOLDS.VAPID_AUTH_CRITICAL,
        HD5_THRESHOLDS.VAPID_AUTH_CRITICAL,
        'count',
        'Recent database VAPID 401/403 failure check failed.',
        evaluatedAt,
      );
    }

    return this.finalizeRule(
      'VAPID_AUTH_ERROR',
      'VAPID Authentication Errors (HTTP 401/403)',
      'HEALTHY',
      0,
      HD5_THRESHOLDS.VAPID_AUTH_CRITICAL,
      HD5_THRESHOLDS.VAPID_AUTH_CRITICAL,
      'count',
      'No unrecovered VAPID HTTP 401/403 errors observed.',
      evaluatedAt,
    );
  }

  private evaluateLoopWorker(
    code: 'WORKER_OUTBOX_HEALTH' | 'WORKER_PUSH_HEALTH',
    metricName: string,
    worker: WorkerHealthSnapshot | null,
    now: Date,
    evaluatedAt: string,
    defaultPollMs: number,
  ): EvaluatedAlert {
    if (!worker || worker.status === 'UNKNOWN') {
      return this.finalizeRule(
        code,
        metricName,
        'UNKNOWN',
        null,
        'stall / warning',
        '>= 3 consecutive failures / STOPPED',
        null,
        'Worker telemetry is unavailable or worker has not initialized yet.',
        evaluatedAt,
      );
    }

    if (worker.status === 'DISABLED') {
      return this.finalizeRule(
        code,
        metricName,
        'DISABLED',
        'DISABLED',
        'stall / warning',
        '>= 3 consecutive failures / STOPPED',
        null,
        `Worker is intentionally disabled (${worker.disabledReason ?? 'ENV_FLAG'}).`,
        evaluatedAt,
      );
    }

    if (worker.status === 'NOT_CONFIGURED') {
      return this.finalizeRule(
        code,
        metricName,
        'NOT_CONFIGURED',
        'NOT_CONFIGURED',
        'stall / warning',
        '>= 3 consecutive failures / STOPPED',
        null,
        `Worker cannot start because required configuration is missing (${worker.disabledReason ?? 'MISSING_VAPID_CONFIG'}).`,
        evaluatedAt,
      );
    }

    const pollIntervalMs = worker.pollIntervalMs ?? defaultPollMs;
    const stallThresholdMs = Math.max(
      HD5_THRESHOLDS.WORKER_MIN_STALL_MS,
      3 * pollIntervalMs,
    );
    const stallThresholdSec = Math.round(stallThresholdMs / 1000);

    if (worker.status === 'STOPPED') {
      return this.finalizeRule(
        code,
        metricName,
        'CRITICAL',
        'STOPPED',
        `>= ${stallThresholdSec}s without poll`,
        HD5_THRESHOLDS.WORKER_CONSECUTIVE_FAILURES_CRITICAL,
        null,
        'Enabled worker loop is STOPPED unexpectedly or shut down.',
        evaluatedAt,
      );
    }

    if (
      worker.consecutiveFailures >=
      HD5_THRESHOLDS.WORKER_CONSECUTIVE_FAILURES_CRITICAL
    ) {
      return this.finalizeRule(
        code,
        metricName,
        'CRITICAL',
        worker.consecutiveFailures,
        `>= ${stallThresholdSec}s without poll`,
        HD5_THRESHOLDS.WORKER_CONSECUTIVE_FAILURES_CRITICAL,
        'failures',
        `Worker hit ${worker.consecutiveFailures} consecutive failures (${worker.lastErrorCategory ?? 'WORKER_ERROR'}).`,
        evaluatedAt,
      );
    }

    // Liveness check uses lastPollAt (NOT lastRunAt/lastSuccessAt) so healthy idle workers do not false-alert.
    if (worker.lastPollAt !== null) {
      const pollAgeMs = now.getTime() - new Date(worker.lastPollAt).getTime();
      if (pollAgeMs >= stallThresholdMs) {
        const pollAgeSec = Math.max(0, Math.round(pollAgeMs / 1000));
        return this.finalizeRule(
          code,
          metricName,
          'WARNING',
          pollAgeSec,
          stallThresholdSec,
          HD5_THRESHOLDS.WORKER_CONSECUTIVE_FAILURES_CRITICAL,
          'seconds',
          `Worker poll appears stalled (${pollAgeSec}s since last poll >= ${stallThresholdSec}s threshold).`,
          evaluatedAt,
        );
      }
    } else if (worker.startedAt !== null) {
      const uptimeMs = now.getTime() - new Date(worker.startedAt).getTime();
      if (uptimeMs >= stallThresholdMs) {
        const uptimeSec = Math.max(0, Math.round(uptimeMs / 1000));
        return this.finalizeRule(
          code,
          metricName,
          'WARNING',
          uptimeSec,
          stallThresholdSec,
          HD5_THRESHOLDS.WORKER_CONSECUTIVE_FAILURES_CRITICAL,
          'seconds',
          `Worker started ${uptimeSec}s ago but has not completed a poll yet.`,
          evaluatedAt,
        );
      }
      return this.finalizeRule(
        code,
        metricName,
        'UNKNOWN',
        null,
        stallThresholdSec,
        HD5_THRESHOLDS.WORKER_CONSECUTIVE_FAILURES_CRITICAL,
        null,
        'Worker recently started and is awaiting its first poll cycle.',
        evaluatedAt,
      );
    } else {
      return this.finalizeRule(
        code,
        metricName,
        'UNKNOWN',
        null,
        stallThresholdSec,
        HD5_THRESHOLDS.WORKER_CONSECUTIVE_FAILURES_CRITICAL,
        null,
        'Worker has insufficient poll telemetry to determine health.',
        evaluatedAt,
      );
    }

    if (worker.status === 'DEGRADED' || worker.status === 'WARNING') {
      return this.finalizeRule(
        code,
        metricName,
        'WARNING',
        worker.consecutiveFailures,
        `>= ${stallThresholdSec}s without poll`,
        HD5_THRESHOLDS.WORKER_CONSECUTIVE_FAILURES_CRITICAL,
        'failures',
        `Worker reporting ${worker.status} (${worker.lastErrorCategory ?? 'WORKER_ERROR'}).`,
        evaluatedAt,
      );
    }

    return this.finalizeRule(
      code,
      metricName,
      'HEALTHY',
      0,
      `>= ${stallThresholdSec}s without poll`,
      HD5_THRESHOLDS.WORKER_CONSECUTIVE_FAILURES_CRITICAL,
      'failures',
      'Worker is polling normally with zero active failures.',
      evaluatedAt,
    );
  }

  private evaluateRetention(
    retentionWorker: WorkerHealthSnapshot | null,
    remainingBacklogAny: boolean | null,
    evaluatedAt: string,
  ): EvaluatedAlert {
    if (!retentionWorker || retentionWorker.status === 'UNKNOWN') {
      return this.finalizeRule(
        'RETENTION_BATCH_LIMIT',
        'Retention Cleanup & Batch Limit',
        'UNKNOWN',
        null,
        '1 BATCH_LIMIT_REACHED occurrence',
        '>= 2 hits or persistent backlog',
        'occurrences',
        'Retention worker telemetry is unavailable.',
        evaluatedAt,
      );
    }

    if (!retentionWorker.enabled || retentionWorker.status === 'DISABLED') {
      return this.finalizeRule(
        'RETENTION_BATCH_LIMIT',
        'Retention Cleanup & Batch Limit',
        'DISABLED',
        'DISABLED',
        '1 BATCH_LIMIT_REACHED occurrence',
        '>= 2 hits or persistent backlog',
        'occurrences',
        'Automated notification retention is intentionally disabled.',
        evaluatedAt,
      );
    }

    if (
      retentionWorker.status === 'STOPPED' ||
      retentionWorker.consecutiveFailures >=
        HD5_THRESHOLDS.WORKER_CONSECUTIVE_FAILURES_CRITICAL
    ) {
      return this.finalizeRule(
        'RETENTION_BATCH_LIMIT',
        'Retention Cleanup & Batch Limit',
        'CRITICAL',
        retentionWorker.status,
        '1 BATCH_LIMIT_REACHED occurrence',
        '>= 2 hits or persistent backlog',
        'occurrences',
        `Retention worker is ${retentionWorker.status} (${retentionWorker.consecutiveFailures} consecutive failures).`,
        evaluatedAt,
      );
    }

    const summary = retentionWorker.retention;
    if (!summary) {
      return this.finalizeRule(
        'RETENTION_BATCH_LIMIT',
        'Retention Cleanup & Batch Limit',
        'UNKNOWN',
        null,
        '1 BATCH_LIMIT_REACHED occurrence',
        '>= 2 hits or persistent backlog',
        'occurrences',
        'Retention execution summary is missing.',
        evaluatedAt,
      );
    }

    const hits =
      summary.consecutiveBatchLimitHits ?? (summary.batchLimitReached ? 1 : 0);

    if (
      hits >= HD5_THRESHOLDS.RETENTION_CONSECUTIVE_LIMIT_CRITICAL ||
      (summary.batchLimitReached === true && remainingBacklogAny === true)
    ) {
      return this.finalizeRule(
        'RETENTION_BATCH_LIMIT',
        'Retention Cleanup & Batch Limit',
        'CRITICAL',
        hits,
        1,
        HD5_THRESHOLDS.RETENTION_CONSECUTIVE_LIMIT_CRITICAL,
        'occurrences',
        'Retention hit batch limit repeatedly or eligible backlog still remains after cleanup.',
        evaluatedAt,
      );
    }

    if (
      summary.batchLimitReached === true ||
      summary.lastExecutionStatus === 'BATCH_LIMIT_REACHED' ||
      summary.lastExecutionStatus === 'FAILED' ||
      summary.lastExecutionStatus === 'SKIPPED_LOCKED' ||
      summary.lastExecutionStatus === 'LOCKED_MID_RUN'
    ) {
      return this.finalizeRule(
        'RETENTION_BATCH_LIMIT',
        'Retention Cleanup & Batch Limit',
        'WARNING',
        summary.lastExecutionStatus,
        '1 BATCH_LIMIT_REACHED occurrence',
        '>= 2 hits or persistent backlog',
        'occurrences',
        `Retention last run ended with ${summary.lastExecutionStatus}.`,
        evaluatedAt,
      );
    }

    if (summary.lastExecutionStatus === 'NEVER_RUN') {
      return this.finalizeRule(
        'RETENTION_BATCH_LIMIT',
        'Retention Cleanup & Batch Limit',
        'UNKNOWN',
        'NEVER_RUN',
        '1 BATCH_LIMIT_REACHED occurrence',
        '>= 2 hits or persistent backlog',
        'occurrences',
        'Retention is enabled but has not completed a scheduled run since boot.',
        evaluatedAt,
      );
    }

    if (remainingBacklogAny === null) {
      return this.finalizeRule(
        'RETENTION_BATCH_LIMIT',
        'Retention Cleanup & Batch Limit',
        'UNKNOWN',
        null,
        '1 BATCH_LIMIT_REACHED occurrence',
        '>= 2 hits or persistent backlog',
        'occurrences',
        'Retention backlog probe status is unavailable.',
        evaluatedAt,
      );
    }

    return this.finalizeRule(
      'RETENTION_BATCH_LIMIT',
      'Retention Cleanup & Batch Limit',
      'HEALTHY',
      0,
      '1 BATCH_LIMIT_REACHED occurrence',
      '>= 2 hits or persistent backlog',
      'occurrences',
      'Last retention run completed cleanly without hitting batch limits.',
      evaluatedAt,
    );
  }
}
