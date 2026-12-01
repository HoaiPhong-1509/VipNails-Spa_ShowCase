/**
 * Pure monitoring and backup state-selection helpers and formatters.
 * Used by MonitoringPage and directly tested by node:test runners.
 */

export interface BackupData {
  configured?: boolean;
  remoteConfigured?: boolean;
  remoteUploaded?: boolean;
  remoteVerified?: boolean;
  restoreTested?: boolean;
  status?: string;
  latestRunStatus?: string;
  latestRunAt?: string | null;
  lastSuccessAt?: string | null;
  lastFailureAt?: string | null;
  lastBackupType?: string | null;
  lastBackupSize?: number;
  freshness?: 'FRESH' | 'STALE' | 'MISSING' | 'INVALID';
  isStale?: boolean;
  isFresh?: boolean;
  ageSeconds?: number | null;
  error?: string | null;
  message?: string;
}

export type HeaderBadgeType =
  | 'unconfigured'
  | 'failed'
  | 'local_only'
  | 'not_run'
  | 'stale'
  | 'uploaded'
  | 'missing'
  | 'invalid';

export interface HeaderBadgeState {
  type: HeaderBadgeType;
  label: string;
  colorScheme: 'amber' | 'red' | 'emerald' | 'zinc';
  icon: 'AlertTriangle' | 'Clock' | 'CheckCircle' | 'Info';
}

export type LatestRunBadgeType =
  | 'failed'
  | 'uploaded'
  | 'local_only'
  | 'not_run';

export interface LatestRunBadgeState {
  type: LatestRunBadgeType;
  label: string;
  colorScheme: 'amber' | 'red' | 'emerald' | 'zinc';
  icon: 'AlertTriangle' | 'CheckCircle';
}

export type FreshnessBadgeType =
  | 'fresh'
  | 'stale'
  | 'invalid'
  | 'missing';

export interface FreshnessBadgeState {
  type: FreshnessBadgeType;
  label: string;
  colorScheme: 'emerald' | 'amber' | 'red' | 'zinc';
  icon: 'CheckCircle' | 'Clock' | 'AlertTriangle';
}

/**
 * Format an ISO timestamp string with explicit resolved or specified timezone.
 * Gracefully handles null, undefined, empty strings, and invalid dates.
 */
export function formatTimestamp(
  isoString?: string | null,
  timeZoneOverride?: string,
): string {
  if (!isoString || typeof isoString !== 'string' || !isoString.trim()) {
    return 'Never';
  }
  try {
    const date = new Date(isoString);
    if (isNaN(date.getTime())) return 'Invalid timestamp';
    const tz =
      timeZoneOverride ||
      (typeof Intl !== 'undefined' && Intl.DateTimeFormat
        ? Intl.DateTimeFormat().resolvedOptions().timeZone
        : 'Local') ||
      'Local';
    const localFormatted = date.toLocaleString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      timeZone: timeZoneOverride,
    });
    return `${localFormatted} (${tz})`;
  } catch {
    return 'Invalid timestamp';
  }
}

/**
 * Determine the Header State Badge based on strict precedence:
 * 1. Remote storage not configured -> "Remote Storage: Not Configured"
 * 2. Latest run failed -> "Remote Backup: Failed"
 * 3. Latest run is local-only -> "Latest Run: Local Dump Only"
 * 4. No latest run / unknown status -> "Remote Backup: Not Run"
 * 5. Latest run confirmed remote upload:
 *    - if last confirmed remote success is STALE -> "Remote Backup: Stale (>30h)"
 *    - if last confirmed remote success is INVALID -> "Remote Backup: Invalid Date"
 *    - if last confirmed remote success is MISSING -> "Remote Backup: Missing"
 *    - otherwise -> "Remote Backup: Uploaded (Unverified)" (or "Verified in Bucket" if remoteVerified is true)
 */
