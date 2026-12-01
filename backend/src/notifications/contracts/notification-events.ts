import { NotificationCategory } from '@prisma/client';

export const NOTIFICATION_EVENT_TYPES = {
  APPOINTMENT_CREATED: 'APPOINTMENT_CREATED',
  APPOINTMENT_ADMIN_CREATED: 'APPOINTMENT_ADMIN_CREATED',
  APPOINTMENT_CONFIRMED: 'APPOINTMENT_CONFIRMED',
  APPOINTMENT_CANCELLED: 'APPOINTMENT_CANCELLED',
  SECURITY_ACCOUNT_LOCKED: 'SECURITY_ACCOUNT_LOCKED',
  SECURITY_ADMIN_ROLE_CHANGED: 'SECURITY_ADMIN_ROLE_CHANGED',
  SECURITY_ADMIN_DEACTIVATED: 'SECURITY_ADMIN_DEACTIVATED',
  SYSTEM_BACKUP_FAILED: 'SYSTEM_BACKUP_FAILED',
  SYSTEM_BACKUP_VERIFY_FAILED: 'SYSTEM_BACKUP_VERIFY_FAILED',
} as const;

export type NotificationEventType =
  (typeof NOTIFICATION_EVENT_TYPES)[keyof typeof NOTIFICATION_EVENT_TYPES];

export const EVENT_CATEGORY_MAP: Record<
  NotificationEventType,
  NotificationCategory
> = {
  [NOTIFICATION_EVENT_TYPES.APPOINTMENT_CREATED]:
    NotificationCategory.APPOINTMENT,
  [NOTIFICATION_EVENT_TYPES.APPOINTMENT_ADMIN_CREATED]:
    NotificationCategory.APPOINTMENT,
  [NOTIFICATION_EVENT_TYPES.APPOINTMENT_CONFIRMED]:
    NotificationCategory.APPOINTMENT,
  [NOTIFICATION_EVENT_TYPES.APPOINTMENT_CANCELLED]:
    NotificationCategory.APPOINTMENT,
  [NOTIFICATION_EVENT_TYPES.SECURITY_ACCOUNT_LOCKED]:
    NotificationCategory.SECURITY,
  [NOTIFICATION_EVENT_TYPES.SECURITY_ADMIN_ROLE_CHANGED]:
    NotificationCategory.SECURITY,
  [NOTIFICATION_EVENT_TYPES.SECURITY_ADMIN_DEACTIVATED]:
    NotificationCategory.SECURITY,
  [NOTIFICATION_EVENT_TYPES.SYSTEM_BACKUP_FAILED]: NotificationCategory.SYSTEM,
  [NOTIFICATION_EVENT_TYPES.SYSTEM_BACKUP_VERIFY_FAILED]:
    NotificationCategory.SYSTEM,
};

export const DIRECTLY_AFFECTED_SECURITY_EVENTS = [
  NOTIFICATION_EVENT_TYPES.SECURITY_ADMIN_ROLE_CHANGED,
  NOTIFICATION_EVENT_TYPES.SECURITY_ADMIN_DEACTIVATED,
  NOTIFICATION_EVENT_TYPES.SECURITY_ACCOUNT_LOCKED,
] as const;

export function isDirectlyAffectedSecurityEvent(eventType: string): boolean {
  return (DIRECTLY_AFFECTED_SECURITY_EVENTS as readonly string[]).includes(
    eventType,
  );
}

/**
 * Extracts the target admin user ID directly affected by a security account event, if any.
 */
export function extractDirectSecurityTargetAdminId(
  eventType: string,
  payload: Record<string, unknown>,
): string | null {
  if (!payload || typeof payload !== 'object') return null;
  let rawId: unknown = null;
  if (
    eventType === NOTIFICATION_EVENT_TYPES.SECURITY_ADMIN_ROLE_CHANGED ||
    eventType === NOTIFICATION_EVENT_TYPES.SECURITY_ADMIN_DEACTIVATED
  ) {
    rawId = payload.targetAdminUserId;
  } else if (eventType === NOTIFICATION_EVENT_TYPES.SECURITY_ACCOUNT_LOCKED) {
    rawId = payload.adminUserId;
  }
  return typeof rawId === 'string' && rawId.trim().length > 0
    ? rawId.trim()
    : null;
}

