import { ConflictException } from '@nestjs/common';
import {
  NotificationCategory,
  PrismaClient,
  PushDeliveryStatus,
  Role,
  SubscriptionStatus,
} from '@prisma/client';
import { NotificationAlertEvaluatorService } from './services/notification-alert-evaluator.service';
import { NotificationOpsEventsService } from './services/notification-ops-events.service';
import { AdminNotificationOpsService } from './services/admin-notification-ops.service';
import { PushDeliveryProcessorService } from './services/push-delivery-processor.service';
import { WebPushSenderService } from './services/web-push-sender.service';

const describeIntegration =
  process.env.RUN_ISOLATED_DB_TESTS === 'true' ? describe : describe.skip;

function createBarrier(expectedParties: number) {
  let arrived = 0;
  let release!: () => void;
  const allArrived = new Promise<void>((resolve) => {
    release = resolve;
  });
  return {
    async wait(): Promise<void> {
      arrived += 1;
      if (arrived >= expectedParties) {
        release();
      }
      await allArrived;
    },
  };
}

describeIntegration(
  'Phase H4/H6 Real PostgreSQL 16 Concurrency, Fencing, Quarantine & Acknowledge Integration Tests',
  () => {
    let prisma: PrismaClient;
    let prismaSecondary: PrismaClient;
    let webPushSender: WebPushSenderService;
    let opsEvents: NotificationOpsEventsService;
    let pushProcessorA: PushDeliveryProcessorService;
    let pushProcessorB: PushDeliveryProcessorService;
    let opsServiceA: AdminNotificationOpsService;
    let opsServiceB: AdminNotificationOpsService;

    const superAdminId = '99999999-1111-4000-8000-000000000001';
    const subId = '99999999-2222-4000-8000-000000000001';
    const notifId = '99999999-3333-4000-8000-000000000001';

    beforeAll(async () => {
      const dbUrl = process.env.DATABASE_URL || '';
      if (
        !dbUrl.includes('vipnails_isolated_test') ||
        !dbUrl.includes(':5433') ||
        dbUrl.includes(':5432')
      ) {
        throw new Error(
          `Integration test rejected unsafe DATABASE_URL "${dbUrl}". Must strictly target vipnails_isolated_test on port 5433.`,
        );
      }

      prisma = new PrismaClient({ datasources: { db: { url: dbUrl } } });
      prismaSecondary = new PrismaClient({
        datasources: { db: { url: dbUrl } },
      });
      await Promise.all([prisma.$connect(), prismaSecondary.$connect()]);

      webPushSender = new WebPushSenderService();
      opsEvents = new NotificationOpsEventsService();
      pushProcessorA = new PushDeliveryProcessorService(
        prisma as any,
        webPushSender,
        opsEvents,
      );
      pushProcessorB = new PushDeliveryProcessorService(
        prismaSecondary as any,
        webPushSender,
        opsEvents,
      );

      opsServiceA = new AdminNotificationOpsService(
        prisma as any,
        new NotificationAlertEvaluatorService(),
        opsEvents,
      );
      opsServiceB = new AdminNotificationOpsService(
        prismaSecondary as any,
        new NotificationAlertEvaluatorService(),
        opsEvents,
      );
    });

    afterAll(async () => {
      await Promise.all([prisma.$disconnect(), prismaSecondary.$disconnect()]);
    });

    beforeEach(async () => {
      jest.restoreAllMocks();
      opsEvents = new NotificationOpsEventsService();
      pushProcessorA = new PushDeliveryProcessorService(
        prisma as any,
        webPushSender,
        opsEvents,
      );
      pushProcessorB = new PushDeliveryProcessorService(
        prismaSecondary as any,
        webPushSender,
        opsEvents,
      );
      opsServiceA = new AdminNotificationOpsService(
        prisma as any,
        new NotificationAlertEvaluatorService(),
        opsEvents,
      );
      opsServiceB = new AdminNotificationOpsService(
        prismaSecondary as any,
        new NotificationAlertEvaluatorService(),
        opsEvents,
      );
      await prisma.pushDelivery.deleteMany({});
      await prisma.notificationRecipient.deleteMany({});
      await prisma.notification.deleteMany({});
      await prisma.notificationOutbox.deleteMany({});
      await prisma.pushSubscription.deleteMany({});
      await prisma.adminUser.deleteMany({});

      await prisma.adminUser.create({
        data: {
          id: superAdminId,
          email: 'h4_superadmin@example.com',
          role: Role.SUPER_ADMIN,
          isActive: true,
        },
      });

      await prisma.pushSubscription.create({
        data: {
          id: subId,
          adminUserId: superAdminId,
          endpoint: 'https://fcm.googleapis.com/fcm/send/h4-isolated-sub',
          p256dh: 'h4-p256dh',
          auth: 'h4-auth',
          status: SubscriptionStatus.ACTIVE,
        },
      });

      await prisma.notification.create({
        data: {
          id: notifId,
          eventType: 'APPOINTMENT_CREATED',
          category: NotificationCategory.APPOINTMENT,
          title: 'H4 Test Notification',
          body: 'H4 integration body',
        },
      });
    });

    it('1. Two competing workers attempting to claim the same single PushDelivery: strictly one claims it', async () => {
      const delId = '99999999-4444-4000-8000-000000000001';
      await prisma.pushDelivery.create({
        data: {
          id: delId,
          notificationId: notifId,
          pushSubscriptionId: subId,
          status: PushDeliveryStatus.PENDING,
          nextAttemptAt: new Date(Date.now() - 5000),
        },
      });

      const barrier = createBarrier(2);
      const [claimA, claimB] = await Promise.all([
        barrier.wait().then(() => pushProcessorA.claimBatch(1, 30000)),
        barrier.wait().then(() => pushProcessorB.claimBatch(1, 30000)),
      ]);

      const totalClaimed = claimA.length + claimB.length;
      expect(totalClaimed).toBe(1);
    });

    it('2 & 3. Pre-dispatch stale lease recovers normally, while post-pre-send-marker crash quarantines as AMBIGUOUS FAILED and never resends', async () => {
      const preDispatchStaleId = '99999999-4444-4000-8000-000000000002';
      const postSendCrashId = '99999999-4444-4000-8000-000000000003';
      const notifCrashId = '99999999-3333-4000-8000-000000000099';
      const staleTokenA = 'aaaaaaaa-0000-4000-8000-000000000001';
      const staleTokenB = 'aaaaaaaa-0000-4000-8000-000000000002';

      await prisma.notification.create({
        data: {
          id: notifCrashId,
          eventType: 'APPOINTMENT_CREATED',
          category: NotificationCategory.APPOINTMENT,
          title: 'H4 Crash Notification',
          body: 'H4 integration body',
        },
      });

      // Row A: lease expired BEFORE pre-send marker (lastAttemptAt is null) -> safe to recover
      await prisma.pushDelivery.create({
        data: {
          id: preDispatchStaleId,
          notificationId: notifId,
          pushSubscriptionId: subId,
          status: PushDeliveryStatus.CLAIMED,
          claimToken: staleTokenA,
          claimedAt: new Date(Date.now() - 60000),
          claimExpiresAt: new Date(Date.now() - 5000),
          lastAttemptAt: null,
          attemptCount: 0,
          maxAttempts: 3,
        },
      });

      // Row B: lease expired AFTER pre-send marker (lastAttemptAt >= claimedAt) -> must quarantine AMBIGUOUS
      const crashedClaimedAt = new Date(Date.now() - 60000);
      await prisma.pushDelivery.create({
        data: {
          id: postSendCrashId,
          notificationId: notifCrashId,
          pushSubscriptionId: subId,
          status: PushDeliveryStatus.CLAIMED,
          claimToken: staleTokenB,
          claimedAt: crashedClaimedAt,
          claimExpiresAt: new Date(Date.now() - 5000),
          lastAttemptAt: new Date(crashedClaimedAt.getTime() + 10),
          attemptCount: 0,
          maxAttempts: 3,
        },
      });

      const sendSpy = jest.spyOn(webPushSender, 'sendNotification');
      const claimed = await pushProcessorA.claimBatch(10, 30000);

      // Only pre-dispatch stale row is claimable; post-send crash row was quarantined instead!
      expect(claimed).toHaveLength(1);
      expect(claimed[0].id).toBe(preDispatchStaleId);
      expect(claimed[0].claimToken).not.toBe(staleTokenA);
      expect(sendSpy).not.toHaveBeenCalled();

      const quarantined = await prisma.pushDelivery.findUniqueOrThrow({
        where: { id: postSendCrashId },
      });
      expect(quarantined.status).toBe(PushDeliveryStatus.FAILED);
      expect(quarantined.attemptCount).toBe(1);
      expect(quarantined.lastError).toContain('[AMBIGUOUS_DELIVERY]');
      expect(quarantined.claimToken).toBeNull();
      expect(quarantined.finalizedAt).not.toBeNull();

      // Verify ambiguous quarantine event recorded and subsequent claimBatch NEVER re-claims quarantined row
      expect(
        opsEvents
          .getRecentEvents()
          .events.some(
            (e) =>
              e.event === 'push.delivery.ambiguous_quarantined' &&
              e.targetId === postSendCrashId,
          ),
      ).toBe(true);

      const secondClaim = await pushProcessorA.claimBatch(10, 30000);
      expect(secondClaim).toHaveLength(0);
    });

    it('4. Stale worker finishing network call after lease loss cannot overwrite newer worker result', async () => {
      const delId = '99999999-4444-4000-8000-000000000004';
      await prisma.pushDelivery.create({
        data: {
          id: delId,
          notificationId: notifId,
          pushSubscriptionId: subId,
          status: PushDeliveryStatus.PENDING,
          nextAttemptAt: new Date(Date.now() - 5000),
        },
      });

      // Worker A claims with a short 20ms lease and enters sendNotification
      const claimedA = await pushProcessorA.claimBatch(1, 20);
      expect(claimedA).toHaveLength(1);

      let workerAPostSendResolve!: (val: any) => void;
      const workerASendPromise = new Promise<any>((resolve) => {
        workerAPostSendResolve = resolve;
      });
      let workerAStartedNetwork!: () => void;
      const workerAEnteredNetwork = new Promise<void>((resolve) => {
        workerAStartedNetwork = resolve;
      });

      jest
        .spyOn(webPushSender, 'sendNotification')
        .mockImplementationOnce(async () => {
          workerAStartedNetwork();
          return workerASendPromise;
        });

      const workerATask = pushProcessorA.processDelivery(claimedA[0]);
      await workerAEnteredNetwork;

      // Worker A's pre-send fence ran; wait slightly beyond the 20ms lease so claimExpiresAt < clock_timestamp()
      await new Promise((r) => setTimeout(r, 40));

      // Worker B runs claimBatch -> quarantines stale post-dispatch delivery A cleanly into FAILED [AMBIGUOUS_DELIVERY]
      const claimedB = await pushProcessorB.claimBatch(1, 30000);
      expect(claimedB).toHaveLength(0);

      // Now Worker A's stale HTTP 201 finally returns; fencing must reject overwrite with SKIPPED!
      workerAPostSendResolve({
        ok: true,
        statusCode: 201,
        retryAfterSeconds: null,
        errorMessage: null,
      });

      expect(await workerATask).toBe('SKIPPED');
      const finalRow = await prisma.pushDelivery.findUniqueOrThrow({
        where: { id: delId },
      });
      expect(finalRow.status).toBe(PushDeliveryStatus.FAILED);
      expect(finalRow.lastError).toContain('[AMBIGUOUS_DELIVERY]');
    });

    it('5. clock_timestamp() and GREATEST(clock_timestamp(), claimedAt) SQL expressions handle forward claimedAt clock skew', async () => {
      const delId = '99999999-4444-4000-8000-000000000005';
      const token = 'bbbbbbbb-0000-4000-8000-000000000005';
      const skewedClaimedAt = new Date(Date.now() + 10_000);

      await prisma.pushDelivery.create({
        data: {
          id: delId,
          notificationId: notifId,
          pushSubscriptionId: subId,
          status: PushDeliveryStatus.CLAIMED,
          claimToken: token,
          claimedAt: skewedClaimedAt,
          claimExpiresAt: new Date(Date.now() + 60_000),
          lastAttemptAt: null,
        },
      });

      let inFlightLastAttemptAt: Date | null = null;
      const sendSpy = jest
        .spyOn(webPushSender, 'sendNotification')
        .mockImplementationOnce(async () => {
          const inFlight = await prisma.pushDelivery.findUniqueOrThrow({
            where: { id: delId },
            select: { lastAttemptAt: true },
          });
          inFlightLastAttemptAt = inFlight.lastAttemptAt;
          return {
            ok: false,
            statusCode: 502,
            retryAfterSeconds: null,
            errorMessage: '[AMBIGUOUS_DELIVERY] Bad Gateway',
            ambiguous: true,
          };
        });

      const fetched = await prisma.pushDelivery.findUniqueOrThrow({
        where: { id: delId },
        include: {
          notification: true,
          pushSubscription: {
            include: {
              adminUser: { include: { notificationPreferences: true } },
            },
          },
        },
      });

      // Verify GREATEST(clock_timestamp(), claimedAt) SQL updated pre-send marker >= skewedClaimedAt before network I/O
      expect(await pushProcessorA.processDelivery(fetched as any)).toBe(
        'FAILED',
      );
      expect(sendSpy).toHaveBeenCalledTimes(1);
      expect(inFlightLastAttemptAt).not.toBeNull();
      expect(inFlightLastAttemptAt!.getTime()).toBeGreaterThanOrEqual(
        skewedClaimedAt.getTime(),
      );

      const after = await prisma.pushDelivery.findUniqueOrThrow({
        where: { id: delId },
      });
      expect(after.lastError).toContain('[AMBIGUOUS_DELIVERY]');
    });

    it('6, 7 & 8. Concurrent ambiguous acknowledgements under PostgreSQL READ COMMITTED: strictly one succeeds, one gets 409, preserves FAILED, emits event only after commit', async () => {
      const isolationRows = await prisma.$queryRaw<
        Array<{ transaction_isolation: string }>
      >`SHOW transaction_isolation`;
      expect(isolationRows[0].transaction_isolation).toBe('read committed');

      const delId = '99999999-4444-4000-8000-000000000006';
      await prisma.pushDelivery.create({
        data: {
          id: delId,
          notificationId: notifId,
          pushSubscriptionId: subId,
          status: PushDeliveryStatus.FAILED,
          attemptCount: 1,
          maxAttempts: 3,
          responseStatusCode: 504,
          finalizedAt: new Date(),
          lastError: '[AMBIGUOUS_DELIVERY] Upstream 504 gateway timeout',
        },
      });

      const sendSpy = jest.spyOn(webPushSender, 'sendNotification');
      const barrier = createBarrier(2);
      const [resA, resB] = await Promise.allSettled([
        barrier
          .wait()
          .then(() =>
            opsServiceA.acknowledgeAmbiguousDelivery(
              delId,
              superAdminId,
              'Operator A verified delivery receipt safely',
            ),
          ),
        barrier
          .wait()
          .then(() =>
            opsServiceB.acknowledgeAmbiguousDelivery(
              delId,
              superAdminId,
              'Operator B also attempted acknowledgement',
            ),
          ),
      ]);

      const fulfilled = [resA, resB].filter((r) => r.status === 'fulfilled');
      const rejected = [resA, resB].filter((r) => r.status === 'rejected');

      expect(fulfilled).toHaveLength(1);
      expect(rejected).toHaveLength(1);
      expect(rejected[0].reason).toBeInstanceOf(ConflictException);

      // Verify FAILED status preserved, never resent, claimBatch finds nothing, and 1 ack event recorded
      expect(sendSpy).not.toHaveBeenCalled();
      expect(await pushProcessorA.claimBatch(10, 30000)).toHaveLength(0);

      const saved = await prisma.pushDelivery.findUniqueOrThrow({
        where: { id: delId },
      });
      expect(saved.status).toBe(PushDeliveryStatus.FAILED);
      expect(saved.lastError).toMatch(
        /^\[AMBIGUOUS_DELIVERY\]\[ACKNOWLEDGED\]/,
      );

      const ackEvents = opsEvents
        .getRecentEvents()
        .events.filter((e) => e.event === 'ops.manual.ambiguous_acknowledged');
      expect(ackEvents).toHaveLength(1);
      expect(ackEvents[0].targetId).toBe(delId);
    });

    it('8b & H3 Regression: PostgreSQL cursor pagination handles identical timestamps deterministically without skips/duplicates', async () => {
      const sameTimestamp = new Date('2026-11-28T10:00:00.000Z');
      const ids = [
        '99999999-5555-4000-8000-000000000001',
        '99999999-5555-4000-8000-000000000002',
        '99999999-5555-4000-8000-000000000003',
        '99999999-5555-4000-8000-000000000004',
        '99999999-5555-4000-8000-000000000005',
      ];
      for (let i = 0; i < ids.length; i += 1) {
        const curNotifId = `99999999-6666-4000-8000-00000000000${i + 1}`;
        await prisma.notification.create({
          data: {
            id: curNotifId,
            eventType: 'APPOINTMENT_CREATED',
            category: NotificationCategory.APPOINTMENT,
            title: `H3 Cursor ${i}`,
            body: 'Body',
          },
        });
        await prisma.pushDelivery.create({
          data: {
            id: ids[i],
            notificationId: curNotifId,
            pushSubscriptionId: subId,
            status: PushDeliveryStatus.ACCEPTED,
            createdAt: sameTimestamp,
            acceptedAt: sameTimestamp,
            finalizedAt: sameTimestamp,
          },
        });
      }

      const page1 = await opsServiceA.listDeliveries({
        limit: 2,
        sortOrder: 'desc',
      });
      expect(page1.items).toHaveLength(2);
      expect(page1.pagination.hasMore).toBe(true);

      const page2 = await opsServiceA.listDeliveries({
        limit: 2,
        sortOrder: 'desc',
        cursor: page1.pagination.nextCursor!,
      });
      expect(page2.items).toHaveLength(2);
      expect(page2.pagination.hasMore).toBe(true);

      const page3 = await opsServiceA.listDeliveries({
        limit: 2,
        sortOrder: 'desc',
        cursor: page2.pagination.nextCursor!,
      });
      expect(page3.items).toHaveLength(1);
      expect(page3.pagination.hasMore).toBe(false);

      const collectedIds = [
        ...page1.items.map((i) => i.id),
        ...page2.items.map((i) => i.id),
        ...page3.items.map((i) => i.id),
      ];
      expect(collectedIds).toEqual([...ids].reverse());
    });
  },
);