export function getBackupHeaderState(
  backup: BackupData | null | undefined,
): HeaderBadgeState {
  if (!backup) {
    return {
      type: 'not_run',
      label: 'Remote Backup: Not Run',
      colorScheme: 'zinc',
      icon: 'Info',
    };
  }

  const isRemoteConfigured = Boolean(backup.remoteConfigured);
  const isFailed =
    backup.status === 'FAILED' || backup.latestRunStatus === 'FAILED';
  const isLocalOnly =
    backup.status === 'LOCAL_ONLY' || backup.latestRunStatus === 'LOCAL_ONLY';
  const isRemoteUploaded = Boolean(backup.remoteUploaded) && !isFailed && !isLocalOnly;
  const isUnknownOrNone =
    !backup.latestRunStatus ||
    backup.latestRunStatus === 'NONE' ||
    backup.latestRunStatus === 'UNKNOWN' ||
    backup.status === 'UNKNOWN';

  // 1. Remote storage not configured
  if (!isRemoteConfigured) {
    return {
      type: 'unconfigured',
      label: 'Remote Storage: Not Configured',
      colorScheme: 'amber',
      icon: 'AlertTriangle',
    };
  }

  // 2. Latest run failed (Failure takes absolute precedence)
  if (isFailed) {
    return {
      type: 'failed',
      label: 'Remote Backup: Failed',
      colorScheme: 'red',
      icon: 'AlertTriangle',
    };
  }

  // 3. Latest run is local-only (Never claim upload success even if previous remote backup exists)
  if (isLocalOnly) {
    return {
      type: 'local_only',
      label: 'Latest Run: Local Dump Only',
      colorScheme: 'amber',
      icon: 'AlertTriangle',
    };
  }

  // 4. No latest run / unknown status / missing upload confirmation
  if (isUnknownOrNone && !isRemoteUploaded) {
    return {
      type: 'not_run',
      label: 'Remote Backup: Not Run',
      colorScheme: 'zinc',
      icon: 'Info',
    };
  }

  // 5. Confirmed remote upload evaluation with freshness guard
  if (isRemoteUploaded) {
    if (backup.freshness === 'STALE') {
      return {
        type: 'stale',
        label: 'Remote Backup: Stale (>30h)',
        colorScheme: 'amber',
        icon: 'Clock',
      };
    }
    if (backup.freshness === 'INVALID') {
      return {
        type: 'invalid',
        label: 'Remote Backup: Invalid Date',
        colorScheme: 'red',
        icon: 'AlertTriangle',
      };
    }
    if (backup.freshness === 'MISSING') {
      return {
        type: 'missing',
        label: 'Remote Backup: Missing',
        colorScheme: 'zinc',
        icon: 'AlertTriangle',
      };
    }
    return {
      type: 'uploaded',
      label: backup.remoteVerified
        ? 'Remote Backup: Verified in Bucket'
        : 'Remote Backup: Uploaded (Unverified)',
      colorScheme: 'emerald',
      icon: 'CheckCircle',
    };
  }

  // Fallback for legacy status without remote_uploaded: true
  if (backup.freshness === 'STALE') {
    return {
      type: 'stale',
      label: 'Remote Backup: Stale (>30h)',
      colorScheme: 'amber',
      icon: 'Clock',
    };
  }
  if (backup.freshness === 'INVALID') {
    return {
      type: 'invalid',
      label: 'Remote Backup: Invalid Date',
      colorScheme: 'red',
      icon: 'AlertTriangle',
    };
  }

  return {
    type: 'not_run',
    label: 'Remote Backup: Not Run',
    colorScheme: 'zinc',
    icon: 'Info',
  };
}

/**
 * Determine the Latest Run Execution Badge in Column 1:
 * Safe conflict resolution:
 * 1. Failure takes precedence over remoteUploaded (e.g. status: "FAILED" + remoteUploaded: true)
 * 2. Successful remote upload requires explicit remoteUploaded: true
 * 3. Local dump only
 * 4. Not run / unknown (conservative default)
 */
export function getLatestRunExecutionBadge(
  backup: BackupData | null | undefined,
): LatestRunBadgeState {
  if (!backup) {
    return {
      type: 'not_run',
      label: 'Not Run',
      colorScheme: 'zinc',
      icon: 'AlertTriangle',
    };
  }

  const isFailed =
    backup.status === 'FAILED' || backup.latestRunStatus === 'FAILED';
  const isLocalOnly =
    backup.status === 'LOCAL_ONLY' || backup.latestRunStatus === 'LOCAL_ONLY';
  const isRemoteUploaded =
    Boolean(backup.remoteUploaded) && !isFailed && !isLocalOnly;

  // 1. Failure takes precedence over remoteUploaded
  if (isFailed) {
    return {
      type: 'failed',
      label: 'Failed',
      colorScheme: 'red',
      icon: 'AlertTriangle',
    };
  }

  // 2. Confirmed successful remote upload
  if (isRemoteUploaded) {
    return {
      type: 'uploaded',
      label: 'Remote Upload Succeeded',
      colorScheme: 'emerald',
      icon: 'CheckCircle',
    };
  }

  // 3. Local dump only
  if (isLocalOnly) {
    return {
      type: 'local_only',
      label: 'Local Dump Only',
      colorScheme: 'amber',
      icon: 'AlertTriangle',
    };
  }

  // 4. Default: Not Run or Unknown
  return {
    type: 'not_run',
    label: 'Not Run',
    colorScheme: 'zinc',
    icon: 'AlertTriangle',
  };
}

