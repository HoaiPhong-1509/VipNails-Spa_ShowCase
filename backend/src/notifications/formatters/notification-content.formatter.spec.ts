import { NotificationCategory } from '@prisma/client';
import { NotificationContentFormatter } from './notification-content.formatter';
import { NOTIFICATION_EVENT_TYPES } from '../contracts/notification-events';

describe('NotificationContentFormatter', () => {
  let formatter: NotificationContentFormatter;

  beforeEach(() => {
    formatter = new NotificationContentFormatter();
  });

  it('formats APPOINTMENT_CREATED without customer PII while preserving time, counts, entityId, and URL', () => {
    const validUuid = '11111111-1111-4000-8000-000000000001';
    const content = formatter.format(
      NOTIFICATION_EVENT_TYPES.APPOINTMENT_CREATED,
      {
        appointmentId: validUuid,
        customerName: 'Sarah Jenkins',
        customerPhone: '555-867-5309',
        customerEmail: 'sarah@example.com',
        notes: 'VIP gate code 1234',
        startAt: '2026-11-25 10:00 AM',
        partySize: 2,
        serviceCount: 3,
      },
    );

    expect(content.title).toBe('New Appointment Booked');
    expect(content.body).toBe(
      'New appointment received for 2026-11-25 10:00 AM (2 guest(s), 3 service(s)). Open Appointments to view details.',
    );
    expect(content.body).not.toContain('Sarah Jenkins');
    expect(content.body).not.toContain('555-867-5309');
    expect(content.body).not.toContain('sarah@example.com');
    expect(content.body).not.toContain('VIP gate code');
    expect(content.category).toBe(NotificationCategory.APPOINTMENT);
    expect(content.entityType).toBe('APPOINTMENT');
    expect(content.entityId).toBe(validUuid);
    expect(content.metadata).toEqual({
      url: '/admin/appointments',
      appointmentId: validUuid,
    });
  });

  it('formats APPOINTMENT_ADMIN_CREATED without customer PII', () => {
    const validUuid = '22222222-2222-4000-8000-000000000002';
    const content = formatter.format(
      NOTIFICATION_EVENT_TYPES.APPOINTMENT_ADMIN_CREATED,
      {
        appointmentId: validUuid,
        customerName: 'Michael Scott',
        startAt: '2026-11-25 02:00 PM',
        partySize: 1,
        serviceCount: 1,
      },
    );

    expect(content.title).toBe('Appointment Scheduled by Staff');
    expect(content.body).toBe(
      'A staff-scheduled appointment for 2026-11-25 02:00 PM (1 guest(s), 1 service(s)) was created. Open Appointments to view details.',
    );
    expect(content.body).not.toContain('Michael Scott');
    expect(content.category).toBe(NotificationCategory.APPOINTMENT);
    expect(content.entityId).toBe(validUuid);
  });

  it('formats APPOINTMENT_CONFIRMED without customer PII', () => {
    const validUuid = '33333333-3333-4000-8000-000000000003';
    const content = formatter.format(
      NOTIFICATION_EVENT_TYPES.APPOINTMENT_CONFIRMED,
      {
        appointmentId: validUuid,
        customerName: 'Pam Beesly',
        startAt: '2026-11-25 03:00 PM',
      },
    );

    expect(content.title).toBe('Appointment Confirmed');
    expect(content.body).toBe(
      'An appointment scheduled for 2026-11-25 03:00 PM has been confirmed. Open Appointments to view details.',
    );
    expect(content.body).not.toContain('Pam Beesly');
    expect(content.entityId).toBe(validUuid);
  });

  it('formats APPOINTMENT_CANCELLED without customer PII', () => {
    const validUuid = '44444444-4444-4000-8000-000000000004';
    const content = formatter.format(
      NOTIFICATION_EVENT_TYPES.APPOINTMENT_CANCELLED,
      {
        appointmentId: validUuid,
        customerName: 'Jim Halpert',
        startAt: '2026-11-25 04:00 PM',
      },
    );

    expect(content.title).toBe('Appointment Cancelled');
    expect(content.body).toBe(
      'An appointment scheduled for 2026-11-25 04:00 PM has been cancelled. Open Appointments to view details.',
    );
    expect(content.body).not.toContain('Jim Halpert');
    expect(content.entityId).toBe(validUuid);
  });

  it('formats SECURITY_ACCOUNT_LOCKED without adminEmail while preserving entityId and URL', () => {
    const validUuid = '55555555-5555-4000-8000-000000000005';
    const content = formatter.format(
      NOTIFICATION_EVENT_TYPES.SECURITY_ACCOUNT_LOCKED,
      {
        adminUserId: validUuid,
        adminEmail: 'badactor@example.com',
        lockedUntil: '2026-11-24T15:30:00Z',
        failedAttempts: 5,
      },
    );

    expect(content.title).toBe('Security Alert: Admin Account Locked');
    expect(content.body).toBe(
      'An admin account has been temporarily locked due to 5 consecutive failed login attempts. Open Admin Users to review.',
    );
    expect(content.body).not.toContain('badactor@example.com');
    expect(content.category).toBe(NotificationCategory.SECURITY);
    expect(content.entityType).toBe('ADMIN_USER');
    expect(content.entityId).toBe(validUuid);
    expect(content.metadata).toEqual({
      url: '/admin/admin-users',
      adminUserId: validUuid,
    });
  });

  it('formats SECURITY_ADMIN_ROLE_CHANGED without targetAdminEmail', () => {
    const validUuid = '66666666-6666-4000-8000-000000000006';
    const content = formatter.format(
      NOTIFICATION_EVENT_TYPES.SECURITY_ADMIN_ROLE_CHANGED,
      {
        targetAdminUserId: validUuid,
        targetAdminEmail: 'staff@example.com',
        previousRole: 'ADMIN',
        newRole: 'SUPER_ADMIN',
      },
    );

    expect(content.title).toBe('Security Alert: Admin Role Changed');
    expect(content.body).toBe(
      'An admin account role was changed from ADMIN to SUPER_ADMIN. Open Admin Users to review.',
    );
    expect(content.body).not.toContain('staff@example.com');
    expect(content.category).toBe(NotificationCategory.SECURITY);
    expect(content.entityId).toBe(validUuid);
  });

  it('formats SECURITY_ADMIN_DEACTIVATED without targetAdminEmail', () => {
    const validUuid = '77777777-7777-4000-8000-000000000007';
    const content = formatter.format(
      NOTIFICATION_EVENT_TYPES.SECURITY_ADMIN_DEACTIVATED,
      {
        targetAdminUserId: validUuid,
        targetAdminEmail: 'departed@example.com',
      },
    );

    expect(content.title).toBe('Security Alert: Admin Account Deactivated');
    expect(content.body).toBe(
      'An admin account has been deactivated. Open Admin Users to review.',
    );
    expect(content.body).not.toContain('departed@example.com');
    expect(content.category).toBe(NotificationCategory.SECURITY);
    expect(content.entityId).toBe(validUuid);
  });

  it('formats SYSTEM_BACKUP_FAILED without exposing raw reason string', () => {
    const content = formatter.format(
      NOTIFICATION_EVENT_TYPES.SYSTEM_BACKUP_FAILED,
      {
        backupRunId: 'backup-run-99',
        reason: 'postgres://secret-host/db Disk full error',
      },
    );

    expect(content.title).toBe('System Alert: Backup Failed');
    expect(content.body).toBe(
      'Automated database backup failed (Run ID: backup-run-99). Open System Monitoring to inspect logs.',
    );
    expect(content.body).not.toContain('Disk full error');
    expect(content.body).not.toContain('postgres://');
    expect(content.category).toBe(NotificationCategory.SYSTEM);
    expect(content.entityType).toBe('SYSTEM_BACKUP');
    expect(content.entityId).toBeNull();
  });

  it('formats SYSTEM_BACKUP_VERIFY_FAILED without exposing raw reason string', () => {
    const content = formatter.format(
      NOTIFICATION_EVENT_TYPES.SYSTEM_BACKUP_VERIFY_FAILED,
      {
        verifyRunId: 'verify-run-101',
        reason: 'SHA-256 checksum mismatch at /private/key/path',
      },
    );

    expect(content.title).toBe('System Alert: Backup Verification Failed');
    expect(content.body).toBe(
      'Remote backup verification failed (Run ID: verify-run-101). Open System Monitoring to inspect logs.',
    );
    expect(content.body).not.toContain('SHA-256 checksum mismatch');
    expect(content.body).not.toContain('/private/key/path');
    expect(content.category).toBe(NotificationCategory.SYSTEM);
    expect(content.entityType).toBe('SYSTEM_BACKUP');
    expect(content.entityId).toBeNull();
  });

  it('formats ISO startAt string using SALON_TIMEZONE (P1-5)', () => {
    // 2026-11-25T15:00:00.000Z in America/New_York (UTC-5) is 10:00 AM
    const content = formatter.format(
      NOTIFICATION_EVENT_TYPES.APPOINTMENT_CREATED,
      {
        appointmentId: '11111111-1111-4000-8000-000000000001',
        customerName: 'Alice',
        startAt: '2026-11-25T15:00:00.000Z',
      },
    );
    expect(content.body).toContain('Nov 25, 10:00 AM');
    expect(content.body).not.toContain('Alice');
  });

  it('safely converts non-UUID strings to null for entityId', () => {
    const content = formatter.format(
      NOTIFICATION_EVENT_TYPES.APPOINTMENT_CREATED,
      {
        appointmentId: 'not-a-uuid-string',
        customerName: 'Customer',
        startAt: 'time',
      },
    );
    expect(content.entityId).toBeNull();
  });

  it('does not leak customer PII or raw details into notification metadata and provides safe internal URLs', () => {
    const validUuid = '11111111-1111-4000-8000-000000000001';
    const apptContent = formatter.format(
      NOTIFICATION_EVENT_TYPES.APPOINTMENT_CREATED,
      {
        appointmentId: validUuid,
        customerName: 'Sarah Jenkins',
        customerPhone: '555-867-5309',
        customerEmail: 'sarah@example.com',
        startAt: '2026-11-25T15:00:00.000Z',
      },
    );

    expect(apptContent.metadata).toEqual({
      url: '/admin/appointments',
      appointmentId: validUuid,
    });
    expect(apptContent.metadata).not.toHaveProperty('customerPhone');
    expect(apptContent.metadata).not.toHaveProperty('customerEmail');

    const secContent = formatter.format(
      NOTIFICATION_EVENT_TYPES.SECURITY_ADMIN_ROLE_CHANGED,
      {
        targetAdminUserId: '66666666-6666-4000-8000-000000000006',
        targetAdminEmail: 'staff@example.com',
        previousRole: 'MANAGER',
        newRole: 'ADMIN',
        actorAdminId: 'root-actor',
      },
    );
    expect(secContent.metadata).toEqual({
      url: '/admin/admin-users',
      targetAdminUserId: '66666666-6666-4000-8000-000000000006',
    });

    const sysContent = formatter.format(
      NOTIFICATION_EVENT_TYPES.SYSTEM_BACKUP_FAILED,
      {
        backupRunId: 'run-42',
        reason: 'Disk full',
        details: { secretDumpPath: '/var/backups/raw' },
      },
    );
    expect(sysContent.metadata).toEqual({
      url: '/admin/monitoring',
      backupRunId: 'run-42',
    });
  });

  it('throws an error for unsupported event type', () => {
    expect(() =>
      formatter.format('SOME_UNSUPPORTED_EVENT_TYPE', { foo: 'bar' }),
    ).toThrow('Unknown or unsupported notification event type');
  });
});
