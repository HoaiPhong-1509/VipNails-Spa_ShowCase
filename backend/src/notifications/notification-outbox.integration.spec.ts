import {
  PrismaClient,
  Role,
  OutboxStatus,
  NotificationCategory,
} from '@prisma/client';
import { NotificationOutboxService } from './services/notification-outbox.service';
import {
  NOTIFICATION_EVENT_TYPES,
  buildSecurityAdminRoleChangedKey,
  buildAppointmentCreatedKey,
} from './contracts/notification-events';

const describeIntegration =
  process.env.RUN_ISOLATED_DB_TESTS === 'true' ? describe : describe.skip;

describeIntegration(
  'Notification Outbox PostgreSQL 16 Isolated Integration Tests',
  () => {
    let prisma: PrismaClient;
    let outboxService: NotificationOutboxService;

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
      outboxService = new NotificationOutboxService();
    });

    afterAll(async () => {
      await prisma.$disconnect();
    });

    it('Test A (Atomicity — Commit): Business record and Outbox record are both committed in same transaction', async () => {
      const adminId = 'a0000000-0000-0000-0000-000000000001';
      const email = 'atomicity_commit@example.com';
      const dedupKey = buildSecurityAdminRoleChangedKey(
        adminId,
        'ADMIN',
        'SUPER_ADMIN',
        1700000001000,
      );

      // Clean up if left over
      await prisma.notificationOutbox.deleteMany({
        where: { deduplicationKey: dedupKey },
      });
      await prisma.adminUser.deleteMany({ where: { id: adminId } });

      await prisma.$transaction(async (tx) => {
        // 1. Business operation
        await tx.adminUser.create({
          data: {
            id: adminId,
            email,
            role: Role.SUPER_ADMIN,
          },
        });

        // 2. Outbox operation
        const enqueueResult = await outboxService.enqueueInTransaction(tx, {
          eventType: NOTIFICATION_EVENT_TYPES.SECURITY_ADMIN_ROLE_CHANGED,
          category: NotificationCategory.SECURITY,
          deduplicationKey: dedupKey,
          payload: {
            actorAdminId: null,
            occurredAt: new Date().toISOString(),
            targetAdminUserId: adminId,
            targetAdminEmail: email,
            previousRole: 'ADMIN',
            newRole: 'SUPER_ADMIN',
            updatedAt: new Date().toISOString(),
          },
        });

        expect(enqueueResult.enqueued).toBe(true);
        expect(enqueueResult.deduplicationKey).toBe(dedupKey);
      });

      // Verify after commit
      const committedAdmin = await prisma.adminUser.findUnique({
        where: { id: adminId },
      });
      expect(committedAdmin).not.toBeNull();
      expect(committedAdmin?.email).toBe(email);

      const committedOutbox = await prisma.notificationOutbox.findUnique({
        where: { deduplicationKey: dedupKey },
      });
      expect(committedOutbox).not.toBeNull();
      expect(committedOutbox?.status).toBe(OutboxStatus.PENDING);
      expect(committedOutbox?.eventType).toBe(
        NOTIFICATION_EVENT_TYPES.SECURITY_ADMIN_ROLE_CHANGED,
      );
    });

    it('Test B (Atomicity — Rollback): Error in transaction rolls back both business record and Outbox record', async () => {
      const adminId = 'b0000000-0000-0000-0000-000000000002';
      const email = 'atomicity_rollback@example.com';
      const dedupKey = buildSecurityAdminRoleChangedKey(
        adminId,
        'ADMIN',
        'SUPER_ADMIN',
        1700000002000,
      );

      // Clean up if left over
      await prisma.notificationOutbox.deleteMany({
        where: { deduplicationKey: dedupKey },
      });
      await prisma.adminUser.deleteMany({ where: { id: adminId } });

      let transactionFailed = false;
      try {
        await prisma.$transaction(async (tx) => {
          // 1. Business operation
          await tx.adminUser.create({
            data: {
              id: adminId,
              email,
              role: Role.SUPER_ADMIN,
            },
          });

          // 2. Outbox operation
          await outboxService.enqueueInTransaction(tx, {
            eventType: NOTIFICATION_EVENT_TYPES.SECURITY_ADMIN_ROLE_CHANGED,
            category: NotificationCategory.SECURITY,
            deduplicationKey: dedupKey,
            payload: {
              actorAdminId: null,
              occurredAt: new Date().toISOString(),
              targetAdminUserId: adminId,
              targetAdminEmail: email,
              previousRole: 'ADMIN',
              newRole: 'SUPER_ADMIN',
              updatedAt: new Date().toISOString(),
            },
          });

          // 3. Simulated business error after Outbox enqueue
          throw new Error(
            'Simulated business failure triggered after Outbox enqueue',
          );
        });
      } catch (err: any) {
        transactionFailed = true;
        expect(err.message).toBe(
          'Simulated business failure triggered after Outbox enqueue',
        );
      }

      expect(transactionFailed).toBe(true);

      // Assert that NEITHER adminUser nor outbox was committed
      const rolledBackAdmin = await prisma.adminUser.findUnique({
        where: { id: adminId },
      });
      expect(rolledBackAdmin).toBeNull();

      const rolledBackOutbox = await prisma.notificationOutbox.findUnique({
        where: { deduplicationKey: dedupKey },
      });
      expect(rolledBackOutbox).toBeNull();
    });

    it('Test C (Idempotency inside TX): Duplicate deduplicationKey skips insertion without aborting transaction', async () => {
      const dedupKey = buildAppointmentCreatedKey(
        'c0000000-0000-0000-0000-000000000003',
      );
      const adminId = 'c0000000-0000-0000-0000-000000000003';
      const email = 'idempotency_tx@example.com';

      // Clean up if left over
      await prisma.notificationOutbox.deleteMany({
        where: { deduplicationKey: dedupKey },
      });
      await prisma.adminUser.deleteMany({ where: { id: adminId } });

      // Step 1: Initial insert in Transaction 1
      const res1 = await prisma.$transaction(async (tx) => {
        return await outboxService.enqueueInTransaction(tx, {
          eventType: NOTIFICATION_EVENT_TYPES.APPOINTMENT_CREATED,
          category: NotificationCategory.APPOINTMENT,
          deduplicationKey: dedupKey,
          payload: {
            actorAdminId: null,
            occurredAt: new Date().toISOString(),
            appointmentId: 'c0000000-0000-0000-0000-000000000003',
          },
        });
      });

      expect(res1.enqueued).toBe(true);
      expect(res1.deduplicationKey).toBe(dedupKey);

      // Step 2: Attempt duplicate insert in Transaction 2 alongside a business mutation
      let tx2Committed = false;
      const res2 = await prisma.$transaction(async (tx) => {
        // Duplicate enqueue call
        const subResult = await outboxService.enqueueInTransaction(tx, {
          eventType: NOTIFICATION_EVENT_TYPES.APPOINTMENT_CREATED,
          category: NotificationCategory.APPOINTMENT,
          deduplicationKey: dedupKey,
          payload: {
            actorAdminId: null,
            occurredAt: new Date().toISOString(),
            appointmentId: 'c0000000-0000-0000-0000-000000000003',
          },
        });

        // Subsequent business write MUST still succeed (transaction was NOT aborted by unique collision)
        await tx.adminUser.create({
          data: {
            id: adminId,
            email,
            role: Role.ADMIN,
          },
        });

        tx2Committed = true;
        return subResult;
      });

      expect(tx2Committed).toBe(true);
      expect(res2.enqueued).toBe(false);
      expect(res2.deduplicationKey).toBe(dedupKey);

      // Verify subsequent business write succeeded
      const createdAdmin = await prisma.adminUser.findUnique({
        where: { id: adminId },
      });
      expect(createdAdmin).not.toBeNull();

      // Verify exactly ONE outbox row exists in DB
      const outboxRows = await prisma.notificationOutbox.findMany({
        where: { deduplicationKey: dedupKey },
      });
      expect(outboxRows).toHaveLength(1);
    });

    it('Test D (Occurrence Determinism): Distinct state transitions on same entity generate separate outbox records', async () => {
      const adminId = 'd0000000-0000-0000-0000-000000000004';
      const email = 'transition_multi@example.com';
      const dedupKey1 = buildSecurityAdminRoleChangedKey(
        adminId,
        'ADMIN',
        'SUPER_ADMIN',
        1700000004001,
      );
      const dedupKey2 = buildSecurityAdminRoleChangedKey(
        adminId,
        'SUPER_ADMIN',
        'ADMIN',
        1700000004002,
      );

      // Clean up
      await prisma.notificationOutbox.deleteMany({
        where: { deduplicationKey: { in: [dedupKey1, dedupKey2] } },
      });

      const res1 = await prisma.$transaction(async (tx) => {
        return await outboxService.enqueueInTransaction(tx, {
          eventType: NOTIFICATION_EVENT_TYPES.SECURITY_ADMIN_ROLE_CHANGED,
          category: NotificationCategory.SECURITY,
          deduplicationKey: dedupKey1,
          payload: {
            actorAdminId: null,
            occurredAt: new Date().toISOString(),
            targetAdminUserId: adminId,
            targetAdminEmail: email,
            previousRole: 'ADMIN',
            newRole: 'SUPER_ADMIN',
            updatedAt: new Date(1700000004001).toISOString(),
          },
        });
      });

      const res2 = await prisma.$transaction(async (tx) => {
        return await outboxService.enqueueInTransaction(tx, {
          eventType: NOTIFICATION_EVENT_TYPES.SECURITY_ADMIN_ROLE_CHANGED,
          category: NotificationCategory.SECURITY,
          deduplicationKey: dedupKey2,
          payload: {
            actorAdminId: null,
            occurredAt: new Date().toISOString(),
            targetAdminUserId: adminId,
            targetAdminEmail: email,
            previousRole: 'SUPER_ADMIN',
            newRole: 'ADMIN',
            updatedAt: new Date(1700000004002).toISOString(),
          },
        });
      });

      expect(res1.enqueued).toBe(true);
      expect(res2.enqueued).toBe(true);

      const rows = await prisma.notificationOutbox.findMany({
        where: { deduplicationKey: { in: [dedupKey1, dedupKey2] } },
      });
      expect(rows).toHaveLength(2);
    });

    it('Test E (Concurrent Enqueue Race): Racing 5 concurrent transactions with same deduplicationKey inserts exactly 1 Outbox row with zero aborts', async () => {
      const sharedApptId = 'e0000000-0000-0000-0000-000000000005';
      const dedupKey = buildAppointmentCreatedKey(sharedApptId);

      await prisma.notificationOutbox.deleteMany({
        where: { deduplicationKey: dedupKey },
      });

      const results = await Promise.all(
        Array.from({ length: 5 }, (_, idx) =>
          prisma.$transaction(async (tx) => {
            return outboxService.enqueueInTransaction(tx, {
              eventType: NOTIFICATION_EVENT_TYPES.APPOINTMENT_CREATED,
              category: NotificationCategory.APPOINTMENT,
              deduplicationKey: dedupKey,
              payload: {
                actorAdminId: null,
                occurredAt: new Date().toISOString(),
                appointmentId: sharedApptId,
                raceAttempt: idx,
              },
            });
          }),
        ),
      );

      const enqueuedCount = results.filter((r) => r.enqueued).length;
      expect(enqueuedCount).toBe(1);
      expect(results.filter((r) => !r.enqueued)).toHaveLength(4);

      const rows = await prisma.notificationOutbox.findMany({
        where: { deduplicationKey: dedupKey },
      });
      expect(rows).toHaveLength(1);
    });
  },
);
