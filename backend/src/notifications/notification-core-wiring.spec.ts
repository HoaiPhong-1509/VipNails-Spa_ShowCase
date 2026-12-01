import { AppointmentStatus, NotificationCategory, Role } from '@prisma/client';
import { AppointmentsService } from '../appointments/appointments.service';
import { AuthService } from '../auth/auth.service';
import { AdminUsersService } from '../admin-users/admin-users.service';
import { NotificationOutboxService } from './services/notification-outbox.service';
import { NOTIFICATION_EVENT_TYPES } from './contracts/notification-events';
import * as argon2 from 'argon2';

jest.mock('argon2');

describe('Core Events Wiring, State Transition Guards & Actor Identity', () => {
  let mockOutboxService: { enqueueInTransaction: jest.Mock };

  beforeEach(() => {
    mockOutboxService = {
      enqueueInTransaction: jest.fn().mockResolvedValue({
        enqueued: true,
        deduplicationKey: 'test-key',
      }),
    };
  });

  describe('AppointmentsService - updateAppointmentStatus Guards', () => {
    let service: AppointmentsService;
    let mockPrisma: any;

    beforeEach(() => {
      mockPrisma = {
        $transaction: jest.fn((cb) => cb(mockPrisma)),
        appointment: {
          findUnique: jest.fn(),
          update: jest.fn(),
        },
      };
      service = new AppointmentsService(
        mockPrisma,
        {} as any,
        mockOutboxService as unknown as NotificationOutboxService,
        {
          publish: jest.fn(),
          subscribe: jest.fn(() => () => {}),
        },
      );
    });

    it('emits APPOINTMENT_CONFIRMED when transitioning from PENDING to CONFIRMED with actorAdminId', async () => {
      mockPrisma.appointment.findUnique.mockResolvedValue({
        id: 'appt-1',
        status: AppointmentStatus.PENDING,
        customerName: 'John Doe',
        startAt: new Date('2026-11-25T10:00:00Z'),
      });
      mockPrisma.appointment.update.mockResolvedValue({
        id: 'appt-1',
        status: AppointmentStatus.CONFIRMED,
        customerName: 'John Doe',
        startAt: new Date('2026-11-25T10:00:00Z'),
        updatedAt: new Date('2026-11-24T15:00:00Z'),
      });

      await service.updateAppointmentStatus(
        'appt-1',
        AppointmentStatus.CONFIRMED,
        'admin-actor-uuid',
      );

      expect(mockOutboxService.enqueueInTransaction).toHaveBeenCalledTimes(1);
      expect(mockOutboxService.enqueueInTransaction).toHaveBeenCalledWith(
        mockPrisma,
        expect.objectContaining({
          eventType: NOTIFICATION_EVENT_TYPES.APPOINTMENT_CONFIRMED,
          category: NotificationCategory.APPOINTMENT,
          deduplicationKey: expect.stringMatching(
            /^appt:confirmed:appt-1:\d+$/,
          ),
          payload: expect.objectContaining({
            actorAdminId: 'admin-actor-uuid',
            appointmentId: 'appt-1',
            status: AppointmentStatus.CONFIRMED,
          }),
        }),
      );
    });

    it('emits APPOINTMENT_CANCELLED when transitioning from CONFIRMED to CANCELLED', async () => {
      mockPrisma.appointment.findUnique.mockResolvedValue({
        id: 'appt-2',
        status: AppointmentStatus.CONFIRMED,
        customerName: 'Jane Smith',
        startAt: new Date('2026-11-25T11:00:00Z'),
      });
      mockPrisma.appointment.update.mockResolvedValue({
        id: 'appt-2',
        status: AppointmentStatus.CANCELLED,
        customerName: 'Jane Smith',
        startAt: new Date('2026-11-25T11:00:00Z'),
        updatedAt: new Date('2026-11-24T15:00:00Z'),
      });

      await service.updateAppointmentStatus(
        'appt-2',
        AppointmentStatus.CANCELLED,
        null,
      );

      expect(mockOutboxService.enqueueInTransaction).toHaveBeenCalledTimes(1);
      expect(mockOutboxService.enqueueInTransaction).toHaveBeenCalledWith(
        mockPrisma,
        expect.objectContaining({
          eventType: NOTIFICATION_EVENT_TYPES.APPOINTMENT_CANCELLED,
          category: NotificationCategory.APPOINTMENT,
          deduplicationKey: expect.stringMatching(
            /^appt:cancelled:appt-2:\d+$/,
          ),
          payload: expect.objectContaining({
            actorAdminId: null,
            appointmentId: 'appt-2',
            status: AppointmentStatus.CANCELLED,
          }),
        }),
      );
    });

    it('does NOT emit outbox event when transitioning to CHECKED_IN, COMPLETED, or NO_SHOW', async () => {
      const nonNotifiedTransitions: AppointmentStatus[] = [
        AppointmentStatus.CHECKED_IN,
        AppointmentStatus.COMPLETED,
        AppointmentStatus.NO_SHOW,
      ];

      for (const targetStatus of nonNotifiedTransitions) {
        mockOutboxService.enqueueInTransaction.mockClear();
        mockPrisma.appointment.findUnique.mockResolvedValue({
          id: 'appt-3',
          status: AppointmentStatus.CONFIRMED,
        });
        mockPrisma.appointment.update.mockResolvedValue({
          id: 'appt-3',
          status: targetStatus,
          updatedAt: new Date(),
        });

        await service.updateAppointmentStatus(
          'appt-3',
          targetStatus,
          'admin-actor',
        );
        expect(mockOutboxService.enqueueInTransaction).not.toHaveBeenCalled();
      }
    });

    it('does NOT emit outbox event when status is unchanged', async () => {
      mockPrisma.appointment.findUnique.mockResolvedValue({
        id: 'appt-4',
        status: AppointmentStatus.CONFIRMED,
      });
      mockPrisma.appointment.update.mockResolvedValue({
        id: 'appt-4',
        status: AppointmentStatus.CONFIRMED,
        updatedAt: new Date(),
      });

      await service.updateAppointmentStatus(
        'appt-4',
        AppointmentStatus.CONFIRMED,
        'admin-actor',
      );
      expect(mockOutboxService.enqueueInTransaction).not.toHaveBeenCalled();
    });
  });

  describe('AuthService - SECURITY_ACCOUNT_LOCKED Guard', () => {
    let service: AuthService;
    let mockPrisma: any;

    beforeEach(() => {
      mockPrisma = {
        $transaction: jest.fn((cb) => cb(mockPrisma)),
        adminUser: {
          findUnique: jest.fn(),
          update: jest.fn(),
        },
      };
      service = new AuthService(
        mockPrisma,
        mockOutboxService as unknown as NotificationOutboxService,
      );
    });

    it('emits SECURITY_ACCOUNT_LOCKED when failed attempts reach threshold for the first time', async () => {
      (argon2.verify as jest.Mock).mockResolvedValue(false);
      const adminRecord = {
        id: 'admin-lock-1',
        email: 'target@example.com',
        isActive: true,
        passwordHash: 'argon2-hash',
        failedLoginAttempts: 4,
        lockedUntil: null,
      };

      mockPrisma.adminUser.findUnique.mockResolvedValue(adminRecord);

      await expect(
        service.login({ email: 'target@example.com', password: 'wrong' }),
      ).rejects.toThrow();

      expect(mockOutboxService.enqueueInTransaction).toHaveBeenCalledTimes(1);
      expect(mockOutboxService.enqueueInTransaction).toHaveBeenCalledWith(
        mockPrisma,
        expect.objectContaining({
          eventType: NOTIFICATION_EVENT_TYPES.SECURITY_ACCOUNT_LOCKED,
          category: NotificationCategory.SECURITY,
          deduplicationKey: expect.stringMatching(
            /^sec:account_locked:admin-lock-1:\d+$/,
          ),
          payload: expect.objectContaining({
            actorAdminId: null,
            adminUserId: 'admin-lock-1',
            adminEmail: 'target@example.com',
            failedAttempts: 5,
          }),
        }),
      );
    });

    it('does NOT emit duplicate SECURITY_ACCOUNT_LOCKED if account is already locked', async () => {
      (argon2.verify as jest.Mock).mockResolvedValue(false);
      const adminRecord = {
        id: 'admin-lock-2',
        email: 'already_locked@example.com',
        isActive: true,
        passwordHash: 'argon2-hash',
        failedLoginAttempts: 5,
        lockedUntil: new Date(Date.now() + 600000), // locked for 10 more min
      };

      mockPrisma.adminUser.findUnique.mockResolvedValue(adminRecord);

      await expect(
        service.login({
          email: 'already_locked@example.com',
          password: 'wrong',
        }),
      ).rejects.toThrow();

      expect(mockOutboxService.enqueueInTransaction).not.toHaveBeenCalled();
    });
  });

  describe('AdminUsersService - Role Change & Deactivation Guards', () => {
    let service: AdminUsersService;
    let mockPrisma: any;

    const currentUser = {
      id: 'super-admin-operator-id',
      email: 'admin@example.com',
      role: Role.SUPER_ADMIN,
    };

    beforeEach(() => {
      mockPrisma = {
        $transaction: jest.fn((cb) => cb(mockPrisma)),
        adminUser: {
          findUnique: jest.fn(),
          update: jest.fn(),
          count: jest.fn().mockResolvedValue(3),
        },
      };
      service = new AdminUsersService(
        mockPrisma,
        mockOutboxService as unknown as NotificationOutboxService,
      );
    });

    it('emits SECURITY_ADMIN_ROLE_CHANGED when role is modified', async () => {
      mockPrisma.adminUser.findUnique.mockResolvedValue({
        id: 'target-admin-1',
        email: 'staff@example.com',
        role: Role.ADMIN,
        isActive: true,
      });

      mockPrisma.adminUser.update.mockResolvedValue({
        id: 'target-admin-1',
        email: 'staff@example.com',
        role: Role.MANAGER,
        isActive: true,
        updatedAt: new Date('2026-11-24T15:00:00Z'),
      });

      await service.update(
        'target-admin-1',
        { role: Role.MANAGER },
        currentUser,
      );

      expect(mockOutboxService.enqueueInTransaction).toHaveBeenCalledTimes(1);
      expect(mockOutboxService.enqueueInTransaction).toHaveBeenCalledWith(
        mockPrisma,
        expect.objectContaining({
          eventType: NOTIFICATION_EVENT_TYPES.SECURITY_ADMIN_ROLE_CHANGED,
          category: NotificationCategory.SECURITY,
          deduplicationKey: expect.stringMatching(
            /^sec:role_changed:target-admin-1:ADMIN:MANAGER:\d+$/,
          ),
          payload: expect.objectContaining({
            actorAdminId: 'super-admin-operator-id',
            targetAdminUserId: 'target-admin-1',
            previousRole: Role.ADMIN,
            newRole: Role.MANAGER,
          }),
        }),
      );
    });

    it('emits SECURITY_ADMIN_DEACTIVATED when isActive changes from true to false', async () => {
      mockPrisma.adminUser.findUnique.mockResolvedValue({
        id: 'target-admin-2',
        email: 'deact@example.com',
        role: Role.ADMIN,
        isActive: true,
      });

      mockPrisma.adminUser.update.mockResolvedValue({
        id: 'target-admin-2',
        email: 'deact@example.com',
        role: Role.ADMIN,
        isActive: false,
        updatedAt: new Date('2026-11-24T15:00:00Z'),
      });

      await service.update('target-admin-2', { isActive: false }, currentUser);

      expect(mockOutboxService.enqueueInTransaction).toHaveBeenCalledTimes(1);
      expect(mockOutboxService.enqueueInTransaction).toHaveBeenCalledWith(
        mockPrisma,
        expect.objectContaining({
          eventType: NOTIFICATION_EVENT_TYPES.SECURITY_ADMIN_DEACTIVATED,
          category: NotificationCategory.SECURITY,
          deduplicationKey: expect.stringMatching(
            /^sec:deactivated:target-admin-2:\d+$/,
          ),
          payload: expect.objectContaining({
            actorAdminId: 'super-admin-operator-id',
            targetAdminUserId: 'target-admin-2',
          }),
        }),
      );
    });

    it('emits BOTH events in the same transaction when role changed and deactivated simultaneously', async () => {
      mockPrisma.adminUser.findUnique.mockResolvedValue({
        id: 'target-admin-3',
        email: 'both@example.com',
        role: Role.ADMIN,
        isActive: true,
      });

      mockPrisma.adminUser.update.mockResolvedValue({
        id: 'target-admin-3',
        email: 'both@example.com',
        role: Role.MANAGER,
        isActive: false,
        updatedAt: new Date('2026-11-24T15:00:00Z'),
      });

      await service.update(
        'target-admin-3',
        { role: Role.MANAGER, isActive: false },
        currentUser,
      );

      expect(mockOutboxService.enqueueInTransaction).toHaveBeenCalledTimes(2);
      expect(mockOutboxService.enqueueInTransaction).toHaveBeenNthCalledWith(
        1,
        mockPrisma,
        expect.objectContaining({
          eventType: NOTIFICATION_EVENT_TYPES.SECURITY_ADMIN_ROLE_CHANGED,
        }),
      );
      expect(mockOutboxService.enqueueInTransaction).toHaveBeenNthCalledWith(
        2,
        mockPrisma,
        expect.objectContaining({
          eventType: NOTIFICATION_EVENT_TYPES.SECURITY_ADMIN_DEACTIVATED,
        }),
      );
    });

    it('emits ZERO outbox events when neither role nor isActive changed', async () => {
      mockPrisma.adminUser.findUnique.mockResolvedValue({
        id: 'target-admin-4',
        email: 'same@example.com',
        role: Role.ADMIN,
        isActive: true,
      });

      mockPrisma.adminUser.update.mockResolvedValue({
        id: 'target-admin-4',
        email: 'same@example.com',
        role: Role.ADMIN,
        isActive: true,
        updatedAt: new Date('2026-11-24T15:00:00Z'),
      });

      await service.update('target-admin-4', { role: Role.ADMIN }, currentUser);

      expect(mockOutboxService.enqueueInTransaction).not.toHaveBeenCalled();
    });
  });
});
