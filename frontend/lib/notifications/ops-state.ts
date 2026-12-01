import type {
  DeliveryStatus,
  OperationalEventSeverity,
  OpsAlertEvaluation,
  OpsAlertStatus,
  OpsDeliveryItem,
  OpsSummaryResponse,
  OutboxStatus,
  OverallHealthStatus,
  RetentionLastExecutionStatus,
  TelemetryStatus,
  WorkerDisabledReason,
  WorkerHealthSnapshot,
  WorkerHealthStatus,
  WorkerName,
} from './ops-types';

export const BUSINESS_TIMEZONE = 'America/New_York';

export type StatusTone =
  | 'healthy'
  | 'warning'
  | 'critical'
  | 'disabled'
  | 'unknown'
  | 'neutral';

export type OpsErrorKind =
  | 'unauthorized'
  | 'forbidden'
  | 'conflict'
  | 'rate_limited'
  | 'bad_request'
  | 'unavailable';

export interface ClassifiedOpsError {
  kind: OpsErrorKind;
  status: number | null;
  message: string;
}

export function classifyOpsError(err: unknown): ClassifiedOpsError {
  const status =
    typeof err === 'object' &&
    err !== null &&
    'status' in err &&
    typeof (err as { status: unknown }).status === 'number'
      ? (err as { status: number }).status
      : null;

  const rawMessage =
    err instanceof Error && err.message
      ? err.message
      : typeof err === 'string' && err
        ? err
        : '';

  if (status === 401) {
    return {
      kind: 'unauthorized',
      status,
      message: 'Your session has expired. Please log in again.',
    };
  }
  if (status === 403) {
    return {
      kind: 'forbidden',
      status,
      message: 'Super Admin access is required to view notification operations.',
    };
  }
  if (status === 409) {
    return {
      kind: 'conflict',
      status,
      message:
        rawMessage ||
        'This delivery record was already acknowledged or is no longer eligible.',
    };
  }
  if (status === 429) {
    return {
      kind: 'rate_limited',
      status,
      message: 'Telemetry rate limit reached. Wait a moment before refreshing.',
    };
  }
  if (status === 400 || status === 404) {
    return {
      kind: 'bad_request',
      status,
      message: rawMessage || 'The requested record could not be processed.',
    };
  }

  return {
    kind: 'unavailable',
    status,
    message:
      rawMessage || 'Notification operational telemetry is currently unavailable.',
  };
}

/**
 * Formats ISO timestamps in explicit America/New_York salon timezone.
 * Returns the explicit fallback label for null/undefined/empty values.
 */
export function formatOpsTimestamp(
  isoString?: string | null,
  fallback = 'Never',
): string {
  if (!isoString || typeof isoString !== 'string' || !isoString.trim()) {
    return fallback;
  }
  try {
    const date = new Date(isoString);
    if (Number.isNaN(date.getTime())) {
      return 'Invalid timestamp';
    }
    const formatted = date.toLocaleString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      timeZone: BUSINESS_TIMEZONE,
    });
    return `${formatted} (${BUSINESS_TIMEZONE})`;
  } catch {
    return 'Invalid timestamp';
  }
}

/**
 * Never coerces null or undefined operational counts to 0.
 */
export function formatNullableCount(
  value: number | null | undefined,
  unavailableLabel = 'Not available',
): string {
  if (typeof value === 'number' && !Number.isNaN(value)) {
    return String(value);
  }
  return unavailableLabel;
}

export function formatNullableSeconds(
  value: number | null | undefined,
  unavailableLabel = 'Not available',
): string {
  if (typeof value !== 'number' || Number.isNaN(value) || value < 0) {
    return unavailableLabel;
  }
  if (value < 60) return `${Math.round(value)}s`;
  const mins = Math.floor(value / 60);
  const secs = Math.round(value % 60);
  if (mins < 60) {
    return secs > 0 ? `${mins}m ${secs}s` : `${mins}m`;
  }
  const hours = Math.floor(mins / 60);
  const remMins = mins % 60;
  return remMins > 0 ? `${hours}h ${remMins}m` : `${hours}h`;
}

