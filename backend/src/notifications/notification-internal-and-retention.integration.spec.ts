import {
  PrismaClient,
  OutboxStatus,
  SubscriptionStatus,
  PushDeliveryStatus,
  NotificationCategory,
  Role,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationOutboxService } from './services/notification-outbox.service';
import { InternalSystemEventsController } from './controllers/internal-system-events.controller';
import {
  NotificationRetentionService,
  NOTIFICATION_RETENTION_ADVISORY_LOCK_ID,
} from './services/notification-retention.service';
import { NOTIFICATION_EVENT_TYPES } from './contracts/notification-events';

const describeIntegration =
  process.env.RUN_ISOLATED_DB_TESTS === 'true' ? describe : describe.skip;

describeIntegration(
  'Internal System Events & Retention Engine PostgreSQL 16 Isolated Integration Tests',
  () => {
    let prisma: PrismaClient;
    let prismaService: PrismaService;
    let outboxService: NotificationOutboxService;
    let internalController: InternalSystemEventsController;
    let retentionService: NotificationRetentionService;

    const testAdminId = 'aaaaaaaa-aaaa-4000-8000-000000000001';

    beforeAll(async () => {
      const dbUrl = process.env.DATABASE_URL || '';
      if (!dbUrl.includes('vipnails_isolated') || dbUrl.includes(':5432')) {
        throw new Error(
          `Integration test rejected unsafe DATABASE_URL "${dbUrl}". Must point to isolated DB (e.g. vipnails_isolated on port 5439), never dev port 5432!`,
        );
      }

      prisma = new PrismaClient({ datasources: { db: { url: dbUrl } } });
      await prisma.$connect();

      prismaService = prisma as unknown as PrismaService;
      outboxService = new NotificationOutboxService();
      internalController = new InternalSystemEventsController(
        prismaService,
        outboxService,
      );
      retentionService = new NotificationRetentionService(prismaService);

      // Seed test admin user for FK references
      await prisma.adminUser.upsert({
        where: { id: testAdminId },
        create: {
          id: testAdminId,
          email: 'retention_test_admin@example.com',
          passwordHash: 'argon2id$mocked$hash',
          role: Role.SUPER_ADMIN,
          isActive: true,
        },
        update: {},
      });
    });

    afterAll(async () => {
      if (prisma) {
        // Clean up test data
        await prisma.pushDelivery.deleteMany({});
        await prisma.pushSubscription.deleteMany({});
        await prisma.notificationRecipient.deleteMany({});
        await prisma.notification.deleteMany({});
        await prisma.notificationOutbox.deleteMany({});
        await prisma.adminUser.deleteMany({
          where: { id: testAdminId },
        });
        await prisma.$disconnect();
      }
    });

    beforeEach(async () => {
      // Clear notification tables before each test
      await prisma.pushDelivery.deleteMany({});
      await prisma.pushSubscription.deleteMany({});
      await prisma.notificationRecipient.deleteMany({});
      await prisma.notification.deleteMany({});
      await prisma.notificationOutbox.deleteMany({});
    });

    describe('1. Internal System Events Ingestion & Idempotency', () => {
      it('should ingest SYSTEM_BACKUP_FAILED event and create Outbox entry with actorAdminId = null', async () => {
        const runId = 'backup-2026-11-24-test-01';
        const res = await internalController.handleSystemEvent({
          eventType: NOTIFICATION_EVENT_TYPES.SYSTEM_BACKUP_FAILED,
          runId,
          reason: 'pg_dump: connection to server lost',
          occurredAt: '2026-11-24T12:00:00.000Z',
          details: { exitCode: 1, durationMs: 2500 },
        });

        expect(res.accepted).toBe(true);
        expect(res.enqueued).toBe(true);
        expect(res.deduplicationKey).toBe(`sys:backup_failed:${runId}`);

        const outbox = await prisma.notificationOutbox.findUnique({
          where: { deduplicationKey: `sys:backup_failed:${runId}` },
        });
        expect(outbox).not.toBeNull();
        expect(outbox?.eventType).toBe('SYSTEM_BACKUP_FAILED');
        expect(outbox?.status).toBe(OutboxStatus.PENDING);
        const payload = outbox?.payload as any;
        expect(payload.actorAdminId).toBeNull();
        expect(payload.backupRunId).toBe(runId);
        expect(payload.reason).toBe('pg_dump: connection to server lost');
      });

      it('should handle duplicate SYSTEM_BACKUP_FAILED idempotently without aborting or duplicating', async () => {
        const runId = 'backup-2026-11-24-duplicate-02';

        // First call
        const first = await internalController.handleSystemEvent({
          eventType: NOTIFICATION_EVENT_TYPES.SYSTEM_BACKUP_FAILED,
          runId,
          reason: 'Initial failure',
        });
        expect(first.accepted).toBe(true);
        expect(first.enqueued).toBe(true);

        // Second call with same runId
        const second = await internalController.handleSystemEvent({
          eventType: NOTIFICATION_EVENT_TYPES.SYSTEM_BACKUP_FAILED,
          runId,
          reason: 'Repeated failure notice',
        });
        expect(second.accepted).toBe(true);
        expect(second.enqueued).toBe(false);
        expect(second.deduplicationKey).toBe(first.deduplicationKey);

        const count = await prisma.notificationOutbox.count({
          where: { deduplicationKey: `sys:backup_failed:${runId}` },
        });
        expect(count).toBe(1);
      });

      it('should ingest SYSTEM_BACKUP_VERIFY_FAILED event with correct deduplication key', async () => {
        const runId = 'verify-2026-11-24-test-03';
        const res = await internalController.handleSystemEvent({
          eventType: NOTIFICATION_EVENT_TYPES.SYSTEM_BACKUP_VERIFY_FAILED,
          runId,
          reason: 'B2 checksum verification failed',
        });

        expect(res.accepted).toBe(true);
        expect(res.enqueued).toBe(true);
        expect(res.deduplicationKey).toBe(`sys:backup_verify_failed:${runId}`);
      });
    });

    describe('2. Retention Engine: PostgreSQL Advisory Lock Mutual Exclusion (D4)', () => {
      it('should skip retention cleanup when advisory lock is held by another transaction', async () => {
        // Open an independent connection to hold the advisory lock
        const holdingClient = new PrismaClient({
          datasources: { db: { url: process.env.DATABASE_URL } },
        });
        await holdingClient.$connect();

        try {
          let releaseLock: () => void = () => {};
          const lockHeldPromise = new Promise<void>((resolve) => {
            holdingClient
              .$transaction(
                async (tx) => {
                  await tx.$executeRaw`
                  SELECT pg_advisory_xact_lock(${BigInt(NOTIFICATION_RETENTION_ADVISORY_LOCK_ID)});
                `;
                  resolve();
                  // Keep transaction alive until release is signaled
                  await new Promise<void>((done) => {
                    releaseLock = done;
                  });
                },
                { timeout: 10000 },
              )
              .catch(() => {});
          });

          await lockHeldPromise;

          // Now execute retention cleanup while lock is held
          const res = await retentionService.cleanExpiredRecords();
          expect(res.executed).toBe(false);
          expect(res.reason).toBe('LOCKED');

          // Release the lock
          releaseLock();
          await new Promise((r) => setTimeout(r, 100));

          // Now retention cleanup should succeed
          const resAfter = await retentionService.cleanExpiredRecords();
          expect(resAfter.executed).toBe(true);
        } finally {
          await holdingClient.$disconnect();
        }
      });
    });

    describe('3. Retention Engine: Owner-Approved Cutoffs, Active Safety, FK Order & Batch Idempotency', () => {
      it('should enforce exact cutoffs per entity/status and preserve active/unexpired records and Restrict FK', async () => {
        const now = Date.now();
        const daysAgo = (d: number) => new Date(now - d * 24 * 60 * 60 * 1000);

        // A. Outbox: PROCESSED=30d, FAILED=90d, PENDING/CLAIMED never deleted
        const outboxProcessed31 = await prisma.notificationOutbox.create({
          data: {
            eventType: 'APPOINTMENT_CREATED',
            deduplicationKey: 'outbox-processed-31d',
            payload: {},
            status: OutboxStatus.PROCESSED,
            processedAt: daysAgo(31),
          },
        });
        await prisma.notificationOutbox.createMany({
          data: [
            {
              eventType: 'APPOINTMENT_CREATED',
              deduplicationKey: 'outbox-processed-29d',
              payload: {},
              status: OutboxStatus.PROCESSED,
              processedAt: daysAgo(29),
            },
            {
              eventType: 'APPOINTMENT_CREATED',
              deduplicationKey: 'outbox-failed-91d',
              payload: {},
              status: OutboxStatus.FAILED,
              failedAt: daysAgo(91),
            },
            {
              eventType: 'APPOINTMENT_CREATED',
              deduplicationKey: 'outbox-failed-89d',
              payload: {},
              status: OutboxStatus.FAILED,
              failedAt: daysAgo(89),
            },
            {
              eventType: 'APPOINTMENT_CREATED',
              deduplicationKey: 'outbox-pending-200d',
              payload: {},
              status: OutboxStatus.PENDING,
              scheduledAt: daysAgo(200),
              createdAt: daysAgo(200),
            },
            {
              eventType: 'APPOINTMENT_CREATED',
              deduplicationKey: 'outbox-claimed-200d',
              payload: {},
              status: OutboxStatus.CLAIMED,
              claimedAt: daysAgo(200),
              claimExpiresAt: new Date(now + 60000),
              createdAt: daysAgo(200),
            },
          ],
        });

        // B. PushSubscriptions: REVOKED/EXPIRED 60d, ACTIVE never deleted, Restrict FK protected
        const subWithDelivery = await prisma.pushSubscription.create({
          data: {
            adminUserId: testAdminId,
            endpoint: 'https://fcm.googleapis.com/fcm/send/sub-with-delivery',
            p256dh: 'mock-p256dh-1',
            auth: 'mock-auth-1',
            status: SubscriptionStatus.REVOKED,
            revokedAt: daysAgo(65),
          },
        });
        const subExpiredOrphan = await prisma.pushSubscription.create({
          data: {
            adminUserId: testAdminId,
            endpoint: 'https://fcm.googleapis.com/fcm/send/sub-expired-orphan',
            p256dh: 'mock-p256dh-2',
            auth: 'mock-auth-2',
            status: SubscriptionStatus.EXPIRED,
            expiredAt: daysAgo(61),
          },
        });
        const subRecentRevoked = await prisma.pushSubscription.create({
          data: {
            adminUserId: testAdminId,
            endpoint: 'https://fcm.googleapis.com/fcm/send/sub-revoked-59d',
            p256dh: 'mock-p256dh-3',
            auth: 'mock-auth-3',
            status: SubscriptionStatus.REVOKED,
            revokedAt: daysAgo(59),
          },
        });
        const subActiveOld = await prisma.pushSubscription.create({
          data: {
            adminUserId: testAdminId,
            endpoint: 'https://fcm.googleapis.com/fcm/send/sub-active-200d',
            p256dh: 'mock-p256dh-4',
            auth: 'mock-auth-4',
            status: SubscriptionStatus.ACTIVE,
            createdAt: daysAgo(200),
          },
        });

        // C. Notifications (180d) + ON DELETE SET NULL from 31d PROCESSED outbox
        const notifOld = await prisma.notification.create({
          data: {
            eventType: 'APPOINTMENT_CREATED',
            category: NotificationCategory.APPOINTMENT,
            title: 'Old Notification 181d',
            body: 'Old body',
            createdAt: daysAgo(181),
            recipients: {
              create: { adminUserId: testAdminId, isRead: false },
            },
          },
        });
        const notifLinkedToPrunedOutbox = await prisma.notification.create({
          data: {
            outboxId: outboxProcessed31.id,
            eventType: 'APPOINTMENT_CREATED',
            category: NotificationCategory.APPOINTMENT,
            title: 'Retained Notification 20d',
            body: 'Retained body',
            createdAt: daysAgo(20),
          },
        });
        const notifBoundary179 = await prisma.notification.create({
          data: {
            eventType: 'APPOINTMENT_CREATED',
            category: NotificationCategory.APPOINTMENT,
            title: 'Retained Notification 179d',
            body: 'Boundary body',
            createdAt: daysAgo(179),
          },
        });
        const notifRecentRetryTarget = await prisma.notification.create({
          data: {
            eventType: 'APPOINTMENT_CREATED',
            category: NotificationCategory.APPOINTMENT,
            title: 'Retained Notification Retry Target',
            body: 'Retry target body',
            createdAt: daysAgo(10),
          },
        });

        // D. PushDeliveries: terminal 30d deleted; non-terminal PENDING/CLAIMED/RETRY and <30d preserved
        await prisma.pushDelivery.createMany({
          data: [
            {
              notificationId: notifLinkedToPrunedOutbox.id,
              pushSubscriptionId: subWithDelivery.id,
              status: PushDeliveryStatus.ACCEPTED,
              finalizedAt: daysAgo(31),
            },
            {
              notificationId: notifRecentRetryTarget.id,
              pushSubscriptionId: subWithDelivery.id,
              status: PushDeliveryStatus.FAILED,
              finalizedAt: daysAgo(31),
            },
            {
              notificationId: notifRecentRetryTarget.id,
              pushSubscriptionId: subRecentRevoked.id,
              status: PushDeliveryStatus.EXPIRED,
              finalizedAt: daysAgo(31),
            },
            {
              notificationId: notifBoundary179.id,
              pushSubscriptionId: subRecentRevoked.id,
              status: PushDeliveryStatus.CANCELLED,
              finalizedAt: daysAgo(31),
            },
            {
              notificationId: notifBoundary179.id,
              pushSubscriptionId: subWithDelivery.id,
              status: PushDeliveryStatus.ACCEPTED,
              finalizedAt: daysAgo(29),
            },
            {
              notificationId: notifBoundary179.id,
              pushSubscriptionId: subActiveOld.id,
              status: PushDeliveryStatus.PENDING,
              createdAt: daysAgo(200),
            },
            {
              notificationId: notifLinkedToPrunedOutbox.id,
              pushSubscriptionId: subActiveOld.id,
              status: PushDeliveryStatus.CLAIMED,
              claimToken: 'cccccccc-cccc-4000-8000-000000000001',
              claimedAt: daysAgo(200),
              claimExpiresAt: new Date(now + 60000),
              createdAt: daysAgo(200),
            },
            {
              notificationId: notifRecentRetryTarget.id,
              pushSubscriptionId: subActiveOld.id,
              status: PushDeliveryStatus.RETRY,
              createdAt: daysAgo(200),
            },
          ],
        });

        const cleanResult = await retentionService.cleanExpiredRecords();

        expect(cleanResult.executed).toBe(true);
        expect(cleanResult.deletedCounts).toEqual({
          outbox: 2, // processed 31d + failed 91d
          deliveries: 4, // ACCEPTED + FAILED + EXPIRED + CANCELLED >30d
          notifications: 1, // 181d (cascaded its NotificationRecipient)
          subscriptions: 1, // expired 61d orphan
        });

        const survivingDeliveryStatuses = (
          await prisma.pushDelivery.findMany({
            select: { status: true },
          })
        )
          .map((d) => d.status)
          .sort();
        expect(survivingDeliveryStatuses).toEqual([
          PushDeliveryStatus.ACCEPTED,
          PushDeliveryStatus.CLAIMED,
          PushDeliveryStatus.PENDING,
          PushDeliveryStatus.RETRY,
        ]);

        // Surviving outbox entries check
        const outboxKeys = (
          await prisma.notificationOutbox.findMany({
            select: { deduplicationKey: true },
          })
        )
          .map((o) => o.deduplicationKey)
          .sort();
        expect(outboxKeys).toEqual([
          'outbox-claimed-200d',
          'outbox-failed-89d',
          'outbox-pending-200d',
          'outbox-processed-29d',
        ]);

        // Surviving Notification had outboxId set to NULL cleanly without breaking
        const survivingNotif = await prisma.notification.findUnique({
          where: { id: notifLinkedToPrunedOutbox.id },
        });
        expect(survivingNotif).not.toBeNull();
        expect(survivingNotif?.outboxId).toBeNull();

        // Cascaded recipient deleted with old notification
        const oldNotif = await prisma.notification.findUnique({
          where: { id: notifOld.id },
        });
        expect(oldNotif).toBeNull();
        expect(await prisma.notificationRecipient.count()).toBe(0);

        // Subscription FK & age guards
        expect(
          await prisma.pushSubscription.findUnique({
            where: { id: subWithDelivery.id },
          }),
        ).not.toBeNull();
        expect(
          await prisma.pushSubscription.findUnique({
            where: { id: subRecentRevoked.id },
          }),
        ).not.toBeNull();
        expect(
          await prisma.pushSubscription.findUnique({
            where: { id: subActiveOld.id },
          }),
        ).not.toBeNull();
        expect(
          await prisma.pushSubscription.findUnique({
            where: { id: subExpiredOrphan.id },
          }),
        ).toBeNull();
      });

      it('should batch-delete across multiple iterations and remain idempotent on re-run', async () => {
        const oldDate = new Date(Date.now() - 185 * 24 * 60 * 60 * 1000);
        const recentDate = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000);

        await prisma.notification.createMany({
          data: [
            ...Array.from({ length: 5 }, (_, i) => ({
              eventType: 'APPOINTMENT_CREATED',
              category: NotificationCategory.APPOINTMENT,
              title: `Expired ${i}`,
              body: 'Expired',
              createdAt: oldDate,
            })),
            {
              eventType: 'APPOINTMENT_CREATED',
              category: NotificationCategory.APPOINTMENT,
              title: 'Recent',
              body: 'Recent',
              createdAt: recentDate,
            },
          ],
        });

        const firstRun = await retentionService.cleanExpiredRecords({
          batchLimit: 2,
          maxBatches: 10,
        });
        expect(firstRun.executed).toBe(true);
        expect(firstRun.deletedCounts.notifications).toBe(5);
        expect(await prisma.notification.count()).toBe(1);

        // Idempotent second run (simulates restart / re-run)
        const secondRun = await retentionService.cleanExpiredRecords({
          batchLimit: 2,
          maxBatches: 10,
        });
        expect(secondRun.executed).toBe(true);
        expect(secondRun.deletedCounts).toEqual({
          outbox: 0,
          deliveries: 0,
          notifications: 0,
          subscriptions: 0,
        });
        expect(await prisma.notification.count()).toBe(1);
      });
    });
  },
);
