import { NotificationCategory, Role, SubscriptionStatus } from '@prisma/client';
import { NotificationRecipientResolverService } from './notification-recipient-resolver.service';
import { NOTIFICATION_EVENT_TYPES } from '../contracts/notification-events';

describe('NotificationRecipientResolverService', () => {
  let resolver: NotificationRecipientResolverService;
  let mockPrisma: any;

  beforeEach(() => {
    mockPrisma = {
      adminUser: {
        findMany: jest.fn(),
        findUnique: jest.fn().mockResolvedValue(null),
      },
      notificationPreference: {
        findMany: jest.fn(),
      },
      pushSubscription: {
        findMany: jest.fn(),
      },
    };
    resolver = new NotificationRecipientResolverService(mockPrisma);
  });

  describe('Role Matrix (D3)', () => {
    it('returns SUPER_ADMIN, ADMIN, MANAGER for appointment events', () => {
      const roles = resolver.getAllowedRoles(
        NOTIFICATION_EVENT_TYPES.APPOINTMENT_CREATED,
      );
      expect(roles).toEqual([Role.SUPER_ADMIN, Role.ADMIN, Role.MANAGER]);
    });

    it('returns SUPER_ADMIN, ADMIN for SECURITY_ACCOUNT_LOCKED', () => {
      const roles = resolver.getAllowedRoles(
        NOTIFICATION_EVENT_TYPES.SECURITY_ACCOUNT_LOCKED,
      );
      expect(roles).toEqual([Role.SUPER_ADMIN, Role.ADMIN]);
    });

    it('returns SUPER_ADMIN only for system and sensitive security events', () => {
      expect(
        resolver.getAllowedRoles(
          NOTIFICATION_EVENT_TYPES.SECURITY_ADMIN_ROLE_CHANGED,
        ),
      ).toEqual([Role.SUPER_ADMIN]);
      expect(
        resolver.getAllowedRoles(
          NOTIFICATION_EVENT_TYPES.SECURITY_ADMIN_DEACTIVATED,
        ),
      ).toEqual([Role.SUPER_ADMIN]);
      expect(
        resolver.getAllowedRoles(NOTIFICATION_EVENT_TYPES.SYSTEM_BACKUP_FAILED),
      ).toEqual([Role.SUPER_ADMIN]);
      expect(
        resolver.getAllowedRoles(
          NOTIFICATION_EVENT_TYPES.SYSTEM_BACKUP_VERIFY_FAILED,
        ),
      ).toEqual([Role.SUPER_ADMIN]);
    });

    it('verifies exhaustive 9-event x 3-role matrix eligibility (Plan A — Frozen v2.0.0)', () => {
      const all9Events = [
        NOTIFICATION_EVENT_TYPES.APPOINTMENT_CREATED,
        NOTIFICATION_EVENT_TYPES.APPOINTMENT_ADMIN_CREATED,
        NOTIFICATION_EVENT_TYPES.APPOINTMENT_CONFIRMED,
        NOTIFICATION_EVENT_TYPES.APPOINTMENT_CANCELLED,
        NOTIFICATION_EVENT_TYPES.SECURITY_ACCOUNT_LOCKED,
        NOTIFICATION_EVENT_TYPES.SECURITY_ADMIN_ROLE_CHANGED,
        NOTIFICATION_EVENT_TYPES.SECURITY_ADMIN_DEACTIVATED,
        NOTIFICATION_EVENT_TYPES.SYSTEM_BACKUP_FAILED,
        NOTIFICATION_EVENT_TYPES.SYSTEM_BACKUP_VERIFY_FAILED,
      ];

      expect(all9Events).toHaveLength(9);

      for (const eventType of all9Events) {
        const allowed = resolver.getAllowedRoles(eventType);

        // SUPER_ADMIN receives all 9 events without exception
        expect(allowed).toContain(Role.SUPER_ADMIN);

        // MANAGER receives only the 4 APPOINTMENT events
        if (
          eventType === NOTIFICATION_EVENT_TYPES.APPOINTMENT_CREATED ||
          eventType === NOTIFICATION_EVENT_TYPES.APPOINTMENT_ADMIN_CREATED ||
          eventType === NOTIFICATION_EVENT_TYPES.APPOINTMENT_CONFIRMED ||
          eventType === NOTIFICATION_EVENT_TYPES.APPOINTMENT_CANCELLED
        ) {
          expect(allowed).toContain(Role.MANAGER);
        } else {
          expect(allowed).not.toContain(Role.MANAGER);
        }

        // ADMIN receives 4 APPOINTMENT events + SECURITY_ACCOUNT_LOCKED only (Plan A)
        if (
          eventType === NOTIFICATION_EVENT_TYPES.APPOINTMENT_CREATED ||
          eventType === NOTIFICATION_EVENT_TYPES.APPOINTMENT_ADMIN_CREATED ||
          eventType === NOTIFICATION_EVENT_TYPES.APPOINTMENT_CONFIRMED ||
          eventType === NOTIFICATION_EVENT_TYPES.APPOINTMENT_CANCELLED ||
          eventType === NOTIFICATION_EVENT_TYPES.SECURITY_ACCOUNT_LOCKED
        ) {
          expect(allowed).toContain(Role.ADMIN);
        } else {
          expect(allowed).not.toContain(Role.ADMIN);
        }
      }
    });
  });

  describe('Recipient Resolution & Actor Option 3', () => {
    const superAdmin = {
      id: 'super-1',
      email: 'super@example.com',
      role: Role.SUPER_ADMIN,
    };
    const admin = {
      id: 'admin-1',
      email: 'admin@example.com',
      role: Role.ADMIN,
    };
    const manager = {
      id: 'manager-1',
      email: 'manager@example.com',
      role: Role.MANAGER,
    };

    it('resolves all matching active admins with default preference (opt-out true/true)', async () => {
      mockPrisma.adminUser.findMany.mockResolvedValue([
        superAdmin,
        admin,
        manager,
      ]);
      mockPrisma.notificationPreference.findMany.mockResolvedValue([]); // No preference overrides
      mockPrisma.pushSubscription.findMany.mockResolvedValue([
        { id: 'sub-super-1' },
        { id: 'sub-admin-1' },
        { id: 'sub-manager-1' },
      ]);

      const result = await resolver.resolveRecipients(
        mockPrisma,
        NOTIFICATION_EVENT_TYPES.APPOINTMENT_CREATED,
        NotificationCategory.APPOINTMENT,
        null, // No actor (public booking)
      );

      expect(result.inAppRecipientAdminIds).toEqual([
        'super-1',
        'admin-1',
        'manager-1',
      ]);
      expect(result.targetPushSubscriptionIds).toEqual([
        'sub-super-1',
        'sub-admin-1',
        'sub-manager-1',
      ]);
    });

    it('enforces Actor Option 3: actor receives In-App, but NEVER Push', async () => {
      mockPrisma.adminUser.findMany.mockResolvedValue([superAdmin, admin]);
      mockPrisma.notificationPreference.findMany.mockResolvedValue([]);
      // super-1 is actor, so push query should ONLY search for admin-1
      mockPrisma.pushSubscription.findMany.mockImplementation(
        ({ where }: any) => {
          expect(where.adminUserId.in).toEqual(['admin-1']); // Actor excluded!
          return Promise.resolve([{ id: 'sub-admin-1' }]);
        },
      );

      const result = await resolver.resolveRecipients(
        mockPrisma,
        NOTIFICATION_EVENT_TYPES.APPOINTMENT_ADMIN_CREATED,
        NotificationCategory.APPOINTMENT,
        'super-1', // super-1 is the actor
      );

      // Actor receives in-app
      expect(result.inAppRecipientAdminIds).toContain('super-1');
      expect(result.inAppRecipientAdminIds).toContain('admin-1');

      // Actor does NOT receive push
      expect(result.targetPushSubscriptionIds).toEqual(['sub-admin-1']);
    });

    it('respects custom user NotificationPreferences (opt-out)', async () => {
      mockPrisma.adminUser.findMany.mockResolvedValue([superAdmin, admin]);
      mockPrisma.notificationPreference.findMany.mockResolvedValue([
        {
          adminUserId: 'admin-1',
          category: NotificationCategory.APPOINTMENT,
          inAppEnabled: false,
          pushEnabled: false,
        },
      ]);
      mockPrisma.pushSubscription.findMany.mockResolvedValue([
        { id: 'sub-super-1' },
      ]);

      const result = await resolver.resolveRecipients(
        mockPrisma,
        NOTIFICATION_EVENT_TYPES.APPOINTMENT_CREATED,
        NotificationCategory.APPOINTMENT,
        null,
      );

      expect(result.inAppRecipientAdminIds).toEqual(['super-1']);
      expect(result.targetPushSubscriptionIds).toEqual(['sub-super-1']);
    });

    it('handles multiple active push devices for a single admin', async () => {
      mockPrisma.adminUser.findMany.mockResolvedValue([superAdmin]);
      mockPrisma.notificationPreference.findMany.mockResolvedValue([]);
      mockPrisma.pushSubscription.findMany.mockResolvedValue([
        { id: 'sub-desktop' },
        { id: 'sub-phone' },
        { id: 'sub-tablet' },
      ]);

      const result = await resolver.resolveRecipients(
        mockPrisma,
        NOTIFICATION_EVENT_TYPES.SYSTEM_BACKUP_FAILED,
        NotificationCategory.SYSTEM,
        null,
      );

      expect(result.targetPushSubscriptionIds).toEqual([
        'sub-desktop',
        'sub-phone',
        'sub-tablet',
      ]);
    });

    it('forces pushEnabled=true and inAppEnabled=true for SYSTEM category even if legacy preference has false (R2-c)', async () => {
      mockPrisma.adminUser.findMany.mockResolvedValue([superAdmin]);
      // Legacy preference record has false for both inAppEnabled and pushEnabled
      mockPrisma.notificationPreference.findMany.mockResolvedValue([
        {
          adminUserId: 'super-1',
          category: NotificationCategory.SYSTEM,
          inAppEnabled: false,
          pushEnabled: false,
        },
      ]);
      mockPrisma.pushSubscription.findMany.mockResolvedValue([
        { id: 'sub-super-1' },
      ]);

      const result = await resolver.resolveRecipients(
        mockPrisma,
        NOTIFICATION_EVENT_TYPES.SYSTEM_BACKUP_FAILED,
        NotificationCategory.SYSTEM,
        null,
      );

      // SYSTEM alerts MUST ignore legacy false preferences
      expect(result.inAppRecipientAdminIds).toEqual(['super-1']);
      expect(result.targetPushSubscriptionIds).toEqual(['sub-super-1']);
    });

    it('returns empty lists cleanly when candidateAdmins is empty', async () => {
      mockPrisma.adminUser.findMany.mockResolvedValue([]);

      const result = await resolver.resolveRecipients(
        mockPrisma,
        NOTIFICATION_EVENT_TYPES.SECURITY_ADMIN_ROLE_CHANGED,
        NotificationCategory.SECURITY,
        null,
      );

      expect(result.inAppRecipientAdminIds).toEqual([]);
      expect(result.targetPushSubscriptionIds).toEqual([]);
    });

    it('suppresses push for APPOINTMENT during quiet hours while creating in-app (P1-5)', async () => {
      mockPrisma.adminUser.findMany.mockResolvedValue([manager]);
      // Manager has quiet hours from 00:00 to 23:59 (covering all day)
      mockPrisma.notificationPreference.findMany.mockResolvedValue([
        {
          adminUserId: manager.id,
          category: NotificationCategory.APPOINTMENT,
          inAppEnabled: true,
          pushEnabled: true,
          quietHoursStart: '00:00',
          quietHoursEnd: '23:59',
        },
      ]);
      mockPrisma.pushSubscription.findMany.mockResolvedValue([
        { id: 'sub-manager-1' },
      ]);

      const result = await resolver.resolveRecipients(
        mockPrisma,
        NOTIFICATION_EVENT_TYPES.APPOINTMENT_CREATED,
        NotificationCategory.APPOINTMENT,
        null,
      );

      // In-app is preserved
      expect(result.inAppRecipientAdminIds).toEqual([manager.id]);
      // Push is suppressed
      expect(result.targetPushSubscriptionIds).toEqual([]);
    });

    it('bypasses quiet hours for SECURITY and SYSTEM categories (P1-5)', async () => {
      mockPrisma.adminUser.findMany.mockResolvedValue([superAdmin]);
      mockPrisma.notificationPreference.findMany.mockResolvedValue([
        {
          adminUserId: superAdmin.id,
          category: NotificationCategory.SECURITY,
          inAppEnabled: true,
          pushEnabled: true,
          quietHoursStart: '00:00',
          quietHoursEnd: '23:59',
        },
      ]);
      mockPrisma.pushSubscription.findMany.mockResolvedValue([
        { id: 'sub-super-1' },
      ]);

      const result = await resolver.resolveRecipients(
        mockPrisma,
        NOTIFICATION_EVENT_TYPES.SECURITY_ACCOUNT_LOCKED,
        NotificationCategory.SECURITY,
        null,
      );

      // Both in-app and push are delivered
      expect(result.inAppRecipientAdminIds).toEqual([superAdmin.id]);
      expect(result.targetPushSubscriptionIds).toEqual(['sub-super-1']);
    });
  });

  describe('Directly Affected Admin Security Notifications (Pre-Phase H)', () => {
    const superAdmin = {
      id: 'super-1',
      email: 'super@example.com',
      role: Role.SUPER_ADMIN,
      isActive: true,
      lockedUntil: null,
    };
    const otherAdmin = {
      id: 'admin-2',
      email: 'other@example.com',
      role: Role.ADMIN,
      isActive: true,
      lockedUntil: null,
    };
    const manager = {
      id: 'manager-1',
      email: 'mgr@example.com',
      role: Role.MANAGER,
      isActive: true,
      lockedUntil: null,
    };

    it('includes directly affected MANAGER on SECURITY_ADMIN_ROLE_CHANGED alongside SUPER_ADMIN (In-App + Push when active/unlocked)', async () => {
      mockPrisma.adminUser.findMany.mockResolvedValue([superAdmin]);
      mockPrisma.adminUser.findUnique.mockResolvedValue(manager);
      mockPrisma.notificationPreference.findMany.mockResolvedValue([]);
      mockPrisma.pushSubscription.findMany.mockResolvedValue([
        { id: 'sub-super' },
        { id: 'sub-mgr' },
      ]);

      const result = await resolver.resolveRecipients(
        mockPrisma,
        NOTIFICATION_EVENT_TYPES.SECURITY_ADMIN_ROLE_CHANGED,
        NotificationCategory.SECURITY,
        superAdmin.id, // actor is superAdmin, so superAdmin self-push is suppressed
        manager.id,
      );

      expect(result.inAppRecipientAdminIds).toEqual([
        superAdmin.id,
        manager.id,
      ]);
      expect(mockPrisma.pushSubscription.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            adminUserId: { in: [manager.id] },
            status: SubscriptionStatus.ACTIVE,
          }),
        }),
      );
      expect(result.targetPushSubscriptionIds).toEqual([
        'sub-super',
        'sub-mgr',
      ]);
    });

    it('deduplicates recipients when targetAdminUserId is already role-eligible (SUPER_ADMIN)', async () => {
      mockPrisma.adminUser.findMany.mockResolvedValue([superAdmin]);
      mockPrisma.notificationPreference.findMany.mockResolvedValue([]);
      mockPrisma.pushSubscription.findMany.mockResolvedValue([
        { id: 'sub-super' },
      ]);

      const result = await resolver.resolveRecipients(
        mockPrisma,
        NOTIFICATION_EVENT_TYPES.SECURITY_ADMIN_ROLE_CHANGED,
        NotificationCategory.SECURITY,
        null,
        superAdmin.id,
      );

      expect(mockPrisma.adminUser.findUnique).not.toHaveBeenCalled();
      expect(result.inAppRecipientAdminIds).toEqual([superAdmin.id]);
      expect(result.targetPushSubscriptionIds).toEqual(['sub-super']);
    });

    it('includes deactivated target on SECURITY_ADMIN_DEACTIVATED for In-App audit but excludes from Push', async () => {
      const deactivatedTarget = {
        ...otherAdmin,
        isActive: false,
      };
      mockPrisma.adminUser.findMany.mockResolvedValue([superAdmin]);
      mockPrisma.adminUser.findUnique.mockResolvedValue(deactivatedTarget);
      mockPrisma.notificationPreference.findMany.mockResolvedValue([]);
      mockPrisma.pushSubscription.findMany.mockResolvedValue([]);

      const result = await resolver.resolveRecipients(
        mockPrisma,
        NOTIFICATION_EVENT_TYPES.SECURITY_ADMIN_DEACTIVATED,
        NotificationCategory.SECURITY,
        superAdmin.id,
        deactivatedTarget.id,
      );

      expect(result.inAppRecipientAdminIds).toEqual([
        superAdmin.id,
        deactivatedTarget.id,
      ]);
      // Actor self-push suppressed and deactivated target excluded -> no push queried
      expect(mockPrisma.pushSubscription.findMany).not.toHaveBeenCalled();
      expect(result.targetPushSubscriptionIds).toEqual([]);
    });

    it('includes locked MANAGER target on SECURITY_ACCOUNT_LOCKED alongside SUPER_ADMIN + ADMIN (In-App only for locked target)', async () => {
      const lockedManager = {
        ...manager,
        lockedUntil: new Date(Date.now() + 15 * 60_000),
      };
      mockPrisma.adminUser.findMany.mockResolvedValue([superAdmin, otherAdmin]);
      mockPrisma.adminUser.findUnique.mockResolvedValue(lockedManager);
      mockPrisma.notificationPreference.findMany.mockResolvedValue([]);
      mockPrisma.pushSubscription.findMany.mockResolvedValue([
        { id: 'sub-super' },
        { id: 'sub-admin' },
      ]);

      const result = await resolver.resolveRecipients(
        mockPrisma,
        NOTIFICATION_EVENT_TYPES.SECURITY_ACCOUNT_LOCKED,
        NotificationCategory.SECURITY,
        null,
        lockedManager.id,
      );

      expect(result.inAppRecipientAdminIds).toEqual([
        superAdmin.id,
        otherAdmin.id,
        lockedManager.id,
      ]);
      expect(mockPrisma.pushSubscription.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            adminUserId: { in: [superAdmin.id, otherAdmin.id] },
          }),
        }),
      );
      expect(result.targetPushSubscriptionIds).toEqual([
        'sub-super',
        'sub-admin',
      ]);
    });

    it('forces In-App on for direct security target even if SECURITY preference disabled push/in-app, while respecting push opt-out', async () => {
      mockPrisma.adminUser.findMany.mockResolvedValue([superAdmin]);
      mockPrisma.adminUser.findUnique.mockResolvedValue(manager);
      mockPrisma.notificationPreference.findMany.mockResolvedValue([
        {
          adminUserId: manager.id,
          category: NotificationCategory.SECURITY,
          inAppEnabled: false,
          pushEnabled: false,
        },
      ]);
      mockPrisma.pushSubscription.findMany.mockResolvedValue([]);

      const result = await resolver.resolveRecipients(
        mockPrisma,
        NOTIFICATION_EVENT_TYPES.SECURITY_ADMIN_ROLE_CHANGED,
        NotificationCategory.SECURITY,
        superAdmin.id,
        manager.id,
      );

      expect(result.inAppRecipientAdminIds).toEqual([
        superAdmin.id,
        manager.id,
      ]);
      expect(result.targetPushSubscriptionIds).toEqual([]);
    });

    it('does not grant non-direct events (SYSTEM_BACKUP_FAILED / APPOINTMENT_CREATED) via targetAdminUserId', async () => {
      mockPrisma.adminUser.findMany.mockResolvedValue([superAdmin]);
      mockPrisma.notificationPreference.findMany.mockResolvedValue([]);
      mockPrisma.pushSubscription.findMany.mockResolvedValue([
        { id: 'sub-super' },
      ]);

      const result = await resolver.resolveRecipients(
        mockPrisma,
        NOTIFICATION_EVENT_TYPES.SYSTEM_BACKUP_FAILED,
        NotificationCategory.SYSTEM,
        null,
        manager.id,
      );

      expect(mockPrisma.adminUser.findUnique).not.toHaveBeenCalled();
      expect(result.inAppRecipientAdminIds).toEqual([superAdmin.id]);
    });
  });
});
