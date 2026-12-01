import { NotificationCategory } from '@prisma/client';
import {
  NOTIFICATION_EVENT_TYPES,
  EVENT_CATEGORY_MAP,
  buildAppointmentCreatedKey,
  buildAppointmentAdminCreatedKey,
  buildAppointmentConfirmedKey,
  buildAppointmentCancelledKey,
  buildSecurityAccountLockedKey,
  buildSecurityAdminRoleChangedKey,
  buildSecurityAdminDeactivatedKey,
  buildSystemBackupFailedKey,
  buildSystemBackupVerifyFailedKey,
} from './notification-events';

describe('Notification Event Contracts & Deduplication Key Builders', () => {
  describe('Constants & Category Mapping', () => {
    it('defines exactly 9 notification event types', () => {
      const types = Object.values(NOTIFICATION_EVENT_TYPES);
      expect(types).toHaveLength(9);
      expect(types).toEqual([
        'APPOINTMENT_CREATED',
        'APPOINTMENT_ADMIN_CREATED',
        'APPOINTMENT_CONFIRMED',
        'APPOINTMENT_CANCELLED',
        'SECURITY_ACCOUNT_LOCKED',
        'SECURITY_ADMIN_ROLE_CHANGED',
        'SECURITY_ADMIN_DEACTIVATED',
        'SYSTEM_BACKUP_FAILED',
        'SYSTEM_BACKUP_VERIFY_FAILED',
      ]);
    });

    it('maps all 9 events to their correct NotificationCategory', () => {
      expect(
        EVENT_CATEGORY_MAP[NOTIFICATION_EVENT_TYPES.APPOINTMENT_CREATED],
      ).toBe(NotificationCategory.APPOINTMENT);
      expect(
        EVENT_CATEGORY_MAP[NOTIFICATION_EVENT_TYPES.APPOINTMENT_ADMIN_CREATED],
      ).toBe(NotificationCategory.APPOINTMENT);
      expect(
        EVENT_CATEGORY_MAP[NOTIFICATION_EVENT_TYPES.APPOINTMENT_CONFIRMED],
      ).toBe(NotificationCategory.APPOINTMENT);
      expect(
        EVENT_CATEGORY_MAP[NOTIFICATION_EVENT_TYPES.APPOINTMENT_CANCELLED],
      ).toBe(NotificationCategory.APPOINTMENT);

      expect(
        EVENT_CATEGORY_MAP[NOTIFICATION_EVENT_TYPES.SECURITY_ACCOUNT_LOCKED],
      ).toBe(NotificationCategory.SECURITY);
      expect(
        EVENT_CATEGORY_MAP[
          NOTIFICATION_EVENT_TYPES.SECURITY_ADMIN_ROLE_CHANGED
        ],
      ).toBe(NotificationCategory.SECURITY);
      expect(
        EVENT_CATEGORY_MAP[NOTIFICATION_EVENT_TYPES.SECURITY_ADMIN_DEACTIVATED],
      ).toBe(NotificationCategory.SECURITY);

      expect(
        EVENT_CATEGORY_MAP[NOTIFICATION_EVENT_TYPES.SYSTEM_BACKUP_FAILED],
      ).toBe(NotificationCategory.SYSTEM);
      expect(
        EVENT_CATEGORY_MAP[
          NOTIFICATION_EVENT_TYPES.SYSTEM_BACKUP_VERIFY_FAILED
        ],
      ).toBe(NotificationCategory.SYSTEM);
    });
  });

  describe('Deduplication Key Builders', () => {
    const validUuid = '11111111-2222-3333-4444-555555555555';
    const sampleMs = 1700000000000;
    const sampleDate = new Date(sampleMs);

    it('1. buildAppointmentCreatedKey produces appt:created:<id>', () => {
      expect(buildAppointmentCreatedKey(validUuid)).toBe(
        `appt:created:${validUuid}`,
      );
      expect(() => buildAppointmentCreatedKey('')).toThrow('appointmentId');
      expect(() => buildAppointmentCreatedKey('   ')).toThrow('appointmentId');
    });

    it('2. buildAppointmentAdminCreatedKey produces appt:admin_created:<id>', () => {
      expect(buildAppointmentAdminCreatedKey(validUuid)).toBe(
        `appt:admin_created:${validUuid}`,
      );
      expect(() => buildAppointmentAdminCreatedKey('')).toThrow(
        'appointmentId',
      );
    });

    it('3. buildAppointmentConfirmedKey produces appt:confirmed:<id>:<updatedAtMs>', () => {
      expect(buildAppointmentConfirmedKey(validUuid, sampleMs)).toBe(
        `appt:confirmed:${validUuid}:${sampleMs}`,
      );
      expect(buildAppointmentConfirmedKey(validUuid, sampleDate)).toBe(
        `appt:confirmed:${validUuid}:${sampleMs}`,
      );
      expect(buildAppointmentConfirmedKey(validUuid, `${sampleMs}`)).toBe(
        `appt:confirmed:${validUuid}:${sampleMs}`,
      );
      expect(() => buildAppointmentConfirmedKey(validUuid, 0)).toThrow(
        'updatedAtMs',
      );
      expect(() => buildAppointmentConfirmedKey(validUuid, -100)).toThrow(
        'updatedAtMs',
      );
      expect(() => buildAppointmentConfirmedKey(validUuid, 'invalid')).toThrow(
        'updatedAtMs',
      );
    });

    it('4. buildAppointmentCancelledKey produces appt:cancelled:<id>:<updatedAtMs>', () => {
      expect(buildAppointmentCancelledKey(validUuid, sampleMs)).toBe(
        `appt:cancelled:${validUuid}:${sampleMs}`,
      );
      expect(buildAppointmentCancelledKey(validUuid, sampleDate)).toBe(
        `appt:cancelled:${validUuid}:${sampleMs}`,
      );
      expect(() => buildAppointmentCancelledKey('', sampleMs)).toThrow(
        'appointmentId',
      );
    });

    it('5. buildSecurityAccountLockedKey produces sec:account_locked:<adminUserId>:<lockedUntilMs>', () => {
      expect(buildSecurityAccountLockedKey(validUuid, sampleMs)).toBe(
        `sec:account_locked:${validUuid}:${sampleMs}`,
      );
      expect(buildSecurityAccountLockedKey(validUuid, sampleDate)).toBe(
        `sec:account_locked:${validUuid}:${sampleMs}`,
      );
      expect(() => buildSecurityAccountLockedKey('', sampleMs)).toThrow(
        'adminUserId',
      );
    });

    it('6. buildSecurityAdminRoleChangedKey produces sec:role_changed:<adminUserId>:<fromRole>:<toRole>:<updatedAtMs>', () => {
      expect(
        buildSecurityAdminRoleChangedKey(
          validUuid,
          'ADMIN',
          'SUPER_ADMIN',
          sampleMs,
        ),
      ).toBe(`sec:role_changed:${validUuid}:ADMIN:SUPER_ADMIN:${sampleMs}`);
      expect(() =>
        buildSecurityAdminRoleChangedKey(
          validUuid,
          '',
          'SUPER_ADMIN',
          sampleMs,
        ),
      ).toThrow('fromRole');
      expect(() =>
        buildSecurityAdminRoleChangedKey(validUuid, 'ADMIN', '', sampleMs),
      ).toThrow('toRole');
    });

    it('7. buildSecurityAdminDeactivatedKey produces sec:deactivated:<adminUserId>:<updatedAtMs>', () => {
      expect(buildSecurityAdminDeactivatedKey(validUuid, sampleMs)).toBe(
        `sec:deactivated:${validUuid}:${sampleMs}`,
      );
      expect(() => buildSecurityAdminDeactivatedKey('', sampleMs)).toThrow(
        'adminUserId',
      );
    });

    it('8. buildSystemBackupFailedKey produces sys:backup_failed:<backupRunId>', () => {
      const backupRunId = 'backup-20261124-030000';
      expect(buildSystemBackupFailedKey(backupRunId)).toBe(
        `sys:backup_failed:${backupRunId}`,
      );
      expect(() => buildSystemBackupFailedKey('')).toThrow('backupRunId');
    });

    it('9. buildSystemBackupVerifyFailedKey produces sys:backup_verify_failed:<verifyRunId>', () => {
      const verifyRunId = 'verify-20261124-033000';
      expect(buildSystemBackupVerifyFailedKey(verifyRunId)).toBe(
        `sys:backup_verify_failed:${verifyRunId}`,
      );
      expect(() => buildSystemBackupVerifyFailedKey('')).toThrow('verifyRunId');
    });
  });
});
