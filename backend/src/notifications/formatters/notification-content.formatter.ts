import { Injectable } from '@nestjs/common';
import { NotificationCategory } from '@prisma/client';
import { NOTIFICATION_EVENT_TYPES } from '../contracts/notification-events';

export interface FormattedNotificationContent {
  title: string;
  body: string;
  category: NotificationCategory;
  entityType: string | null;
  entityId: string | null;
  metadata: Record<string, unknown>;
}

const UUID_REGEX =
  /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

function toUuidOrNull(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return UUID_REGEX.test(trimmed) ? trimmed : null;
}

export function formatDateTimeInSalonTimezone(
  rawDateTime: unknown,
  timeZone: string = process.env.SALON_TIMEZONE || 'America/New_York',
): string {
  if (typeof rawDateTime !== 'string' || !rawDateTime.trim()) {
    return 'scheduled time';
  }
  const trimmed = rawDateTime.trim();
  if (trimmed.includes('T') || trimmed.endsWith('Z')) {
    const d = new Date(trimmed);
    if (!isNaN(d.getTime())) {
      try {
        return new Intl.DateTimeFormat('en-US', {
          timeZone,
          month: 'short',
          day: 'numeric',
          hour: 'numeric',
          minute: '2-digit',
          hour12: true,
        }).format(d);
      } catch {
        return trimmed;
      }
    }
  }
  return trimmed;
}