export interface BaseEventPayload {
  actorAdminId: string | null;
  occurredAt: string; // ISO-8601
}

export interface AppointmentCreatedPayload extends BaseEventPayload {
  appointmentId: string;
  customerName: string;
  startAt: string;
  endAt: string;
  partySize: number;
  serviceCount: number;
}

export interface AppointmentAdminCreatedPayload extends BaseEventPayload {
  appointmentId: string;
  customerName: string;
  startAt: string;
  endAt: string;
  partySize: number;
  serviceCount: number;
}

export interface AppointmentConfirmedPayload extends BaseEventPayload {
  appointmentId: string;
  customerName: string;
  startAt: string;
  status: string;
  updatedAt: string;
}

export interface AppointmentCancelledPayload extends BaseEventPayload {
  appointmentId: string;
  customerName: string;
  startAt: string;
  status: string;
  updatedAt: string;
}

export interface SecurityAccountLockedPayload extends BaseEventPayload {
  adminUserId: string;
  adminEmail: string;
  failedAttempts: number;
  lockedUntil: string;
}

export interface SecurityAdminRoleChangedPayload extends BaseEventPayload {
  targetAdminUserId: string;
  targetAdminEmail: string;
  previousRole: string;
  newRole: string;
  updatedAt: string;
}

export interface SecurityAdminDeactivatedPayload extends BaseEventPayload {
  targetAdminUserId: string;
  targetAdminEmail: string;
  updatedAt: string;
}

export interface SystemBackupFailedPayload extends BaseEventPayload {
  backupRunId: string;
  reason: string;
  details?: Record<string, unknown> | null;
}

export interface SystemBackupVerifyFailedPayload extends BaseEventPayload {
  verifyRunId: string;
  reason: string;
  details?: Record<string, unknown> | null;
}

export type EventPayloadMap = {
  [NOTIFICATION_EVENT_TYPES.APPOINTMENT_CREATED]: AppointmentCreatedPayload;
  [NOTIFICATION_EVENT_TYPES.APPOINTMENT_ADMIN_CREATED]: AppointmentAdminCreatedPayload;
  [NOTIFICATION_EVENT_TYPES.APPOINTMENT_CONFIRMED]: AppointmentConfirmedPayload;
  [NOTIFICATION_EVENT_TYPES.APPOINTMENT_CANCELLED]: AppointmentCancelledPayload;
  [NOTIFICATION_EVENT_TYPES.SECURITY_ACCOUNT_LOCKED]: SecurityAccountLockedPayload;
  [NOTIFICATION_EVENT_TYPES.SECURITY_ADMIN_ROLE_CHANGED]: SecurityAdminRoleChangedPayload;
  [NOTIFICATION_EVENT_TYPES.SECURITY_ADMIN_DEACTIVATED]: SecurityAdminDeactivatedPayload;
  [NOTIFICATION_EVENT_TYPES.SYSTEM_BACKUP_FAILED]: SystemBackupFailedPayload;
  [NOTIFICATION_EVENT_TYPES.SYSTEM_BACKUP_VERIFY_FAILED]: SystemBackupVerifyFailedPayload;
};

// ==========================================
// DEDUPLICATION KEY BUILDERS (PURE FUNCTIONS)
// ==========================================

function validateNonEmptyString(value: unknown, fieldName: string): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new Error(`Invalid ${fieldName}: must be a non-empty string`);
  }
  return value.trim();
}

function normalizeTimestampMs(value: unknown, fieldName: string): number {
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || value <= 0) {
      throw new Error(
        `Invalid ${fieldName}: must be a positive finite timestamp in milliseconds`,
      );
    }
    return Math.floor(value);
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed.length === 0) {
      throw new Error(
        `Invalid ${fieldName}: timestamp string must not be empty`,
      );
    }
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      // Attempt ISO date parsing
      const date = new Date(trimmed);
      const time = date.getTime();
      if (!Number.isFinite(time) || time <= 0) {
        throw new Error(
          `Invalid ${fieldName}: could not parse valid timestamp from string "${trimmed}"`,
        );
      }
      return time;
    }
    return Math.floor(parsed);
  }
  if (value instanceof Date) {
    const time = value.getTime();
    if (!Number.isFinite(time) || time <= 0) {
      throw new Error(`Invalid ${fieldName}: Date object is invalid`);
    }
    return time;
  }
  throw new Error(`Invalid ${fieldName}: expected number, string, or Date`);
}

