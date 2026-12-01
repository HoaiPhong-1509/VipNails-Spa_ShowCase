import {
  PrismaClient,
  Role,
  OutboxStatus,
  NotificationCategory,
  SubscriptionStatus,
  PushDeliveryStatus,
} from '@prisma/client';
import { NotificationOutboxProcessorService } from './services/notification-outbox-processor.service';
import { NotificationContentFormatter } from './formatters/notification-content.formatter';
import { NotificationRecipientResolverService } from './services/notification-recipient-resolver.service';
import { NotificationOutboxWorker } from './workers/notification-outbox.worker';
import { NOTIFICATION_EVENT_TYPES } from './contracts/notification-events';

const describeIntegration =
  process.env.RUN_ISOLATED_DB_TESTS === 'true' ? describe : describe.skip;

describeIntegration(
  'Notification Outbox Worker PostgreSQL 16 Isolated Integration Tests',
  () => {
    let prisma: PrismaClient;
    let formatter: NotificationContentFormatter;
    let resolver: NotificationRecipientResolverService;
    let processor: NotificationOutboxProcessorService;
    let worker: NotificationOutboxWorker;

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

      formatter = new NotificationContentFormatter();
      resolver = new NotificationRecipientResolverService(prisma as any);
      processor = new NotificationOutboxProcessorService(
        prisma as any,
        formatter,
        resolver,
      );
      worker = new NotificationOutboxWorker(processor);
    });

    afterAll(async () => {
      await worker.beforeApplicationShutdown();
      await prisma.$disconnect();
    });

    it('Test 1 (Full E2E Fan-out + Actor Option 3 + Multi-device): Correctly fans out to In-App and Push while suppressing Actor push', async () => {
      const superAdminId = '11111111-1111-4000-8000-000000000001';
      const adminId = '11111111-1111-4000-8000-000000000002';
      const managerId = '11111111-1111-4000-8000-000000000003';
      const inactiveAdminId = '11111111-1111-4000-8000-000000000004';
      const outboxId = '22222222-2222-4000-8000-000000000001';

      // 1. Clean up potential leftovers
      await prisma.pushDelivery.deleteMany({});
      await prisma.notificationRecipient.deleteMany({});
      await prisma.notification.deleteMany({});
      await prisma.notificationOutbox.deleteMany({});
      await prisma.pushSubscription.deleteMany({});
      await prisma.adminUser.deleteMany({});

      // 2. Seed Admins
      await prisma.adminUser.createMany({
        data: [
          {
            id: superAdminId,
            email: 'super_actor@example.com',
            role: Role.SUPER_ADMIN,
            isActive: true,
          },
          {
            id: adminId,
            email: 'regular_admin@example.com',
            role: Role.ADMIN,
            isActive: true,
          },
          {
            id: managerId,
            email: 'manager@example.com',
            role: Role.MANAGER,
            isActive: true,
          },
          {
            id: inactiveAdminId,
            email: 'inactive@example.com',
            role: Role.ADMIN,
            isActive: false, // Inactive: must be excluded
          },
        ],
      });

      // 3. Seed Push Subscriptions
      // SuperAdmin (Actor) has 2 ACTIVE devices
      await prisma.pushSubscription.createMany({
        data: [
          {
            id: '33333333-3333-4000-8000-000000000001',
            adminUserId: superAdminId,
            endpoint: 'https://push.example.com/super-desktop',
            p256dh: 'p256dh-super-1',
            auth: 'auth-super-1',
            status: SubscriptionStatus.ACTIVE,
          },
          {
            id: '33333333-3333-4000-8000-000000000002',
            adminUserId: superAdminId,
            endpoint: 'https://push.example.com/super-mobile',
            p256dh: 'p256dh-super-2',
            auth: 'auth-super-2',
            status: SubscriptionStatus.ACTIVE,
          },
          // Admin has 2 ACTIVE + 1 REVOKED device
          {
            id: '33333333-3333-4000-8000-000000000003',
            adminUserId: adminId,
            endpoint: 'https://push.example.com/admin-desktop',
            p256dh: 'p256dh-admin-1',
            auth: 'auth-admin-1',
            status: SubscriptionStatus.ACTIVE,
          },
          {
            id: '33333333-3333-4000-8000-000000000004',
            adminUserId: adminId,
            endpoint: 'https://push.example.com/admin-phone',
            p256dh: 'p256dh-admin-2',
            auth: 'auth-admin-2',
            status: SubscriptionStatus.ACTIVE,
          },
          {
            id: '33333333-3333-4000-8000-000000000005',
            adminUserId: adminId,
            endpoint: 'https://push.example.com/admin-old-tablet',
            p256dh: 'p256dh-admin-revoked',
            auth: 'auth-admin-revoked',
            status: SubscriptionStatus.REVOKED, // Revoked: must be excluded
          },
          // Manager has 1 ACTIVE device
          {
            id: '33333333-3333-4000-8000-000000000006',
            adminUserId: managerId,
            endpoint: 'https://push.example.com/manager-tablet',
            p256dh: 'p256dh-mgr-1',
            auth: 'auth-mgr-1',
            status: SubscriptionStatus.ACTIVE,
          },
        ],
      });

      // 4. Seed Outbox item (Staff appointment created by superAdminId as actor)
      await prisma.notificationOutbox.create({
        data: {
          id: outboxId,
          eventType: NOTIFICATION_EVENT_TYPES.APPOINTMENT_ADMIN_CREATED,
          deduplicationKey: `appt:admin_created:${outboxId}`,
          payload: {
            appointmentId: '44444444-4444-4000-8000-000000000001',
            customerName: 'Alice Green',
            customerPhone: '5551234567',
            startAt: '2026-11-26 10:00 AM',
            partySize: 2,
            serviceCount: 2,
            actorAdminId: superAdminId, // Actor Option 3
          },
          status: OutboxStatus.PENDING,
          retryCount: 0,
          maxRetries: 3,
          scheduledAt: new Date(),
        },
      });

      // 5. Execute worker cycle
      const claimedCount = await worker.pollOnce();
      expect(claimedCount).toBe(1);

      // 6. Assert Outbox status
      const outboxAfter = await prisma.notificationOutbox.findUnique({
        where: { id: outboxId },
      });
      expect(outboxAfter?.status).toBe(OutboxStatus.PROCESSED);
      expect(outboxAfter?.processedAt).not.toBeNull();
      expect(outboxAfter?.claimedAt).toBeNull();
      expect(outboxAfter?.claimExpiresAt).toBeNull();

      // 7. Assert Notification record
      const notif = await prisma.notification.findUnique({
        where: { outboxId },
        include: {
          recipients: true,
          pushDeliveries: true,
        },
      });
      expect(notif).not.toBeNull();
      expect(notif?.title).toBe('Appointment Scheduled by Staff');
      expect(notif?.category).toBe(NotificationCategory.APPOINTMENT);

      // 8. Assert In-App Recipients: SUPER_ADMIN (actor), ADMIN, MANAGER (total 3, inactive excluded)
      const recipientAdminIds = notif!.recipients.map((r) => r.adminUserId);
      expect(recipientAdminIds).toHaveLength(3);
      expect(recipientAdminIds).toContain(superAdminId);
      expect(recipientAdminIds).toContain(adminId);
      expect(recipientAdminIds).toContain(managerId);
      expect(recipientAdminIds).not.toContain(inactiveAdminId);

      // 9. Assert Push Deliveries:
      // Regular admin (2 active devices) + Manager (1 active device) = 3 total
      // SuperAdmin actor = 0 (Actor Option 3 suppression)
      // Revoked device = 0
      expect(notif!.pushDeliveries).toHaveLength(3);
      const pushSubIds = notif!.pushDeliveries.map((p) => p.pushSubscriptionId);
      expect(pushSubIds).toContain('33333333-3333-4000-8000-000000000003');
      expect(pushSubIds).toContain('33333333-3333-4000-8000-000000000004');
      expect(pushSubIds).toContain('33333333-3333-4000-8000-000000000006');
      expect(pushSubIds).not.toContain('33333333-3333-4000-8000-000000000001'); // Actor device excluded
      expect(pushSubIds).not.toContain('33333333-3333-4000-8000-000000000002'); // Actor device excluded
      expect(pushSubIds).not.toContain('33333333-3333-4000-8000-000000000005'); // Revoked device excluded

      // All push deliveries start in PENDING
      notif!.pushDeliveries.forEach((d) => {
        expect(d.status).toBe(PushDeliveryStatus.PENDING);
        expect(d.attemptCount).toBe(0);
        expect(d.maxAttempts).toBe(3);
      });
    });

    it('Test 2 (Direct Target & Role Matrix): SECURITY_ADMIN_ROLE_CHANGED is delivered to SUPER_ADMIN + directly affected target', async () => {
      const superAdminId = '11111111-1111-4000-8000-000000000001';
      const targetAdminId = '11111111-1111-4000-8000-000000000002';
      const outboxId = '22222222-2222-4000-8000-000000000002';

      await prisma.notificationOutbox.create({
        data: {
          id: outboxId,
          eventType: NOTIFICATION_EVENT_TYPES.SECURITY_ADMIN_ROLE_CHANGED,
          deduplicationKey: `sec:role_changed:${outboxId}`,
          payload: {
            targetAdminUserId: targetAdminId,
            targetAdminEmail: 'regular_admin@example.com',
            previousRole: 'ADMIN',
            newRole: 'SUPER_ADMIN',
            actorAdminId: null, // System event / no actor
          },
          status: OutboxStatus.PENDING,
          retryCount: 0,
          maxRetries: 3,
          scheduledAt: new Date(),
        },
      });

      const claimedCount = await worker.pollOnce();
      expect(claimedCount).toBe(1);

      const notif = await prisma.notification.findUnique({
        where: { outboxId },
        include: {
          recipients: true,
          pushDeliveries: true,
        },
      });

      expect(notif).not.toBeNull();
      // Both superAdminId and directly affected targetAdminId receive In-App (unrelated manager excluded)
      expect(notif!.recipients.map((r) => r.adminUserId).sort()).toEqual([
        superAdminId,
        targetAdminId,
      ]);

      // Active subscriptions for superAdminId (2) and targetAdminId (2) receive push deliveries; revoked/unrelated excluded
      expect(notif!.pushDeliveries).toHaveLength(4);
      const subIds = notif!.pushDeliveries.map((p) => p.pushSubscriptionId);
      expect(subIds).toContain('33333333-3333-4000-8000-000000000001');
      expect(subIds).toContain('33333333-3333-4000-8000-000000000002');
      expect(subIds).toContain('33333333-3333-4000-8000-000000000003');
      expect(subIds).toContain('33333333-3333-4000-8000-000000000004');
    });

    it('Test 3 (Stale Lease Recovery): Reclaims and processes outbox item whose lease has expired', async () => {
      const outboxId = '22222222-2222-4000-8000-000000000003';

      // Insert an item in CLAIMED state whose lease expired 1 minute ago
      await prisma.notificationOutbox.create({
        data: {
          id: outboxId,
          eventType: NOTIFICATION_EVENT_TYPES.SYSTEM_BACKUP_FAILED,
          deduplicationKey: `sys:backup_failed:${outboxId}`,
          payload: {
            backupRunId: 'backup-run-stale-1',
            reason: 'Postgres socket hang up',
            actorAdminId: null,
          },
          status: OutboxStatus.CLAIMED,
          retryCount: 0,
          maxRetries: 3,
          scheduledAt: new Date(Date.now() - 300000), // 5 min ago
          claimedAt: new Date(Date.now() - 120000), // 2 min ago
          claimExpiresAt: new Date(Date.now() - 60000), // 1 min ago (EXPIRED)
        },
      });

      // Worker pollOnce should reclaim this stale item
      const claimedCount = await worker.pollOnce();
      expect(claimedCount).toBe(1);

      const itemAfter = await prisma.notificationOutbox.findUnique({
        where: { id: outboxId },
      });
      expect(itemAfter?.status).toBe(OutboxStatus.PROCESSED);
      expect(itemAfter?.processedAt).not.toBeNull();
    });

    it('Test 4 (SKIP LOCKED Concurrency Safety): Concurrent claimBatch calls do not claim overlapping rows', async () => {
      const id1 = '22222222-2222-4000-8000-000000000004';
      const id2 = '22222222-2222-4000-8000-000000000005';

      await prisma.notificationOutbox.createMany({
        data: [
          {
            id: id1,
            eventType: NOTIFICATION_EVENT_TYPES.APPOINTMENT_CONFIRMED,
            deduplicationKey: `appt:confirmed:${id1}:100`,
            payload: {
              appointmentId: '44444444-4444-4000-8000-000000000002',
              actorAdminId: null,
            },
            status: OutboxStatus.PENDING,
            scheduledAt: new Date(Date.now() - 1000),
          },
          {
            id: id2,
            eventType: NOTIFICATION_EVENT_TYPES.APPOINTMENT_CONFIRMED,
            deduplicationKey: `appt:confirmed:${id2}:200`,
            payload: {
              appointmentId: '44444444-4444-4000-8000-000000000003',
              actorAdminId: null,
            },
            status: OutboxStatus.PENDING,
            scheduledAt: new Date(Date.now() - 500),
          },
        ],
      });

      // Run 2 parallel claim calls each requesting batchSize = 1
      const [batchA, batchB] = await Promise.all([
        processor.claimBatch(1, 60000),
        processor.claimBatch(1, 60000),
      ]);

      expect(batchA).toHaveLength(1);
      expect(batchB).toHaveLength(1);

      // Assert that the two batches claimed completely different items
      expect(batchA[0].id).not.toBe(batchB[0].id);

      // Clean up by processing them
      await processor.processBatch([...batchA, ...batchB]);
    });

    it('Test 5 (Retry Backoff -> Terminal FAILED): Retries with backoff and marks FAILED when maxRetries reached', async () => {
      const outboxId = '22222222-2222-4000-8000-000000000006';

      await prisma.notificationOutbox.create({
        data: {
          id: outboxId,
          eventType: 'UNKNOWN_CORRUPT_EVENT',
          deduplicationKey: `corrupt:${outboxId}`,
          payload: {},
          status: OutboxStatus.PENDING,
          retryCount: 0,
          maxRetries: 2, // 2 retries max
          scheduledAt: new Date(),
        },
      });

      // Pass 1: Should fail and enter retry state with retryCount = 1
      const pass1 = await worker.pollOnce();
      expect(pass1).toBe(1);

      const itemPass1 = await prisma.notificationOutbox.findUnique({
        where: { id: outboxId },
      });
      expect(itemPass1?.status).toBe(OutboxStatus.PENDING);
      expect(itemPass1?.retryCount).toBe(1);
      expect(itemPass1?.lastError).toContain(
        'Unknown or unsupported notification event type',
      );
      expect(itemPass1?.scheduledAt.getTime()).toBeGreaterThan(Date.now()); // Scheduled in future (backoff)

      // Make it immediately eligible again for second attempt
      await prisma.notificationOutbox.update({
        where: { id: outboxId },
        data: { scheduledAt: new Date(Date.now() - 1000) },
      });

      // Pass 2: Reaches maxRetries (2) -> transitions to terminal FAILED
      const pass2 = await worker.pollOnce();
      expect(pass2).toBe(1);

      const itemPass2 = await prisma.notificationOutbox.findUnique({
        where: { id: outboxId },
      });
      expect(itemPass2?.status).toBe(OutboxStatus.FAILED);
      expect(itemPass2?.retryCount).toBe(2);
      expect(itemPass2?.failedAt).not.toBeNull();
      expect(itemPass2?.claimedAt).toBeNull();
      expect(itemPass2?.claimExpiresAt).toBeNull();
    });

    it('Test 6 (Security Recipient Policy E2E): SECURITY_ACCOUNT_LOCKED -> SUPER_ADMIN + ADMIN + locked target; SECURITY_ADMIN_DEACTIVATED -> SUPER_ADMIN + deactivated target (no push to locked/inactive)', async () => {
      const superAdminId = '11111111-1111-4000-8000-000000000011';
      const adminId = '11111111-1111-4000-8000-000000000012';
      const lockedManagerId = '11111111-1111-4000-8000-000000000013';
      const deactivatedAdminId = '11111111-1111-4000-8000-000000000014';

      await prisma.pushDelivery.deleteMany({});
      await prisma.notificationRecipient.deleteMany({});
      await prisma.notification.deleteMany({});
      await prisma.notificationOutbox.deleteMany({});
      await prisma.pushSubscription.deleteMany({});
      await prisma.adminUser.deleteMany({});

      await prisma.adminUser.createMany({
        data: [
          {
            id: superAdminId,
            email: 'super_sec@example.com',
            role: Role.SUPER_ADMIN,
            isActive: true,
          },
          {
            id: adminId,
            email: 'admin_sec@example.com',
            role: Role.ADMIN,
            isActive: true,
          },
          {
            id: lockedManagerId,
            email: 'mgr_sec@example.com',
            role: Role.MANAGER,
            isActive: true,
            lockedUntil: new Date(Date.now() + 15 * 60_000),
          },
          {
            id: deactivatedAdminId,
            email: 'deact_sec@example.com',
            role: Role.ADMIN,
            isActive: false,
          },
        ],
      });

      await prisma.pushSubscription.createMany({
        data: [
          {
            id: '33333333-3333-4000-8000-000000000011',
            adminUserId: superAdminId,
            endpoint: 'https://push.example.com/sec-super',
            p256dh: 'p1',
            auth: 'a1',
            status: SubscriptionStatus.ACTIVE,
          },
          {
            id: '33333333-3333-4000-8000-000000000012',
            adminUserId: adminId,
            endpoint: 'https://push.example.com/sec-admin',
            p256dh: 'p2',
            auth: 'a2',
            status: SubscriptionStatus.ACTIVE,
          },
          {
            id: '33333333-3333-4000-8000-000000000013',
            adminUserId: lockedManagerId,
            endpoint: 'https://push.example.com/sec-mgr',
            p256dh: 'p3',
            auth: 'a3',
            status: SubscriptionStatus.ACTIVE,
          },
          {
            id: '33333333-3333-4000-8000-000000000014',
            adminUserId: deactivatedAdminId,
            endpoint: 'https://push.example.com/sec-deact',
            p256dh: 'p4',
            auth: 'a4',
            status: SubscriptionStatus.ACTIVE,
          },
        ],
      });

      const lockOutboxId = '22222222-2222-4000-8000-000000000011';
      const deactOutboxId = '22222222-2222-4000-8000-000000000012';

      await prisma.notificationOutbox.createMany({
        data: [
          {
            id: lockOutboxId,
            eventType: NOTIFICATION_EVENT_TYPES.SECURITY_ACCOUNT_LOCKED,
            deduplicationKey: `sec:locked:${lockOutboxId}`,
            payload: {
              adminUserId: lockedManagerId,
              adminEmail: 'mgr_sec@example.com',
              failedAttempts: 5,
              lockedUntil: '2026-11-28T18:00:00Z',
              actorAdminId: null,
            },
            status: OutboxStatus.PENDING,
            scheduledAt: new Date(Date.now() - 2000),
          },
          {
            id: deactOutboxId,
            eventType: NOTIFICATION_EVENT_TYPES.SECURITY_ADMIN_DEACTIVATED,
            deduplicationKey: `sec:deact:${deactOutboxId}`,
            payload: {
              targetAdminUserId: deactivatedAdminId,
              targetAdminEmail: 'deact_sec@example.com',
              actorAdminId: null,
            },
            status: OutboxStatus.PENDING,
            scheduledAt: new Date(Date.now() - 1000),
          },
        ],
      });

      const claimedCount = await worker.pollOnce();
      expect(claimedCount).toBe(2);

      const lockNotif = await prisma.notification.findUniqueOrThrow({
        where: { outboxId: lockOutboxId },
        include: { recipients: true, pushDeliveries: true },
      });
      expect(lockNotif.recipients.map((r) => r.adminUserId).sort()).toEqual(
        [superAdminId, adminId, lockedManagerId].sort(),
      );
      expect(
        lockNotif.pushDeliveries.map((d) => d.pushSubscriptionId).sort(),
      ).toEqual([
        '33333333-3333-4000-8000-000000000011',
        '33333333-3333-4000-8000-000000000012',
      ]);

      const deactNotif = await prisma.notification.findUniqueOrThrow({
        where: { outboxId: deactOutboxId },
        include: { recipients: true, pushDeliveries: true },
      });
      expect(deactNotif.recipients.map((r) => r.adminUserId).sort()).toEqual(
        [superAdminId, deactivatedAdminId].sort(),
      );
      expect(
        deactNotif.pushDeliveries.map((d) => d.pushSubscriptionId),
      ).toEqual(['33333333-3333-4000-8000-000000000011']);
    });

    it('Test 7 (Outbox Stale Lease Fencing): Stalled worker cannot overwrite PROCESSED row or create duplicate notifications after lease reclaim', async () => {
      const outboxId = '22222222-2222-4000-8000-000000000077';
      const staleClaimedAt = new Date(Date.now() - 120_000);

      await prisma.pushDelivery.deleteMany({});
      await prisma.notificationRecipient.deleteMany({});
      await prisma.notification.deleteMany({});
      await prisma.notificationOutbox.deleteMany({ where: { id: outboxId } });

      const staleItem = await prisma.notificationOutbox.create({
        data: {
          id: outboxId,
          eventType: NOTIFICATION_EVENT_TYPES.APPOINTMENT_CREATED,
          deduplicationKey: `appt:created:fence:${outboxId}`,
          payload: {
            appointmentId: '44444444-4444-4000-8000-000000000077',
            customerName: 'Fence Customer',
            startAt: '2026-12-01T15:00:00Z',
            partySize: 1,
            serviceCount: 1,
            actorAdminId: null,
          },
          status: OutboxStatus.CLAIMED,
          claimedAt: staleClaimedAt,
          claimExpiresAt: new Date(Date.now() - 60_000),
        },
      });

      // Worker B reclaims stale lease and processes cleanly -> PROCESSED
      const reclaimed = await processor.claimBatch(10, 60_000);
      expect(reclaimed).toHaveLength(1);
      expect(reclaimed[0].claimedAt!.getTime()).toBeGreaterThan(
        staleClaimedAt.getTime(),
      );
      expect(await processor.processItem(reclaimed[0])).toBe(true);

      // Late-arriving Worker A still holds staleItem (old claimedAt) and attempts commit or fails
      expect(await processor.processItem(staleItem)).toBe(false);
      expect(
        await processor.processItem({
          ...staleItem,
          eventType: 'UNKNOWN_EVENT_AFTER_STALL',
        }),
      ).toBe(false);

      // PROCESSED state and single Notification/Recipients/PushDelivery remain intact
      const finalOutbox = await prisma.notificationOutbox.findUniqueOrThrow({
        where: { id: outboxId },
      });
      expect(finalOutbox.status).toBe(OutboxStatus.PROCESSED);
      expect(finalOutbox.lastError).toBeNull();

      const notifCount = await prisma.notification.count({
        where: { outboxId },
      });
      expect(notifCount).toBe(1);
    });
  },
);
