export type OverallHealthStatus =
  | 'HEALTHY'
  | 'WARNING'
  | 'CRITICAL'
  | 'UNKNOWN';

export type TelemetryStatus = 'OK' | 'PARTIAL_UNAVAILABLE' | 'UNAVAILABLE';

export type WorkerName = 'outbox' | 'push' | 'retention';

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
  | 'MISSING_VAPID_CONFIG';

export type OpsAlertCode =
  | 'OUTBOX_PENDING_BACKLOG'
  | 'OUTBOX_OLDEST_PENDING_AGE'
  | 'PUSH_RETRY_BACKLOG'
  | 'PUSH_FAILED_1H_SPIKE'
  | 'VAPID_AUTH_ERROR'
  | 'WORKER_OUTBOX_HEALTH'
  | 'WORKER_PUSH_HEALTH'
  | 'RETENTION_BATCH_LIMIT';

export type OpsAlertStatus =
  | 'HEALTHY'
  | 'WARNING'
  | 'CRITICAL'
  | 'DISABLED'
  | 'NOT_CONFIGURED'
  | 'UNKNOWN';

export type OpsAlertSeverity = 'NONE' | 'WARNING' | 'CRITICAL';

export interface OpsAlertEvaluation {
  code: OpsAlertCode;
  metricName: string;
  status: OpsAlertStatus;
  severity: OpsAlertSeverity;
  active: boolean;
  observedValue: number | string | boolean | null;
  warningThreshold: number | string | null;
  criticalThreshold: number | string | null;
  unit: 'count' | 'seconds' | 'failures' | 'occurrences' | null;
  message: string;
  evaluatedAt: string;
  triggeredAt: string | null;
}

export type RetentionLastExecutionStatus =
  | 'EXECUTED'
  | 'SKIPPED_LOCKED'
  | 'LOCKED_MID_RUN'
  | 'BATCH_LIMIT_REACHED'
  | 'FAILED'
  | 'NEVER_RUN';

export interface RetentionDeletedCounts {
  outbox: number;
  deliveries: number;
  notifications: number;
  subscriptions: number;
}

export interface RetentionWorkerDetails {
  lastScheduledRunAt: string | null;
  lastScheduledBusinessDate: string | null;
  lastStartedAt: string | null;
  lastCompletedAt: string | null;
  lastExecutionStatus: RetentionLastExecutionStatus;
  lastDeletedCounts: RetentionDeletedCounts | null;
  lastBatchCount: number | null;
  batchLimitReached: boolean | null;
  consecutiveBatchLimitHits?: number;
  remainingBacklog: boolean | null;
  timezone: string;
  scheduleTime: string;
  nextRunAtUtc: string | null;
}

export interface WorkerLastBatchCounts {
  claimed: number;
  succeeded: number;
  failed: number;
  retried?: number;
  expired?: number;
  cancelled?: number;
}

export interface WorkerHealthSnapshot {
  workerName: WorkerName;
  enabled: boolean;
  running: boolean;
  status: WorkerHealthStatus;
  disabledReason: WorkerDisabledReason | null;
  lastPollAt: string | null;
  lastRunAt: string | null;
  lastSuccessAt: string | null;
  lastErrorAt: string | null;
  lastErrorCategory: string | null;
  lastErrorCode: string | null;
  consecutiveFailures: number;
  lastDurationMs: number | null;
  currentBacklog: number | null;
  startedAt: string | null;
  stoppedAt: string | null;
  updatedAt: string;
  isRunning: boolean;
  isShuttingDown: boolean;
  pollIntervalMs?: number | null;
  lastBatchCounts?: WorkerLastBatchCounts | null;
  retention?: RetentionWorkerDetails | null;
}

export type OutboxStatus = 'PENDING' | 'CLAIMED' | 'PROCESSED' | 'FAILED';

export type DeliveryStatus =
  | 'PENDING'
  | 'CLAIMED'
  | 'RETRY'
  | 'ACCEPTED'
  | 'FAILED'
  | 'EXPIRED'
  | 'CANCELLED';

export type FailureClassification = 'NONE' | 'FAILED' | 'AMBIGUOUS_DELIVERY';

export interface OpsSummaryResponse {
  overallStatus: OverallHealthStatus;
  telemetryStatus: TelemetryStatus;
  evaluatedAt: string;
  alerts: OpsAlertEvaluation[];
  alertCounts: {
    critical: number;
    warning: number;
    healthy: number;
    unknown: number;
    disabled: number;
    notConfigured: number;
  };
  queues: {
    outbox: {
      counts: Record<OutboxStatus, number> | null;
      retryingPending: number | null;
      expiredClaimedLeases: number | null;
      oldestPendingAgeSeconds: number | null;
    };
    deliveries: {
      counts: Record<DeliveryStatus, number> | null;
      failedLast1h: number | null;
      expiredClaimedLeases: number | null;
      ambiguousUnacknowledged: number | null;
    };
  };
  subscriptions: Record<'ACTIVE' | 'REVOKED' | 'EXPIRED', number> | null;
  vapid: {
    configured: boolean;
    hasPublicKey: boolean;
    consecutiveAuthErrors: number | null;
    authErrors1h: number | null;
    recentAuthFailureActive: boolean;
  };
  smtp: {
    configured: boolean;
  };
  workers: {
    outbox: WorkerHealthSnapshot;
    push: WorkerHealthSnapshot;
    retention: WorkerHealthSnapshot;
  };
}

