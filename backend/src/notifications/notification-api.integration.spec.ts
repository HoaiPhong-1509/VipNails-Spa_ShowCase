import {
  PrismaClient,
  Role,
  NotificationCategory,
  SubscriptionStatus,
  PushDeliveryStatus,
} from '@prisma/client';
import {
  NotFoundException,
  ForbiddenException,
  ConflictException,
} from '@nestjs/common';
import { AdminNotificationsService } from './services/admin-notifications.service';
import { PushSubscriptionService } from './services/push-subscription.service';
import { WebPushSenderService } from './services/web-push-sender.service';
import { NotificationRecipientResolverService } from './services/notification-recipient-resolver.service';
import { NotificationContentFormatter } from './formatters/notification-content.formatter';
import { NotificationOutboxProcessorService } from './services/notification-outbox-processor.service';
import { AdminNotificationsController } from './controllers/admin-notifications.controller';
import { NOTIFICATION_EVENT_TYPES } from './contracts/notification-events';
import { AuthenticatedAdmin } from '../auth/types/authenticated-admin';

const describeIntegration =
  process.env.RUN_ISOLATED_DB_TESTS === 'true' ? describe : describe.skip;

describeIntegration(
  'Admin Notification REST APIs PostgreSQL 16 Isolated Integration Tests',
  () => {
    let prisma: PrismaClient;
    let webPushSender: WebPushSenderService;
    let pushSubscriptionService: PushSubscriptionService;
    let adminNotificationsService: AdminNotificationsService;
    let adminNotificationsController: AdminNotificationsController;

    const adminA: AuthenticatedAdmin = {
      id: '11111111-1111-4000-8000-000000000001',
      email: 'admin_a@example.com',
      role: Role.ADMIN,
    };

    const adminB: AuthenticatedAdmin = {
      id: '11111111-1111-4000-8000-000000000002',
      email: 'admin_b@example.com',
      role: Role.ADMIN,
    };

    const managerUser: AuthenticatedAdmin = {
      id: '11111111-1111-4000-8000-000000000003',
      email: 'manager@example.com',
      role: Role.MANAGER,
    };

    const superAdminUser: AuthenticatedAdmin = {
      id: '11111111-1111-4000-8000-000000000004',
      email: 'superadmin@example.com',
      role: Role.SUPER_ADMIN,
    };

    beforeAll(async () => {
      const dbUrl = process.env.DATABASE_URL || '';
      if (!dbUrl.includes('vipnails_isolated') || dbUrl.includes(':5432')) {
        throw new Error(
          `Integration test rejected unsafe DATABASE_URL "${dbUrl}". Must point to isolated DB (e.g. vipnails_isolated on port 5439), never dev port 5432!`,
        );
      }

      prisma = new PrismaClient({
        datasources: {
          db: {
            url: dbUrl,
          },
        },
      });
      await prisma.$connect();

      webPushSender = new WebPushSenderService();
      pushSubscriptionService = new PushSubscriptionService(
        prisma as any,
        webPushSender,
      );
      adminNotificationsService = new AdminNotificationsService(prisma as any);
      adminNotificationsController = new AdminNotificationsController(
        adminNotificationsService,
        pushSubscriptionService,
      );
    });

    afterAll(async () => {
      await prisma.$disconnect();
    });

    beforeEach(async () => {
      await prisma.pushDelivery.deleteMany({});
      await prisma.notificationRecipient.deleteMany({});
      await prisma.notificationPreference.deleteMany({});
      await prisma.notification.deleteMany({});
      await prisma.notificationOutbox.deleteMany({});
      await prisma.pushSubscription.deleteMany({});
      await prisma.adminUser.deleteMany({});

      // Seed test admins
      await prisma.adminUser.createMany({
        data: [
          {
            id: adminA.id,
            email: adminA.email,
            role: adminA.role,
            isActive: true,
          },
          {
            id: adminB.id,
            email: adminB.email,
            role: adminB.role,
            isActive: true,
          },
          {
            id: managerUser.id,
            email: managerUser.email,
            role: managerUser.role,
            isActive: true,
          },
          {
            id: superAdminUser.id,
            email: superAdminUser.email,
            role: superAdminUser.role,
            isActive: true,
          },
        ],
      });
    });

    it('Test 1 (Cursor Pagination & Filtering): Accurately traverses 25 notifications (10 -> 10 -> 5) with zero duplicates or omissions', async () => {
      const baseTime = new Date('2026-11-24T12:00:00Z').getTime();

      // Seed 25 notifications with staggered timestamps and mixed categories
      for (let i = 0; i < 25; i++) {
        const createdAt = new Date(baseTime + i * 1000);
        const isSecurity = i % 5 === 0;
        const isRead = i % 3 === 0;

        const notif = await prisma.notification.create({
          data: {
            eventType: isSecurity
              ? NOTIFICATION_EVENT_TYPES.SECURITY_ACCOUNT_LOCKED
              : 'APPOINTMENT_CREATED',
            category: isSecurity
              ? NotificationCategory.SECURITY
              : NotificationCategory.APPOINTMENT,
            title: `Notification ${i + 1}`,
            body: `Body ${i + 1}`,
            createdAt,
          },
        });

        await prisma.notificationRecipient.create({
          data: {
            notificationId: notif.id,
            adminUserId: adminA.id,
            isRead,
            readAt: isRead ? createdAt : null,
            createdAt,
          },
        });
      }

      // Page 1 (limit: 10)
      const page1 = await adminNotificationsController.listNotifications(
        adminA,
        {
          limit: 10,
        },
      );
      expect(page1.items).toHaveLength(10);
      expect(page1.hasMore).toBe(true);
      expect(page1.nextCursor).toBeDefined();

      // Page 2 (limit: 10)
      const page2 = await adminNotificationsController.listNotifications(
        adminA,
        {
          limit: 10,
          cursor: page1.nextCursor!,
        },
      );
      expect(page2.items).toHaveLength(10);
      expect(page2.hasMore).toBe(true);
      expect(page2.nextCursor).toBeDefined();

      // Page 3 (limit: 10) -> Should return remaining 5 items and hasMore = false
      const page3 = await adminNotificationsController.listNotifications(
        adminA,
        {
          limit: 10,
          cursor: page2.nextCursor!,
        },
      );
      expect(page3.items).toHaveLength(5);
      expect(page3.hasMore).toBe(false);
      expect(page3.nextCursor).toBeNull();

      // Verify 0 duplicates and 0 omissions
      const allRetrievedIds = [
        ...page1.items.map((i) => i.id),
        ...page2.items.map((i) => i.id),
        ...page3.items.map((i) => i.id),
      ];
      expect(allRetrievedIds).toHaveLength(25);
      const uniqueIds = new Set(allRetrievedIds);
      expect(uniqueIds.size).toBe(25);

      // Verify strictly descending order
      for (let k = 0; k < allRetrievedIds.length - 1; k++) {
        const curItem = [...page1.items, ...page2.items, ...page3.items][k];
        const nextItem = [...page1.items, ...page2.items, ...page3.items][
          k + 1
        ];
        expect(curItem.createdAt.getTime()).toBeGreaterThanOrEqual(
          nextItem.createdAt.getTime(),
        );
      }

      // Test filter category: SECURITY only (indices 0, 5, 10, 15, 20 -> total 5 items)
      const securityPage = await adminNotificationsController.listNotifications(
        adminA,
        {
          category: NotificationCategory.SECURITY,
          limit: 50,
        },
      );
      expect(securityPage.items).toHaveLength(5);
      expect(
        securityPage.items.every(
          (it) => it.category === NotificationCategory.SECURITY,
        ),
      ).toBe(true);

      // Test filter unreadOnly
      const unreadPage = await adminNotificationsController.listNotifications(
        adminA,
        {
          unreadOnly: true,
          limit: 50,
        },
      );
      expect(unreadPage.items.every((it) => it.isRead === false)).toBe(true);
    });

    it('Test 2 (Cross-Admin Isolation): Ensures Admin B cannot view, count, mark read, or revoke Admin A data', async () => {
      // Seed notification and subscription for Admin A
      const notif = await prisma.notification.create({
        data: {
          eventType: 'APPOINTMENT_CREATED',
          category: NotificationCategory.APPOINTMENT,
          title: 'Admin A Only',
          body: 'Confidential',
        },
      });

      await prisma.notificationRecipient.create({
        data: {
          notificationId: notif.id,
          adminUserId: adminA.id,
          isRead: false,
        },
      });

      const subA = await prisma.pushSubscription.create({
        data: {
          adminUserId: adminA.id,
          endpoint: 'https://fcm.googleapis.com/fcm/send/sub-isolated-a',
          p256dh: 'p256-a',
          auth: 'auth-a',
        },
      });

      // 1. Admin B lists notifications -> empty
      const listB = await adminNotificationsController.listNotifications(
        adminB,
        {
          limit: 10,
        },
      );
      expect(listB.items).toHaveLength(0);

      // 2. Admin B unread count -> 0
      const countB = await adminNotificationsController.getUnreadCount(adminB);
      expect(countB.unreadCount).toBe(0);

      // 3. Admin B attempts markRead on Admin A notification -> 404
      await expect(
        adminNotificationsController.markRead(adminB, notif.id),
      ).rejects.toThrow(NotFoundException);

      // 4. Admin B attempts to revoke Admin A push subscription -> 404
      await expect(
        adminNotificationsController.revokePushSubscription(adminB, subA.id),
      ).rejects.toThrow(NotFoundException);
    });

    it('Test 3 (Idempotent Mark Read & Mark All Read): Preserves readAt on duplicate calls and decrements count accurately', async () => {
      const notifs = await Promise.all([
        prisma.notification.create({
          data: {
            eventType: 'APPOINTMENT_CREATED',
            category: NotificationCategory.APPOINTMENT,
            title: 'Appt 1',
            body: 'B1',
          },
        }),
        prisma.notification.create({
          data: {
            eventType: 'APPOINTMENT_CREATED',
            category: NotificationCategory.APPOINTMENT,
            title: 'Appt 2',
            body: 'B2',
          },
        }),
        prisma.notification.create({
          data: {
            eventType: NOTIFICATION_EVENT_TYPES.SECURITY_ACCOUNT_LOCKED,
            category: NotificationCategory.SECURITY,
            title: 'Sec 1',
            body: 'B3',
          },
        }),
      ]);

      for (const n of notifs) {
        await prisma.notificationRecipient.create({
          data: {
            notificationId: n.id,
            adminUserId: adminA.id,
            isRead: false,
          },
        });
      }

      expect(
        (await adminNotificationsController.getUnreadCount(adminA)).unreadCount,
      ).toBe(3);

      // 1. Mark read first notification
      const res1 = await adminNotificationsController.markRead(
        adminA,
        notifs[0].id,
      );
      expect(res1.isRead).toBe(true);
      expect(res1.readAt).toBeDefined();
      expect(
        (await adminNotificationsController.getUnreadCount(adminA)).unreadCount,
      ).toBe(2);

      // 2. Idempotent repeated call on first notification: readAt must be identical
      const res2 = await adminNotificationsController.markRead(
        adminA,
        notifs[0].id,
      );
      expect(res2.isRead).toBe(true);
      expect(res2.readAt!.getTime()).toBe(res1.readAt!.getTime());
      expect(
        (await adminNotificationsController.getUnreadCount(adminA)).unreadCount,
      ).toBe(2);

      // 3. Mark all read scoped to APPOINTMENT -> Only notifs[1] should be updated
      const markCategoryRes = await adminNotificationsController.markAllRead(
        adminA,
        { category: NotificationCategory.APPOINTMENT },
      );
      expect(markCategoryRes.updatedCount).toBe(1);
      expect(
        (await adminNotificationsController.getUnreadCount(adminA)).unreadCount,
      ).toBe(
        1, // The SECURITY item is still unread
      );

      // 4. Mark all read unscoped -> notifs[2] updated, count becomes 0
      const markAllRes = await adminNotificationsController.markAllRead(
        adminA,
        {},
      );
      expect(markAllRes.updatedCount).toBe(1);
      expect(
        (await adminNotificationsController.getUnreadCount(adminA)).unreadCount,
      ).toBe(0);
    });

    it('Test 4 (Role-Aware Preferences): Manager receives only APPOINTMENT, 403 on forbidden category, SuperAdmin can configure all 3', async () => {
      // 1. MANAGER: getPreferences gives only APPOINTMENT
      const managerPrefs =
        await adminNotificationsController.getPreferences(managerUser);
      expect(managerPrefs.preferences).toEqual([
        {
          category: NotificationCategory.APPOINTMENT,
          inAppEnabled: true,
          pushEnabled: true,
          quietHoursStart: null,
          quietHoursEnd: null,
        },
      ]);

      // 2. MANAGER: updatePreferences with SECURITY -> 403 Forbidden
      await expect(
        adminNotificationsController.updatePreferences(managerUser, {
          preferences: [
            {
              category: NotificationCategory.SECURITY,
              inAppEnabled: false,
              pushEnabled: false,
            },
          ],
        }),
      ).rejects.toThrow(ForbiddenException);

      // 3. SUPER_ADMIN: can configure all 3 categories
      const superAdminUpdate =
        await adminNotificationsController.updatePreferences(superAdminUser, {
          preferences: [
            {
              category: NotificationCategory.APPOINTMENT,
              inAppEnabled: true,
              pushEnabled: false,
            },
            {
              category: NotificationCategory.SECURITY,
              inAppEnabled: false,
              pushEnabled: true,
            },
            {
              category: NotificationCategory.SYSTEM,
              inAppEnabled: true,
              pushEnabled: true,
            },
          ],
        });

      expect(superAdminUpdate.preferences).toHaveLength(3);
      const apptPref = superAdminUpdate.preferences.find(
        (p) => p.category === NotificationCategory.APPOINTMENT,
      );
      expect(apptPref?.pushEnabled).toBe(false);

      // 4. Verify persisted in DB
      const persisted =
        await adminNotificationsController.getPreferences(superAdminUser);
      expect(
        persisted.preferences.find(
          (p) => p.category === NotificationCategory.SECURITY,
        )?.inAppEnabled,
      ).toBe(false);
    });

    it('Test 5 (Push Subscription API Flow & 409 Anti-Hijacking): Sanitizes response, enforces 409 on shared endpoint, and cancels deliveries on revoke', async () => {
      const endpoint =
        'https://fcm.googleapis.com/fcm/send/shared-device-test-token';
      const mockReq = { headers: { 'user-agent': 'Chrome/120.0' } } as any;

      // 1. Admin A registers subscription
      const regA = await adminNotificationsController.registerPushSubscription(
        adminA,
        {
          endpoint,
          keys: { p256dh: 'p256dh-secret', auth: 'auth-secret' },
          deviceLabel: 'Admin A MacBook',
        },
        mockReq,
      );

      expect(regA.id).toBeDefined();
      expect(regA.adminUserId).toBe(adminA.id);
      expect(regA.deviceLabel).toBe('Admin A MacBook');
      expect(regA.userAgent).toBe('Chrome/120.0');
      // Ensure cryptographic secrets are NEVER leaked in response
      expect((regA as any).p256dh).toBeUndefined();
      expect((regA as any).auth).toBeUndefined();

      // 2. Admin B attempts to register the same endpoint -> 409 Conflict
      await expect(
        adminNotificationsController.registerPushSubscription(
          adminB,
          {
            endpoint,
            keys: { p256dh: 'p256dh-b', auth: 'auth-b' },
          },
          mockReq,
        ),
      ).rejects.toThrow(ConflictException);

      // 3. Create a pending delivery for this subscription
      const notif = await prisma.notification.create({
        data: {
          eventType: 'APPOINTMENT_CREATED',
          category: NotificationCategory.APPOINTMENT,
          title: 'Delivery for Sub A',
          body: 'Details',
        },
      });

      const del = await prisma.pushDelivery.create({
        data: {
          notificationId: notif.id,
          pushSubscriptionId: regA.id,
          status: PushDeliveryStatus.PENDING,
        },
      });

      // 4. Admin A revokes subscription -> subscription REVOKED, delivery CANCELLED
      const revokeRes =
        await adminNotificationsController.revokePushSubscription(
          adminA,
          regA.id,
        );
      expect(revokeRes.status).toBe(SubscriptionStatus.REVOKED);

      const savedDel = await prisma.pushDelivery.findUniqueOrThrow({
        where: { id: del.id },
      });
      expect(savedDel.status).toBe(PushDeliveryStatus.CANCELLED);
      expect(savedDel.lastError).toContain('Subscription revoked by user');
    });

    it('Test 6 (Current-Role Historical Filtering on Role Downgrade & Upgrade): Enforces immediate category visibility across list, cursor, unreadCount, markRead, and markAllRead without deleting historical rows', async () => {
      const t0 = new Date('2026-11-24T12:00:00Z').getTime();

      // Seed 1 APPOINTMENT, 1 SECURITY, and 1 SYSTEM historical unread notification for superAdminUser
      const apptNotif = await prisma.notification.create({
        data: {
          eventType: 'APPOINTMENT_CREATED',
          category: NotificationCategory.APPOINTMENT,
          title: 'New Appointment Booked',
          body: 'New appointment received. Open Appointments to view details.',
          createdAt: new Date(t0),
        },
      });
      const secNotif = await prisma.notification.create({
        data: {
          eventType: 'SECURITY_ACCOUNT_LOCKED',
          category: NotificationCategory.SECURITY,
          title: 'Security Alert: Admin Account Locked',
          body: 'An admin account has been temporarily locked. Open Admin Users to review.',
          createdAt: new Date(t0 + 1000),
        },
      });
      const sysNotif = await prisma.notification.create({
        data: {
          eventType: 'SYSTEM_BACKUP_FAILED',
          category: NotificationCategory.SYSTEM,
          title: 'System Alert: Backup Failed',
          body: 'Automated database backup failed. Open System Monitoring to inspect logs.',
          createdAt: new Date(t0 + 2000),
        },
      });

      await prisma.notificationRecipient.createMany({
        data: [
          {
            notificationId: apptNotif.id,
            adminUserId: superAdminUser.id,
            isRead: false,
            createdAt: new Date(t0),
          },
          {
            notificationId: secNotif.id,
            adminUserId: superAdminUser.id,
            isRead: false,
            createdAt: new Date(t0 + 1000),
          },
          {
            notificationId: sysNotif.id,
            adminUserId: superAdminUser.id,
            isRead: false,
            createdAt: new Date(t0 + 2000),
          },
        ],
      });

      // 1. As SUPER_ADMIN: sees all 3 categories and unreadCount = 3
      expect(
        (await adminNotificationsController.getUnreadCount(superAdminUser))
          .unreadCount,
      ).toBe(3);
      const superPage = await adminNotificationsController.listNotifications(
        superAdminUser,
        { limit: 10 },
      );
      expect(superPage.items.map((i) => i.category)).toEqual([
        NotificationCategory.SYSTEM,
        NotificationCategory.SECURITY,
        NotificationCategory.APPOINTMENT,
      ]);

      // 2. Downgrade SUPER_ADMIN -> ADMIN in DB and session principal
      await prisma.adminUser.update({
        where: { id: superAdminUser.id },
        data: { role: Role.ADMIN },
      });
      const downgradedToAdmin: AuthenticatedAdmin = {
        ...superAdminUser,
        role: Role.ADMIN,
      };

      expect(
        (await adminNotificationsController.getUnreadCount(downgradedToAdmin))
          .unreadCount,
      ).toBe(2);

      const adminPage1 = await adminNotificationsController.listNotifications(
        downgradedToAdmin,
        { limit: 1 },
      );
      expect(adminPage1.items).toHaveLength(1);
      expect(adminPage1.items[0].category).toBe(NotificationCategory.SECURITY);
      expect(adminPage1.hasMore).toBe(true);

      const adminPage2 = await adminNotificationsController.listNotifications(
        downgradedToAdmin,
        { limit: 5, cursor: adminPage1.nextCursor! },
      );
      expect(adminPage2.items).toHaveLength(1);
      expect(adminPage2.items[0].category).toBe(
        NotificationCategory.APPOINTMENT,
      );
      expect(adminPage2.hasMore).toBe(false);

      await expect(
        adminNotificationsController.listNotifications(downgradedToAdmin, {
          limit: 10,
          category: NotificationCategory.SYSTEM,
        }),
      ).rejects.toThrow(ForbiddenException);

      await expect(
        adminNotificationsController.markRead(downgradedToAdmin, sysNotif.id),
      ).rejects.toThrow(NotFoundException);

      await expect(
        adminNotificationsController.markAllRead(downgradedToAdmin, {
          category: NotificationCategory.SYSTEM,
        }),
      ).rejects.toThrow(ForbiddenException);

      // 3. Downgrade further ADMIN -> MANAGER
      await prisma.adminUser.update({
        where: { id: superAdminUser.id },
        data: { role: Role.MANAGER },
      });
      const downgradedToManager: AuthenticatedAdmin = {
        ...superAdminUser,
        role: Role.MANAGER,
      };

      expect(
        (await adminNotificationsController.getUnreadCount(downgradedToManager))
          .unreadCount,
      ).toBe(1);
      const managerList = await adminNotificationsController.listNotifications(
        downgradedToManager,
        { limit: 10 },
      );
      expect(managerList.items.map((i) => i.category)).toEqual([
        NotificationCategory.APPOINTMENT,
      ]);
      // Filtering ?category=SECURITY as MANAGER scopes safely via recipient-specific visibility and excludes unrelated SECURITY alerts
      const managerSecList =
        await adminNotificationsController.listNotifications(
          downgradedToManager,
          {
            limit: 10,
            category: NotificationCategory.SECURITY,
          },
        );
      expect(managerSecList.items).toEqual([]);
      await expect(
        adminNotificationsController.listNotifications(downgradedToManager, {
          limit: 10,
          category: NotificationCategory.SYSTEM,
        }),
      ).rejects.toThrow(ForbiddenException);
      await expect(
        adminNotificationsController.markRead(downgradedToManager, secNotif.id),
      ).rejects.toThrow(NotFoundException);

      // markAllRead as MANAGER marks ONLY the 1 permitted APPOINTMENT item read
      const managerMarkAll = await adminNotificationsController.markAllRead(
        downgradedToManager,
        {},
      );
      expect(managerMarkAll.updatedCount).toBe(1);
      expect(
        (await adminNotificationsController.getUnreadCount(downgradedToManager))
          .unreadCount,
      ).toBe(0);

      // Historical rows MUST remain preserved in DB
      const totalRecipientRows = await prisma.notificationRecipient.count({
        where: { adminUserId: superAdminUser.id },
      });
      expect(totalRecipientRows).toBe(3);

      // 4. Upgrade back MANAGER -> SUPER_ADMIN: preserved unread SECURITY and SYSTEM items become visible again
      await prisma.adminUser.update({
        where: { id: superAdminUser.id },
        data: { role: Role.SUPER_ADMIN },
      });
      expect(
        (await adminNotificationsController.getUnreadCount(superAdminUser))
          .unreadCount,
      ).toBe(2);
      const upgradedUnread =
        await adminNotificationsController.listNotifications(superAdminUser, {
          limit: 10,
          unreadOnly: true,
        });
      expect(upgradedUnread.items.map((i) => i.category)).toEqual([
        NotificationCategory.SYSTEM,
        NotificationCategory.SECURITY,
      ]);
    });

    it('Test 7 (Pre-Phase H): Directly affected admin receives account security alerts across worker/API with push gating, deduplication, and strict recipient isolation', async () => {
      const formatter = new NotificationContentFormatter();
      const resolver = new NotificationRecipientResolverService(prisma as any);
      const outboxProcessor = new NotificationOutboxProcessorService(
        prisma as any,
        formatter,
        resolver,
      );

      // Seed push subscriptions across roles:
      // - superAdminUser: ACTIVE
      // - adminA: ACTIVE
      // - adminB: NO subscription
      // - managerUser: ACTIVE + REVOKED
      await prisma.pushSubscription.createMany({
        data: [
          {
            id: '44444444-4444-4000-8000-000000000001',
            adminUserId: superAdminUser.id,
            endpoint: 'https://fcm.googleapis.com/fcm/send/preh-super',
            p256dh: 'p-super',
            auth: 'a-super',
            status: SubscriptionStatus.ACTIVE,
          },
          {
            id: '44444444-4444-4000-8000-000000000002',
            adminUserId: adminA.id,
            endpoint: 'https://fcm.googleapis.com/fcm/send/preh-admin-a',
            p256dh: 'p-admin-a',
            auth: 'a-admin-a',
            status: SubscriptionStatus.ACTIVE,
          },
          {
            id: '44444444-4444-4000-8000-000000000003',
            adminUserId: managerUser.id,
            endpoint: 'https://fcm.googleapis.com/fcm/send/preh-mgr-active',
            p256dh: 'p-mgr-1',
            auth: 'a-mgr-1',
            status: SubscriptionStatus.ACTIVE,
          },
          {
            id: '44444444-4444-4000-8000-000000000004',
            adminUserId: managerUser.id,
            endpoint: 'https://fcm.googleapis.com/fcm/send/preh-mgr-revoked',
            p256dh: 'p-mgr-2',
            auth: 'a-mgr-2',
            status: SubscriptionStatus.REVOKED,
            revokedAt: new Date(),
          },
        ],
      });

      // Helper to enqueue and process an outbox event through the real outbox processor
      const emitAndProcess = async (params: {
        id: string;
        eventType: string;
        deduplicationKey: string;
        payload: Record<string, unknown>;
      }) => {
        const created = await prisma.notificationOutbox.create({
          data: {
            id: params.id,
            eventType: params.eventType,
            deduplicationKey: params.deduplicationKey,
            payload: params.payload as any,
            status: 'CLAIMED',
            claimedAt: new Date(),
            claimExpiresAt: new Date(Date.now() + 60_000),
            scheduledAt: new Date(),
          },
        });
        const processed = await outboxProcessor.processItem(created);
        expect(processed).toBe(true);
        return prisma.notification.findUniqueOrThrow({
          where: { outboxId: created.id },
          include: { recipients: true, pushDeliveries: true },
        });
      };

      // Scenario A: MANAGER promoted -> ADMIN (actor = superAdminUser, target = managerUser)
      await prisma.adminUser.update({
        where: { id: managerUser.id },
        data: { role: Role.ADMIN },
      });
      const promotedNotif = await emitAndProcess({
        id: '55555555-5555-4000-8000-000000000001',
        eventType: NOTIFICATION_EVENT_TYPES.SECURITY_ADMIN_ROLE_CHANGED,
        deduplicationKey: 'preh:role:mgr-to-admin',
        payload: {
          actorAdminId: superAdminUser.id,
          targetAdminUserId: managerUser.id,
          targetAdminEmail: managerUser.email,
          previousRole: Role.MANAGER,
          newRole: Role.ADMIN,
        },
      });
      expect(promotedNotif.recipients.map((r) => r.adminUserId).sort()).toEqual(
        [managerUser.id, superAdminUser.id].sort(),
      );
      // Actor superAdminUser self-push is suppressed; managerUser gets ACTIVE sub ONLY (REVOKED excluded)
      expect(
        promotedNotif.pushDeliveries.map((d) => d.pushSubscriptionId),
      ).toEqual(['44444444-4444-4000-8000-000000000003']);

      // Scenario B: ADMIN (adminB, no push subscription) downgraded -> MANAGER
      await prisma.adminUser.update({
        where: { id: adminB.id },
        data: { role: Role.MANAGER },
      });
      const demotedNotif = await emitAndProcess({
        id: '55555555-5555-4000-8000-000000000002',
        eventType: NOTIFICATION_EVENT_TYPES.SECURITY_ADMIN_ROLE_CHANGED,
        deduplicationKey: 'preh:role:adminb-to-mgr',
        payload: {
          actorAdminId: superAdminUser.id,
          targetAdminUserId: adminB.id,
          targetAdminEmail: adminB.email,
          previousRole: Role.ADMIN,
          newRole: Role.MANAGER,
        },
      });
      expect(demotedNotif.recipients.map((r) => r.adminUserId).sort()).toEqual(
        [adminB.id, superAdminUser.id].sort(),
      );
      expect(demotedNotif.pushDeliveries).toEqual([]);

      // Scenario C: Unrelated adminA (ADMIN) does NOT see promotedNotif or demotedNotif
      expect(
        (await adminNotificationsController.getUnreadCount(adminA)).unreadCount,
      ).toBe(0);
      await expect(
        adminNotificationsController.markRead(adminA, demotedNotif.id),
      ).rejects.toThrow(NotFoundException);

      // Scenario D: Downgraded adminB (MANAGER) sees ONLY own demotion alert (even via ?category=SECURITY), never SYSTEM or unrelated SECURITY
      const adminBAsManager: AuthenticatedAdmin = {
        ...adminB,
        role: Role.MANAGER,
      };
      expect(
        (await adminNotificationsController.getUnreadCount(adminBAsManager))
          .unreadCount,
      ).toBe(1);
      const adminBList = await adminNotificationsController.listNotifications(
        adminBAsManager,
        { limit: 10, category: NotificationCategory.SECURITY },
      );
      expect(adminBList.items.map((i) => i.notificationId)).toEqual([
        demotedNotif.id,
      ]);
      await expect(
        adminNotificationsController.listNotifications(adminBAsManager, {
          limit: 10,
          category: NotificationCategory.SYSTEM,
        }),
      ).rejects.toThrow(ForbiddenException);
      await expect(
        adminNotificationsController.markRead(
          adminBAsManager,
          promotedNotif.id,
        ),
      ).rejects.toThrow(NotFoundException);

      // markAllRead({ category: SECURITY }) marks ONLY adminB's own direct target alert read
      const markAllSecRes = await adminNotificationsController.markAllRead(
        adminBAsManager,
        { category: NotificationCategory.SECURITY },
      );
      expect(markAllSecRes.updatedCount).toBe(1);
      expect(
        (await adminNotificationsController.getUnreadCount(adminBAsManager))
          .unreadCount,
      ).toBe(0);

      // Scenario E: Deactivated target (adminA isActive=false) receives In-App recipient record, ZERO push deliveries
      await prisma.adminUser.update({
        where: { id: adminA.id },
        data: { isActive: false },
      });
      const deactNotif = await emitAndProcess({
        id: '55555555-5555-4000-8000-000000000003',
        eventType: NOTIFICATION_EVENT_TYPES.SECURITY_ADMIN_DEACTIVATED,
        deduplicationKey: 'preh:deact:admina',
        payload: {
          actorAdminId: superAdminUser.id,
          targetAdminUserId: adminA.id,
          targetAdminEmail: adminA.email,
        },
      });
      expect(deactNotif.recipients.map((r) => r.adminUserId).sort()).toEqual(
        [adminA.id, superAdminUser.id].sort(),
      );
      expect(deactNotif.pushDeliveries).toEqual([]);

      // Scenario F: Locked MANAGER target (adminB lockedUntil > now) receives In-App alongside active unlocked SUPER_ADMIN + ADMIN (managerUser)
      await prisma.adminUser.update({
        where: { id: adminB.id },
        data: { lockedUntil: new Date(Date.now() + 15 * 60_000) },
      });
      const lockNotif = await emitAndProcess({
        id: '55555555-5555-4000-8000-000000000004',
        eventType: NOTIFICATION_EVENT_TYPES.SECURITY_ACCOUNT_LOCKED,
        deduplicationKey: 'preh:lock:adminb',
        payload: {
          adminUserId: adminB.id,
          adminEmail: adminB.email,
          failedAttempts: 5,
          lockedUntil: new Date(Date.now() + 15 * 60_000).toISOString(),
        },
      });
      expect(lockNotif.recipients.map((r) => r.adminUserId).sort()).toEqual(
        [adminB.id, managerUser.id, superAdminUser.id].sort(),
      );
      // Active unlocked SUPER_ADMIN + ADMIN get push; locked adminB and inactive adminA get none
      expect(
        lockNotif.pushDeliveries.map((d) => d.pushSubscriptionId).sort(),
      ).toEqual([
        '44444444-4444-4000-8000-000000000001',
        '44444444-4444-4000-8000-000000000003',
      ]);

      // Scenario G: Deduplication + self-push suppression when actor === target === superAdminUser
      const selfNotif = await emitAndProcess({
        id: '55555555-5555-4000-8000-000000000005',
        eventType: NOTIFICATION_EVENT_TYPES.SECURITY_ADMIN_ROLE_CHANGED,
        deduplicationKey: 'preh:self:super',
        payload: {
          actorAdminId: superAdminUser.id,
          targetAdminUserId: superAdminUser.id,
          targetAdminEmail: superAdminUser.email,
          previousRole: Role.ADMIN,
          newRole: Role.SUPER_ADMIN,
        },
      });
      expect(selfNotif.recipients.map((r) => r.adminUserId)).toEqual([
        superAdminUser.id,
      ]);
      expect(selfNotif.pushDeliveries).toEqual([]);
    });
  },
);