export function formatNullableMs(
  value: number | null | undefined,
  unavailableLabel = 'Not available',
): string {
  if (typeof value === 'number' && !Number.isNaN(value) && value >= 0) {
    return `${Math.round(value)} ms`;
  }
  return unavailableLabel;
}

export function getToneBadgeClasses(tone: StatusTone): string {
  switch (tone) {
    case 'healthy':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    case 'warning':
      return 'bg-amber-50 text-amber-800 border-amber-200';
    case 'critical':
      return 'bg-rose-50 text-rose-700 border-rose-200';
    case 'disabled':
      return 'bg-slate-100 text-slate-600 border-slate-200';
    case 'unknown':
      return 'bg-slate-100 text-slate-700 border-slate-300';
    case 'neutral':
    default:
      return 'bg-slate-50 text-slate-700 border-slate-200';
  }
}

export interface OverallHealthPresentation {
  status: OverallHealthStatus;
  label: string;
  tone: StatusTone;
  telemetryStatus: TelemetryStatus;
  telemetryLabel: string;
  telemetryTone: StatusTone;
  description: string;
}

export function getOverallHealthPresentation(
  summary: OpsSummaryResponse | null,
  summaryError: ClassifiedOpsError | null,
): OverallHealthPresentation {
  if (!summary) {
    return {
      status: 'UNKNOWN',
      label: 'UNKNOWN',
      tone: 'unknown',
      telemetryStatus: 'UNAVAILABLE',
      telemetryLabel: 'Telemetry Unavailable',
      telemetryTone: summaryError?.kind === 'forbidden' ? 'critical' : 'unknown',
      description:
        summaryError?.message ??
        'Notification operational summary is unavailable or still loading.',
    };
  }

  let tone: StatusTone = 'unknown';
  let description = 'Operational state requires review.';

  switch (summary.overallStatus) {
    case 'HEALTHY':
      tone = 'healthy';
      description = 'Notification pipeline and active workers are healthy.';
      break;
    case 'WARNING':
      tone = 'warning';
      description = 'Operational warnings detected. Review alert breakdown.';
      break;
    case 'CRITICAL':
      tone = 'critical';
      description = 'Critical operational conditions require operator attention.';
      break;
    case 'UNKNOWN':
    default:
      tone = 'unknown';
      description =
        'One or more telemetry probes or workers could not confirm healthy status.';
      break;
  }

  let telemetryLabel = 'Telemetry OK';
  let telemetryTone: StatusTone = 'healthy';
  if (summary.telemetryStatus === 'PARTIAL_UNAVAILABLE') {
    telemetryLabel = 'Telemetry Partial';
    telemetryTone = 'warning';
  } else if (summary.telemetryStatus === 'UNAVAILABLE') {
    telemetryLabel = 'Telemetry Unavailable';
    telemetryTone = 'critical';
  }

  return {
    status: summary.overallStatus,
    label: summary.overallStatus,
    tone,
    telemetryStatus: summary.telemetryStatus,
    telemetryLabel,
    telemetryTone,
    description,
  };
}

export function getWorkerDisplayName(workerName: WorkerName | string): string {
  switch (workerName) {
    case 'outbox':
      return 'Outbox Worker';
    case 'push':
      return 'Push Delivery Worker';
    case 'retention':
      return 'Retention Worker';
    default:
      return String(workerName);
  }
}

export function formatDisabledReason(
  reason: WorkerDisabledReason | null | undefined,
): string | null {
  switch (reason) {
    case 'ENV_FLAG':
      return 'Disabled by configuration flag';
    case 'TEST_ENV':
      return 'Disabled in test environment';
    case 'MISSING_VAPID_CONFIG':
      return 'VAPID keys are not configured';
    default:
      return null;
  }
}