/**
 * Determine the Freshness Badge in Column 2:
 * Strict semantics:
 * - FRESH -> Fresh (<30h)
 * - STALE -> Stale (>30h)
 * - INVALID -> Invalid Date
 * - MISSING / null -> Missing
 */
export function getFreshnessBadge(
  backup: BackupData | null | undefined,
): FreshnessBadgeState {
  if (!backup) {
    return {
      type: 'missing',
      label: 'Missing',
      colorScheme: 'zinc',
      icon: 'AlertTriangle',
    };
  }

  if (backup.freshness === 'FRESH' && backup.isFresh) {
    return {
      type: 'fresh',
      label: 'Fresh (<30h)',
      colorScheme: 'emerald',
      icon: 'CheckCircle',
    };
  }

  if (backup.freshness === 'STALE') {
    return {
      type: 'stale',
      label: 'Stale (>30h)',
      colorScheme: 'amber',
      icon: 'Clock',
    };
  }

  if (backup.freshness === 'INVALID') {
    return {
      type: 'invalid',
      label: 'Invalid Date',
      colorScheme: 'red',
      icon: 'AlertTriangle',
    };
  }

  return {
    type: 'missing',
    label: 'Missing',
    colorScheme: 'zinc',
    icon: 'AlertTriangle',
  };
}

export interface MonitoringCardResult<T> {
  data: T | null;
  error: string | null;
}

export interface MonitoringCardStates<H, R, B> {
  authError: string | null;
  health: MonitoringCardResult<H>;
  resources: MonitoringCardResult<R>;
  backup: MonitoringCardResult<B>;
}

/**
 * Resolves Promise.allSettled results into isolated monitoring card states.
 * Guarantees that failure in one endpoint does not zero out successful data from other endpoints.
 * Extracts authorization failures (401/403) to authError.
 */
export function resolveMonitoringCardStates<H, R, B>(
  healthResult: PromiseSettledResult<H>,
  resourcesResult: PromiseSettledResult<R>,
  backupResult: PromiseSettledResult<B>,
): MonitoringCardStates<H, R, B> {
  let authError: string | null = null;

  const extractError = (reason: unknown, fallback: string): string => {
    const maybeStatus =
      typeof reason === 'object' && reason !== null && 'status' in reason
        ? (reason as { status?: unknown }).status
        : undefined;
    if (maybeStatus === 401 || maybeStatus === 403) {
      authError =
        'You do not have permission to view this page. Super Admin access required.';
    }
    if (reason instanceof Error) {
      if (reason.message?.includes('403') || reason.message?.includes('401')) {
        authError =
          'You do not have permission to view this page. Super Admin access required.';
      }
      return reason.message || fallback;
    }
    if (typeof reason === 'string') {
      if (reason.includes('403') || reason.includes('401')) {
        authError =
          'You do not have permission to view this page. Super Admin access required.';
      }
      return reason;
    }
    return fallback;
  };

  const health: MonitoringCardResult<H> =
    healthResult.status === 'fulfilled'
      ? { data: healthResult.value, error: null }
      : {
          data: null,
          error: extractError(healthResult.reason, 'Failed to load health status'),
        };

  const resources: MonitoringCardResult<R> =
    resourcesResult.status === 'fulfilled'
      ? { data: resourcesResult.value, error: null }
      : {
          data: null,
          error: extractError(
            resourcesResult.reason,
            'Failed to load server resources',
          ),
        };

  const backup: MonitoringCardResult<B> =
    backupResult.status === 'fulfilled'
      ? { data: backupResult.value, error: null }
      : {
          data: null,
          error: extractError(backupResult.reason, 'Failed to load backup status'),
        };

  return {
    authError,
    health,
    resources,
    backup,
  };
}