/**
 * APPOINTMENT_CREATED -> appt:created:<appointmentId>
 */
export function buildAppointmentCreatedKey(appointmentId: string): string {
  const id = validateNonEmptyString(appointmentId, 'appointmentId');
  return `appt:created:${id}`;
}

/**
 * APPOINTMENT_ADMIN_CREATED -> appt:admin_created:<appointmentId>
 */
export function buildAppointmentAdminCreatedKey(appointmentId: string): string {
  const id = validateNonEmptyString(appointmentId, 'appointmentId');
  return `appt:admin_created:${id}`;
}

/**
 * APPOINTMENT_CONFIRMED -> appt:confirmed:<appointmentId>:<updatedAtMs>
 */
export function buildAppointmentConfirmedKey(
  appointmentId: string,
  updatedAtMs: number | string | Date,
): string {
  const id = validateNonEmptyString(appointmentId, 'appointmentId');
  const ms = normalizeTimestampMs(updatedAtMs, 'updatedAtMs');
  return `appt:confirmed:${id}:${ms}`;
}

/**
 * APPOINTMENT_CANCELLED -> appt:cancelled:<appointmentId>:<updatedAtMs>
 */
export function buildAppointmentCancelledKey(
  appointmentId: string,
  updatedAtMs: number | string | Date,
): string {
  const id = validateNonEmptyString(appointmentId, 'appointmentId');
  const ms = normalizeTimestampMs(updatedAtMs, 'updatedAtMs');
  return `appt:cancelled:${id}:${ms}`;
}

/**
 * SECURITY_ACCOUNT_LOCKED -> sec:account_locked:<adminUserId>:<lockedUntilMs>
 */
export function buildSecurityAccountLockedKey(
  adminUserId: string,
  lockedUntilMs: number | string | Date,
): string {
  const id = validateNonEmptyString(adminUserId, 'adminUserId');
  const ms = normalizeTimestampMs(lockedUntilMs, 'lockedUntilMs');
  return `sec:account_locked:${id}:${ms}`;
}

/**
 * SECURITY_ADMIN_ROLE_CHANGED -> sec:role_changed:<adminUserId>:<fromRole>:<toRole>:<updatedAtMs>
 */
export function buildSecurityAdminRoleChangedKey(
  adminUserId: string,
  fromRole: string,
  toRole: string,
  updatedAtMs: number | string | Date,
): string {
  const id = validateNonEmptyString(adminUserId, 'adminUserId');
  const from = validateNonEmptyString(fromRole, 'fromRole');
  const to = validateNonEmptyString(toRole, 'toRole');
  const ms = normalizeTimestampMs(updatedAtMs, 'updatedAtMs');
  return `sec:role_changed:${id}:${from}:${to}:${ms}`;
}

/**
 * SECURITY_ADMIN_DEACTIVATED -> sec:deactivated:<adminUserId>:<updatedAtMs>
 */
export function buildSecurityAdminDeactivatedKey(
  adminUserId: string,
  updatedAtMs: number | string | Date,
): string {
  const id = validateNonEmptyString(adminUserId, 'adminUserId');
  const ms = normalizeTimestampMs(updatedAtMs, 'updatedAtMs');
  return `sec:deactivated:${id}:${ms}`;
}

/**
 * SYSTEM_BACKUP_FAILED -> sys:backup_failed:<backupRunId>
 */
export function buildSystemBackupFailedKey(backupRunId: string): string {
  const id = validateNonEmptyString(backupRunId, 'backupRunId');
  return `sys:backup_failed:${id}`;
}

/**
 * SYSTEM_BACKUP_VERIFY_FAILED -> sys:backup_verify_failed:<verifyRunId>
 */
export function buildSystemBackupVerifyFailedKey(verifyRunId: string): string {
  const id = validateNonEmptyString(verifyRunId, 'verifyRunId');
  return `sys:backup_verify_failed:${id}`;
}