@Injectable()
export class NotificationContentFormatter {
  /**
   * Formats a raw notification event payload into human-readable title, body,
   * entity references, and metadata for in-app display and push delivery.
   */
  format(
    eventType: string,
    payload: Record<string, unknown>,
  ): FormattedNotificationContent {
    const asNumber = (val: unknown, fallback: number): number =>
      typeof val === 'number' && !Number.isNaN(val) ? val : fallback;
    const asString = (val: unknown, fallback: string): string =>
      typeof val === 'string' && val.length > 0 ? val : fallback;

    switch (eventType) {
      case NOTIFICATION_EVENT_TYPES.APPOINTMENT_CREATED: {
        const startAt = formatDateTimeInSalonTimezone(payload.startAt);
        const partySize = asNumber(payload.partySize, 1);
        const serviceCount = asNumber(payload.serviceCount, 1);

        const entityId = toUuidOrNull(payload.appointmentId);
        return {
          title: 'New Appointment Booked',
          body: `New appointment received for ${startAt} (${partySize} guest(s), ${serviceCount} service(s)). Open Appointments to view details.`,
          category: NotificationCategory.APPOINTMENT,
          entityType: 'APPOINTMENT',
          entityId,
          metadata: {
            url: '/admin/appointments',
            appointmentId: entityId,
          },
        };
      }

      case NOTIFICATION_EVENT_TYPES.APPOINTMENT_ADMIN_CREATED: {
        const startAt = formatDateTimeInSalonTimezone(payload.startAt);
        const partySize = asNumber(payload.partySize, 1);
        const serviceCount = asNumber(payload.serviceCount, 1);
        const entityId = toUuidOrNull(payload.appointmentId);

        return {
          title: 'Appointment Scheduled by Staff',
          body: `A staff-scheduled appointment for ${startAt} (${partySize} guest(s), ${serviceCount} service(s)) was created. Open Appointments to view details.`,
          category: NotificationCategory.APPOINTMENT,
          entityType: 'APPOINTMENT',
          entityId,
          metadata: {
            url: '/admin/appointments',
            appointmentId: entityId,
          },
        };
      }

      case NOTIFICATION_EVENT_TYPES.APPOINTMENT_CONFIRMED: {
        const startAt = formatDateTimeInSalonTimezone(payload.startAt);
        const entityId = toUuidOrNull(payload.appointmentId);

        return {
          title: 'Appointment Confirmed',
          body: `An appointment scheduled for ${startAt} has been confirmed. Open Appointments to view details.`,
          category: NotificationCategory.APPOINTMENT,
          entityType: 'APPOINTMENT',
          entityId,
          metadata: {
            url: '/admin/appointments',
            appointmentId: entityId,
          },
        };
      }

      case NOTIFICATION_EVENT_TYPES.APPOINTMENT_CANCELLED: {
        const startAt = formatDateTimeInSalonTimezone(payload.startAt);
        const entityId = toUuidOrNull(payload.appointmentId);

        return {
          title: 'Appointment Cancelled',
          body: `An appointment scheduled for ${startAt} has been cancelled. Open Appointments to view details.`,
          category: NotificationCategory.APPOINTMENT,
          entityType: 'APPOINTMENT',
          entityId,
          metadata: {
            url: '/admin/appointments',
            appointmentId: entityId,
          },
        };
      }

      case NOTIFICATION_EVENT_TYPES.SECURITY_ACCOUNT_LOCKED: {
        const failedAttempts = asNumber(payload.failedAttempts, 5);
        const entityId = toUuidOrNull(payload.adminUserId);

        return {
          title: 'Security Alert: Admin Account Locked',
          body: `An admin account has been temporarily locked due to ${failedAttempts} consecutive failed login attempts. Open Admin Users to review.`,
          category: NotificationCategory.SECURITY,
          entityType: 'ADMIN_USER',
          entityId,
          metadata: {
            url: '/admin/admin-users',
            adminUserId: entityId,
          },
        };
      }

      case NOTIFICATION_EVENT_TYPES.SECURITY_ADMIN_ROLE_CHANGED: {
        const previousRole = asString(payload.previousRole, 'unknown');
        const newRole = asString(payload.newRole, 'unknown');
        const entityId = toUuidOrNull(payload.targetAdminUserId);

        return {
          title: 'Security Alert: Admin Role Changed',
          body: `An admin account role was changed from ${previousRole} to ${newRole}. Open Admin Users to review.`,
          category: NotificationCategory.SECURITY,
          entityType: 'ADMIN_USER',
          entityId,
          metadata: {
            url: '/admin/admin-users',
            targetAdminUserId: entityId,
          },
        };
      }

      case NOTIFICATION_EVENT_TYPES.SECURITY_ADMIN_DEACTIVATED: {
        const entityId = toUuidOrNull(payload.targetAdminUserId);

        return {
          title: 'Security Alert: Admin Account Deactivated',
          body: 'An admin account has been deactivated. Open Admin Users to review.',
          category: NotificationCategory.SECURITY,
          entityType: 'ADMIN_USER',
          entityId,
          metadata: {
            url: '/admin/admin-users',
            targetAdminUserId: entityId,
          },
        };
      }

      case NOTIFICATION_EVENT_TYPES.SYSTEM_BACKUP_FAILED: {
        const backupRunId = asString(payload.backupRunId, 'unknown');

        return {
          title: 'System Alert: Backup Failed',
          body: `Automated database backup failed (Run ID: ${backupRunId}). Open System Monitoring to inspect logs.`,
          category: NotificationCategory.SYSTEM,
          entityType: 'SYSTEM_BACKUP',
          entityId: null,
          metadata: {
            url: '/admin/monitoring',
            backupRunId,
          },
        };
      }

      case NOTIFICATION_EVENT_TYPES.SYSTEM_BACKUP_VERIFY_FAILED: {
        const verifyRunId = asString(payload.verifyRunId, 'unknown');

        return {
          title: 'System Alert: Backup Verification Failed',
          body: `Remote backup verification failed (Run ID: ${verifyRunId}). Open System Monitoring to inspect logs.`,
          category: NotificationCategory.SYSTEM,
          entityType: 'SYSTEM_BACKUP',
          entityId: null,
          metadata: {
            url: '/admin/monitoring',
            verifyRunId,
          },
        };
      }

      default:
        throw new Error(
          `Unknown or unsupported notification event type: "${eventType}"`,
        );
    }
  }
}