export function getWorkerStatusPresentation(
  worker: WorkerHealthSnapshot | null | undefined,
): { status: WorkerHealthStatus; label: string; tone: StatusTone; note: string | null } {
  if (!worker) {
    return {
      status: 'UNKNOWN',
      label: 'UNKNOWN',
      tone: 'unknown',
      note: 'Worker health snapshot unavailable',
    };
  }

  const reasonNote = formatDisabledReason(worker.disabledReason);

  switch (worker.status) {
    case 'HEALTHY':
      return { status: 'HEALTHY', label: 'HEALTHY', tone: 'healthy', note: reasonNote };
    case 'WARNING':
      return { status: 'WARNING', label: 'WARNING', tone: 'warning', note: reasonNote };
    case 'DEGRADED':
      return { status: 'DEGRADED', label: 'DEGRADED', tone: 'critical', note: reasonNote };
    case 'DISABLED':
      return {
        status: 'DISABLED',
        label: 'DISABLED',
        tone: 'disabled',
        note: reasonNote ?? 'Worker disabled',
      };
    case 'NOT_CONFIGURED':
      return {
        status: 'NOT_CONFIGURED',
        label: 'NOT_CONFIGURED',
        tone: 'disabled',
        note: reasonNote ?? 'Not configured',
      };
    case 'STOPPED':
      return {
        status: 'STOPPED',
        label: 'STOPPED',
        tone: 'critical',
        note: reasonNote ?? 'Worker loop stopped',
      };
    case 'UNKNOWN':
    default:
      return {
        status: 'UNKNOWN',
        label: 'UNKNOWN',
        tone: 'unknown',
        note: reasonNote,
      };
  }
}

export function getAlertStatusPresentation(alert: OpsAlertEvaluation): {
  label: string;
  tone: StatusTone;
} {
  const statusMap: Record<OpsAlertStatus, { label: string; tone: StatusTone }> = {
    HEALTHY: { label: 'HEALTHY', tone: 'healthy' },
    WARNING: { label: 'WARNING', tone: 'warning' },
    CRITICAL: { label: 'CRITICAL', tone: 'critical' },
    DISABLED: { label: 'DISABLED', tone: 'disabled' },
    NOT_CONFIGURED: { label: 'NOT_CONFIGURED', tone: 'disabled' },
    UNKNOWN: { label: 'UNKNOWN', tone: 'unknown' },
  };
  return statusMap[alert.status] ?? { label: String(alert.status), tone: 'unknown' };
}

export function formatAlertObservedValue(alert: OpsAlertEvaluation): string {
  if (alert.observedValue === null || alert.observedValue === undefined) {
    return 'Not available';
  }
  if (alert.unit === 'seconds' && typeof alert.observedValue === 'number') {
    return formatNullableSeconds(alert.observedValue);
  }
  return String(alert.observedValue);
}

export function formatRetentionExecutionStatus(
  status: RetentionLastExecutionStatus | string | null | undefined,
): { label: string; tone: StatusTone } {
  switch (status) {
    case 'EXECUTED':
      return { label: 'Executed', tone: 'healthy' };
    case 'BATCH_LIMIT_REACHED':
      return { label: 'Batch Limit Reached', tone: 'warning' };
    case 'SKIPPED_LOCKED':
      return { label: 'Skipped (Advisory Lock Held)', tone: 'warning' };
    case 'LOCKED_MID_RUN':
      return { label: 'Locked Mid-Run', tone: 'warning' };
    case 'FAILED':
      return { label: 'Failed', tone: 'critical' };
    case 'NEVER_RUN':
      return { label: 'Never Run', tone: 'neutral' };
    default:
      return { label: 'Unknown', tone: 'unknown' };
  }
}