export interface OpsWorkersResponse {
  evaluatedAt: string;
  workers: {
    outbox: WorkerHealthSnapshot;
    push: WorkerHealthSnapshot;
    retention: WorkerHealthSnapshot;
  };
}

export interface OpsOutboxItem {
  id: string;
  eventType: string;
  category: string;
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

export interface OpsOutboxResponse {
  items: OpsOutboxItem[];
  pagination: {
    limit: number;
    sortOrder: 'asc' | 'desc';
    nextCursor: string | null;
    hasMore: boolean;
  };
  summary: {
    counts: Record<OutboxStatus, number> & {
      retryingPending: number;
      expiredClaimedLeases: number;
    };
    oldestPendingAt: string | null;
    oldestPendingAgeSeconds: number | null;
  };
  evaluatedAt: string;
}

export interface ListOpsOutboxParams {
  cursor?: string;
  limit?: number;
  status?: OutboxStatus;
  expiredLeaseOnly?: boolean;
  retryingOnly?: boolean;
  eventType?: string;
  sortOrder?: 'asc' | 'desc';
}

export interface OpsDeliveryItem {
  id: string;
  notificationId: string;
  eventType: string;
  category: string;
  status: DeliveryStatus;
  isAmbiguous: boolean;
  isAcknowledged: boolean;
  failureClassification: FailureClassification;
  leaseExpired: boolean;
  attemptCount: number;
  maxAttempts: number;
  responseStatusCode: number | null;
  errorCategory: string | null;
  sanitizedError: string | null;
  subscriptionStatus: 'ACTIVE' | 'REVOKED' | 'EXPIRED' | null;
  deviceLabel: string | null;
  endpointHost: string | null;
  endpointSuffix: string | null;
  recipientRole: string | null;
  createdAt: string;
  lastAttemptAt: string | null;
  nextAttemptAt: string | null;
  claimExpiresAt: string | null;
  finalizedAt: string | null;
}

export interface OpsDeliveriesResponse {
  items: OpsDeliveryItem[];
  pagination: {
    limit: number;
    sortOrder: 'asc' | 'desc';
    nextCursor: string | null;
    hasMore: boolean;
  };
  summary: {
    counts: Record<DeliveryStatus, number> & {
      standardFailed: number;
      ambiguousFailed: number;
      ambiguousUnacknowledged: number;
      failedLast1h: number;
      expiredClaimedLeases: number;
    };
  };
  evaluatedAt: string;
}

export interface ListOpsDeliveriesParams {
  cursor?: string;
  limit?: number;
  status?: DeliveryStatus;
  ambiguousOnly?: boolean;
  unacknowledgedAmbiguousOnly?: boolean;
  failedType?: 'STANDARD' | 'AMBIGUOUS';
  eventType?: string;
  sortOrder?: 'asc' | 'desc';
}

export type OperationalEventSeverity = 'DEBUG' | 'INFO' | 'WARN' | 'ERROR';

export interface OperationalEventRecord {
  id: string;
  event: string;
  severity: OperationalEventSeverity;
  workerName: WorkerName | string;
  correlationId: string | null;
  timestamp: string;
  durationMs: number | null;
  claimedCount: number | null;
  succeededCount: number | null;
  failedCount: number | null;
  errorCategory: string | null;
  errorCode: string | null;
  targetId: string | null;
  details: Record<string, unknown> | null;
}

export interface OpsEventsResponse {
  events: OperationalEventRecord[];
  limit: number;
  filteredCount: number;
  capacity: number;
  currentCount: number;
  totalRecordedSinceBoot: number;
  persistence: 'IN_MEMORY_SINCE_BOOT' | string;
}

export interface ListOpsEventsParams {
  limit?: number;
  workerName?: WorkerName;
  severity?: OperationalEventSeverity;
}

export interface OpsRetentionResponse {
  enabled: boolean;
  state: string;
  disabledReason: WorkerDisabledReason | null;
  timezone: string;
  scheduleTime: string;
  nextRunAtUtc: string;
  nextRunAtLocal: string;
  windowsDays: {
    notification: number;
    outboxProcessed: number;
    outboxFailed: number;
    delivery: number;
    subscription: number;
  };
  worker: WorkerHealthSnapshot;
  execution: RetentionWorkerDetails | null;
  remainingBacklog: {
    outbox: boolean | null;
    deliveries: boolean | null;
    notifications: boolean | null;
    subscriptions: boolean | null;
    anyEligibleBacklog: boolean | null;
    probeStatus: TelemetryStatus;
    backlogStatus: 'NO_ELIGIBLE_BACKLOG' | 'BACKLOG_PRESENT' | 'UNKNOWN';
  };
  evaluatedAt: string;
}

export interface OpsAcknowledgeDeliveryResponse {
  id: string;
  notificationId: string;
  status: 'FAILED';
  isAmbiguous: true;
  isAcknowledged: true;
  failureClassification: 'AMBIGUOUS_DELIVERY';
  errorCategory: string | null;
  sanitizedError: string | null;
  attemptCount: number;
  responseStatusCode: number | null;
  finalizedAt: string | null;
  acknowledgedAt: string;
  correlationId: string | null;
  outcome: 'ACKNOWLEDGED_NO_RESEND';
}