export function formatRetentionBacklogFlag(
  value: boolean | null | undefined,
): { label: string; tone: StatusTone } {
  if (value === true) {
    return { label: 'Backlog remaining', tone: 'warning' };
  }
  if (value === false) {
    return { label: 'No backlog remaining', tone: 'healthy' };
  }
  return { label: 'Unknown', tone: 'unknown' };
}

export function getOutboxStatusTone(status: OutboxStatus): StatusTone {
  switch (status) {
    case 'PROCESSED':
      return 'healthy';
    case 'CLAIMED':
      return 'neutral';
    case 'PENDING':
      return 'warning';
    case 'FAILED':
      return 'critical';
    default:
      return 'unknown';
  }
}

export function getDeliveryBadgePresentation(
  item: Pick<
    OpsDeliveryItem,
    'status' | 'isAmbiguous' | 'isAcknowledged' | 'failureClassification'
  >,
): { label: string; tone: StatusTone } {
  if (item.failureClassification === 'AMBIGUOUS_DELIVERY' || item.isAmbiguous) {
    if (item.isAcknowledged) {
      return { label: 'AMBIGUOUS (ACKNOWLEDGED)', tone: 'neutral' };
    }
    return { label: 'AMBIGUOUS DELIVERY', tone: 'critical' };
  }

  const statusToneMap: Record<DeliveryStatus, StatusTone> = {
    ACCEPTED: 'healthy',
    PENDING: 'neutral',
    CLAIMED: 'neutral',
    RETRY: 'warning',
    EXPIRED: 'disabled',
    CANCELLED: 'disabled',
    FAILED: 'critical',
  };

  return {
    label: item.status,
    tone: statusToneMap[item.status] ?? 'unknown',
  };
}

export function canAcknowledgeDelivery(item: OpsDeliveryItem): boolean {
  return (
    item.status === 'FAILED' &&
    item.isAmbiguous === true &&
    item.isAcknowledged === false
  );
}

export const ACK_REASON_MIN_LENGTH = 5;
export const ACK_REASON_MAX_LENGTH = 300;

export function validateAcknowledgeReason(reason: string): {
  valid: boolean;
  trimmed: string;
  length: number;
  error: string | null;
} {
  const trimmed = reason.trim();
  const length = trimmed.length;
  if (length < ACK_REASON_MIN_LENGTH) {
    return {
      valid: false,
      trimmed,
      length,
      error: `Please enter at least ${ACK_REASON_MIN_LENGTH} characters explaining your manual verification or handling notes.`,
    };
  }
  if (length > ACK_REASON_MAX_LENGTH) {
    return {
      valid: false,
      trimmed,
      length,
      error: `Reason must be ${ACK_REASON_MAX_LENGTH} characters or fewer.`,
    };
  }
  return {
    valid: true,
    trimmed,
    length,
    error: null,
  };
}

export function formatMaskedDeliveryTarget(item: OpsDeliveryItem): string {
  const host = item.endpointHost?.trim();
  const suffix = item.endpointSuffix?.trim();
  if (host && suffix) {
    return `${host} (...${suffix})`;
  }
  if (host) {
    return host;
  }
  if (suffix) {
    return `...${suffix}`;
  }
  return 'Masked endpoint unavailable';
}

export function getEventSeverityTone(severity: OperationalEventSeverity): StatusTone {
  switch (severity) {
    case 'ERROR':
      return 'critical';
    case 'WARN':
      return 'warning';
    case 'DEBUG':
    case 'INFO':
    default:
      return 'neutral';
  }
}

export function formatEventDetailsSummary(
  details: Record<string, unknown> | null | undefined,
): string | null {
  if (!details || typeof details !== 'object') {
    return null;
  }
  const entries = Object.entries(details).filter(
    ([, val]) => val !== null && val !== undefined && val !== '',
  );
  if (entries.length === 0) {
    return null;
  }
  return entries
    .map(([key, val]) => {
      if (typeof val === 'object') {
        return `${key}=${JSON.stringify(val)}`;
      }
      return `${key}=${String(val)}`;
    })
    .join(' • ');
}
