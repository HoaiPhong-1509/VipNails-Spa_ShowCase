import {
  PrismaClient,
  Role,
  NotificationCategory,
  SubscriptionStatus,
  PushDeliveryStatus,
} from '@prisma/client';
import {
  ConflictException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { PushDeliveryProcessorService } from './services/push-delivery-processor.service';
import { WebPushSenderService } from './services/web-push-sender.service';
import { PushSubscriptionService } from './services/push-subscription.service';
import { AdminNotificationsService } from './services/admin-notifications.service';
import { NOTIFICATION_EVENT_TYPES } from './contracts/notification-events';

const describeIntegration =
  process.env.RUN_ISOLATED_DB_TESTS === 'true' ? describe : describe.skip;

describeIntegration(
  'Push Delivery & Subscription PostgreSQL 16 Isolated Integration Tests',
  () => {
    let prisma: PrismaClient;
    let webPushSender: WebPushSenderService;
    let pushProcessor: PushDeliveryProcessorService;
    let pushSubscriptionService: PushSubscriptionService;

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
      pushProcessor = new PushDeliveryProcessorService(
        prisma as any,
        webPushSender,
      );
      pushSubscriptionService = new PushSubscriptionService(
        prisma as any,
        webPushSender,
      );
    });

    afterAll(async () => {
      await prisma.$disconnect();
    });

    beforeEach(async () => {
      jest.restoreAllMocks();
      // Clean up all notification tables before each test
      await prisma.pushDelivery.deleteMany({});
      await prisma.notificationRecipient.deleteMany({});
      await prisma.notification.deleteMany({});
      await prisma.notificationOutbox.deleteMany({});
      await prisma.pushSubscription.deleteMany({});
      await prisma.adminUser.deleteMany({});
    });

    it('Test 1 (Accepted Web Push Flow): 201 response transitions delivery to ACCEPTED and updates subscription lastDeliveredAt', async () => {
      const adminId = '11111111-1111-4000-8000-000000000001';
      const notifId = '22222222-2222-4000-8000-000000000001';
      const subId = '33333333-3333-4000-8000-000000000001';
      const delId = '44444444-4444-4000-8000-000000000001';

      await prisma.adminUser.create({
        data: {
          id: adminId,
          email: 'admin_test1@example.com',
          role: Role.ADMIN,
          isActive: true,
        },
      });

      await prisma.pushSubscription.create({
        data: {
          id: subId,
          adminUserId: adminId,
          endpoint: 'https://fcm.googleapis.com/fcm/send/sub-test-1',
          p256dh: 'mock-p256dh',
          auth: 'mock-auth',
          status: SubscriptionStatus.ACTIVE,
        },
      });

      await prisma.notification.create({
        data: {
          id: notifId,
          eventType: 'APPOINTMENT_CREATED',
          category: NotificationCategory.APPOINTMENT,
          title: 'New Appointment',
          body: 'Booking for tomorrow',
        },
      });

      await prisma.pushDelivery.create({
        data: {
          id: delId,
          notificationId: notifId,
          pushSubscriptionId: subId,
          status: PushDeliveryStatus.PENDING,
          attemptCount: 0,
          maxAttempts: 3,
          nextAttemptAt: new Date(Date.now() - 1000), // Ready now
        },
      });

      // Mock sendNotification to return 201 Created
      jest.spyOn(webPushSender, 'sendNotification').mockResolvedValueOnce({
        ok: true,
        statusCode: 201,
        retryAfterSeconds: null,
        errorMessage: null,
      });

      const claimed = await pushProcessor.claimBatch(10, 30000);
      expect(claimed).toHaveLength(1);
      expect(claimed[0].id).toBe(delId);
      expect(claimed[0].status).toBe(PushDeliveryStatus.CLAIMED);
      expect(claimed[0].claimToken).toBeDefined();

      const result = await pushProcessor.processBatch(claimed);
      expect(result.accepted).toBe(1);

      // Verify DB state
      const savedDel = await prisma.pushDelivery.findUniqueOrThrow({
        where: { id: delId },
      });
      expect(savedDel.status).toBe(PushDeliveryStatus.ACCEPTED);
      expect(savedDel.acceptedAt).toBeDefined();
      expect(savedDel.finalizedAt).toBeDefined();
      expect(savedDel.attemptCount).toBe(1);
      expect(savedDel.responseStatusCode).toBe(201);
      expect(savedDel.claimToken).toBeNull();
      expect(savedDel.claimedAt).toBeNull();
      expect(savedDel.claimExpiresAt).toBeNull();

      const savedSub = await prisma.pushSubscription.findUniqueOrThrow({
        where: { id: subId },
      });
      expect(savedSub.lastDeliveredAt).toBeDefined();
    });

    it('Test 2 (410 Gone Flow): Auto-expires subscription and cancels sibling pending deliveries', async () => {
      const adminId = '11111111-1111-4000-8000-000000000001';
      const subId = '33333333-3333-4000-8000-000000000001';
      const notifId1 = '22222222-2222-4000-8000-000000000001';
      const notifId2 = '22222222-2222-4000-8000-000000000002';
      const delId1 = '44444444-4444-4000-8000-000000000001';
      const delId2 = '44444444-4444-4000-8000-000000000002';

      await prisma.adminUser.create({
        data: {
          id: adminId,
          email: 'admin_test2@example.com',
          role: Role.ADMIN,
          isActive: true,
        },
      });

      await prisma.pushSubscription.create({
        data: {
          id: subId,
          adminUserId: adminId,
          endpoint: 'https://fcm.googleapis.com/fcm/send/sub-gone-1',
          p256dh: 'mock-p256dh',
          auth: 'mock-auth',
          status: SubscriptionStatus.ACTIVE,
        },
      });

      await prisma.notification.createMany({
        data: [
          {
            id: notifId1,
            eventType: 'APPOINTMENT_CREATED',
            category: NotificationCategory.APPOINTMENT,
            title: 'Appt 1',
            body: 'Booking 1',
          },
          {
            id: notifId2,
            eventType: 'APPOINTMENT_CANCELLED',
            category: NotificationCategory.APPOINTMENT,
            title: 'Appt 2',
            body: 'Booking 2',
          },
        ],
      });

      await prisma.pushDelivery.createMany({
        data: [
          {
            id: delId1,
            notificationId: notifId1,
            pushSubscriptionId: subId,
            status: PushDeliveryStatus.PENDING,
            attemptCount: 0,
            maxAttempts: 3,
            nextAttemptAt: new Date(Date.now() - 1000),
          },
          {
            id: delId2,
            notificationId: notifId2,
            pushSubscriptionId: subId,
            status: PushDeliveryStatus.PENDING,
            attemptCount: 0,
            maxAttempts: 3,
            nextAttemptAt: new Date(Date.now() + 60000), // Sibling delivery
          },
        ],
      });

      // Mock sendNotification returning 410 Gone
      jest.spyOn(webPushSender, 'sendNotification').mockResolvedValueOnce({
        ok: false,
        statusCode: 410,
        retryAfterSeconds: null,
        errorMessage: 'subscription has ceased to be valid',
      });

      // Claim delId1 only
      const claimed = await pushProcessor.claimBatch(1, 30000);
      expect(claimed).toHaveLength(1);
      expect(claimed[0].id).toBe(delId1);

      const outcome = await pushProcessor.processDelivery(claimed[0]);
      expect(outcome).toBe('EXPIRED');

      // 1. Verify delId1 is EXPIRED
      const savedDel1 = await prisma.pushDelivery.findUniqueOrThrow({
        where: { id: delId1 },
      });
      expect(savedDel1.status).toBe(PushDeliveryStatus.EXPIRED);
      expect(savedDel1.responseStatusCode).toBe(410);
      expect(savedDel1.finalizedAt).toBeDefined();

      // 2. Verify subscription is marked EXPIRED
      const savedSub = await prisma.pushSubscription.findUniqueOrThrow({
        where: { id: subId },
      });
      expect(savedSub.status).toBe(SubscriptionStatus.EXPIRED);
      expect(savedSub.expiredAt).toBeDefined();

      // 3. Verify sibling delId2 is automatically CANCELLED
      const savedDel2 = await prisma.pushDelivery.findUniqueOrThrow({
        where: { id: delId2 },
      });
      expect(savedDel2.status).toBe(PushDeliveryStatus.CANCELLED);
      expect(savedDel2.finalizedAt).toBeDefined();
      expect(savedDel2.lastError).toContain('Subscription expired (404/410)');
    });

    it('Test 3 (503 Service Unavailable / Retry Backoff -> Terminal FAILED): Retries on attempt 1, terminates on attempt 2', async () => {
      const adminId = '11111111-1111-4000-8000-000000000001';
      const subId = '33333333-3333-4000-8000-000000000001';
      const notifId = '22222222-2222-4000-8000-000000000001';
      const delId = '44444444-4444-4000-8000-000000000001';

      await prisma.adminUser.create({
        data: {
          id: adminId,
          email: 'admin_test3@example.com',
          role: Role.ADMIN,
          isActive: true,
        },
      });

      await prisma.pushSubscription.create({
        data: {
          id: subId,
          adminUserId: adminId,
          endpoint: 'https://fcm.googleapis.com/fcm/send/sub-503-1',
          p256dh: 'mock-p256dh',
          auth: 'mock-auth',
          status: SubscriptionStatus.ACTIVE,
        },
      });

      await prisma.notification.create({
        data: {
          id: notifId,
          eventType: NOTIFICATION_EVENT_TYPES.SECURITY_ACCOUNT_LOCKED,
          category: NotificationCategory.SECURITY,
          title: 'Security Alert',
          body: 'Alert body',
        },
      });

      await prisma.pushDelivery.create({
        data: {
          id: delId,
          notificationId: notifId,
          pushSubscriptionId: subId,
          status: PushDeliveryStatus.PENDING,
          attemptCount: 0,
          maxAttempts: 2,
          nextAttemptAt: new Date(Date.now() - 1000),
        },
      });

      // First attempt: 503 Service Unavailable with Retry-After 15s
      jest.spyOn(webPushSender, 'sendNotification').mockResolvedValueOnce({
        ok: false,
        statusCode: 503,
        retryAfterSeconds: 15,
        errorMessage: 'Service Unavailable',
      });

      const claimed1 = await pushProcessor.claimBatch(10, 30000);
      expect(claimed1).toHaveLength(1);

      const outcome1 = await pushProcessor.processDelivery(claimed1[0]);
      expect(outcome1).toBe('RETRY');

      const delAttempt1 = await prisma.pushDelivery.findUniqueOrThrow({
        where: { id: delId },
      });
      expect(delAttempt1.status).toBe(PushDeliveryStatus.RETRY);
      expect(delAttempt1.attemptCount).toBe(1);
      expect(delAttempt1.responseStatusCode).toBe(503);
      expect(delAttempt1.claimToken).toBeNull();
      expect(delAttempt1.nextAttemptAt!.getTime()).toBeGreaterThan(Date.now());

      // Advance nextAttemptAt to past to simulate timeout elapsed
      await prisma.pushDelivery.update({
        where: { id: delId },
        data: { nextAttemptAt: new Date(Date.now() - 1000) },
      });

      // Second attempt: 503 again -> should exceed maxAttempts (2) and become FAILED
      jest.spyOn(webPushSender, 'sendNotification').mockResolvedValueOnce({
        ok: false,
        statusCode: 503,
        retryAfterSeconds: null,
        errorMessage: 'Service Unavailable',
      });

      const claimed2 = await pushProcessor.claimBatch(10, 30000);
      expect(claimed2).toHaveLength(1);

      const outcome2 = await pushProcessor.processDelivery(claimed2[0]);
      expect(outcome2).toBe('FAILED');

      const delAttempt2 = await prisma.pushDelivery.findUniqueOrThrow({
        where: { id: delId },
      });
      expect(delAttempt2.status).toBe(PushDeliveryStatus.FAILED);
      expect(delAttempt2.attemptCount).toBe(2);
      expect(delAttempt2.finalizedAt).toBeDefined();
      expect(delAttempt2.claimToken).toBeNull();
    });

    it('Test 4 (Stale Lease Recovery & claimToken Fencing): Reclaims expired lease and protects against stale update overwrite', async () => {
      const adminId = '11111111-1111-4000-8000-000000000001';
      const subId = '33333333-3333-4000-8000-000000000001';
      const notifId = '22222222-2222-4000-8000-000000000001';
      const delId = '44444444-4444-4000-8000-000000000001';

      await prisma.adminUser.create({
        data: {
          id: adminId,
          email: 'admin_test4@example.com',
          role: Role.ADMIN,
          isActive: true,
        },
      });

      await prisma.pushSubscription.create({
        data: {
          id: subId,
          adminUserId: adminId,
          endpoint: 'https://fcm.googleapis.com/fcm/send/sub-stale-1',
          p256dh: 'mock-p256dh',
          auth: 'mock-auth',
          status: SubscriptionStatus.ACTIVE,
        },
      });

      await prisma.notification.create({
        data: {
          id: notifId,
          eventType: 'APPOINTMENT_CREATED',
          category: NotificationCategory.APPOINTMENT,
          title: 'Stale Appt',
          body: 'Details',
        },
      });

      const oldToken = 'aaaaaaaa-aaaa-4000-8000-000000000001';
      // Seed delivery in CLAIMED status with expired lease
      await prisma.pushDelivery.create({
        data: {
          id: delId,
          notificationId: notifId,
          pushSubscriptionId: subId,
          status: PushDeliveryStatus.CLAIMED,
          claimToken: oldToken,
          claimedAt: new Date(Date.now() - 60000),
          claimExpiresAt: new Date(Date.now() - 5000), // Expired 5 seconds ago
          attemptCount: 0,
          maxAttempts: 3,
        },
      });

      // Claim batch should reclaim the stale leased item
      const claimed = await pushProcessor.claimBatch(10, 30000);
      expect(claimed).toHaveLength(1);
      expect(claimed[0].id).toBe(delId);
      expect(claimed[0].claimToken).not.toBe(oldToken); // New UUID claimToken

      const newToken = claimed[0].claimToken!;

      // Verify fencing protection: simulating worker with oldToken trying to process
      // Under H4 pre-send fencing, stale claimToken is rejected in SQL before any network call.
      const staleWorkerItem = { ...claimed[0], claimToken: oldToken };
      const sendSpy = jest.spyOn(webPushSender, 'sendNotification');

      const staleOutcome = await pushProcessor.processDelivery(staleWorkerItem);
      expect(staleOutcome).toBe('SKIPPED');
      expect(sendSpy).not.toHaveBeenCalled();

      // DB row must still be CLAIMED with newToken
      const currentDel = await prisma.pushDelivery.findUniqueOrThrow({
        where: { id: delId },
      });
      expect(currentDel.status).toBe(PushDeliveryStatus.CLAIMED);
      expect(currentDel.claimToken).toBe(newToken);

      // Now valid worker with newToken processes with RFC 8030 HTTP 201
      sendSpy.mockResolvedValueOnce({
        ok: true,
        statusCode: 201,
        retryAfterSeconds: null,
        errorMessage: null,
      });

      const validOutcome = await pushProcessor.processDelivery(claimed[0]);
      expect(validOutcome).toBe('ACCEPTED');

      const finalizedDel = await prisma.pushDelivery.findUniqueOrThrow({
        where: { id: delId },
      });
      expect(finalizedDel.status).toBe(PushDeliveryStatus.ACCEPTED);
      expect(finalizedDel.claimToken).toBeNull();
    });

    it('Test 5 (PushSubscriptionService Anti-Hijacking & Revocation): Enforces 409 Conflict across admins and cancels pending deliveries on revoke', async () => {
      const adminAId = '11111111-1111-4000-8000-000000000001';
      const adminBId = '11111111-1111-4000-8000-000000000002';
      const endpoint =
        'https://fcm.googleapis.com/fcm/send/shared-device-token';

      await prisma.adminUser.createMany({
        data: [
          {
            id: adminAId,
            email: 'admin_a@example.com',
            role: Role.ADMIN,
            isActive: true,
          },
          {
            id: adminBId,
            email: 'admin_b@example.com',
            role: Role.ADMIN,
            isActive: true,
          },
        ],
      });

      // 1. Admin A registers endpoint
      const subA = await pushSubscriptionService.registerSubscription(
        adminAId,
        {
          endpoint,
          p256dh: 'p256dh-a',
          auth: 'auth-a',
          deviceLabel: 'Admin A iPad',
        },
      );
      expect(subA.id).toBeDefined();
      expect(subA.adminUserId).toBe(adminAId);
      expect(subA.status).toBe(SubscriptionStatus.ACTIVE);

      // 2. Admin B attempts to register same endpoint -> ConflictException (409)
      await expect(
        pushSubscriptionService.registerSubscription(adminBId, {
          endpoint,
          p256dh: 'p256dh-b',
          auth: 'auth-b',
        }),
      ).rejects.toThrow(ConflictException);

      // 3. Admin A registers same endpoint again -> Updates keys & re-activates
      const subAReactivated =
        await pushSubscriptionService.registerSubscription(adminAId, {
          endpoint,
          p256dh: 'p256dh-updated',
          auth: 'auth-updated',
          deviceLabel: 'Admin A iPad Pro',
        });
      expect(subAReactivated.id).toBe(subA.id);
      expect(subAReactivated.p256dh).toBe('p256dh-updated');

      // 4. Create notification & pending delivery for Sub A
      const notif = await prisma.notification.create({
        data: {
          eventType: 'APPOINTMENT_CREATED',
          category: NotificationCategory.APPOINTMENT,
          title: 'Pending Delivery Test',
          body: 'Details',
        },
      });

      const del = await prisma.pushDelivery.create({
        data: {
          notificationId: notif.id,
          pushSubscriptionId: subA.id,
          status: PushDeliveryStatus.PENDING,
        },
      });

      // 5. Admin A revokes subscription
      const revokedSub = await pushSubscriptionService.revokeSubscription(
        adminAId,
        subA.id,
      );
      expect(revokedSub.status).toBe(SubscriptionStatus.REVOKED);
      expect(revokedSub.revokedAt).toBeDefined();

      // Verify pending delivery was cancelled
      const cancelledDel = await prisma.pushDelivery.findUniqueOrThrow({
        where: { id: del.id },
      });
      expect(cancelledDel.status).toBe(PushDeliveryStatus.CANCELLED);
      expect(cancelledDel.finalizedAt).toBeDefined();
      expect(cancelledDel.lastError).toContain('Subscription revoked by user');

      // 6. Admin B cannot revoke Admin A's subscription -> NotFoundException (404)
      await expect(
        pushSubscriptionService.revokeSubscription(adminBId, subA.id),
      ).rejects.toThrow(NotFoundException);
    });

    it('Test 6 (404 Expiry, Unrelated Device Isolation & Expired Recovery): 404 expires Sub A only, leaves Device B & Admin B intact, and allows re-registration recovery', async () => {
      const adminAId = '11111111-1111-4000-8000-000000000021';
      const adminBId = '11111111-1111-4000-8000-000000000022';

      await prisma.adminUser.createMany({
        data: [
          {
            id: adminAId,
            email: 'admin_a_recovery@example.com',
            role: Role.ADMIN,
            isActive: true,
          },
          {
            id: adminBId,
            email: 'admin_b_isolated@example.com',
            role: Role.ADMIN,
            isActive: true,
          },
        ],
      });

      const subA1 = await pushSubscriptionService.registerSubscription(
        adminAId,
        {
          endpoint: 'https://fcm.googleapis.com/fcm/send/a-device-1',
          p256dh: 'p-a1',
          auth: 'a-a1',
          deviceLabel: 'A Device 1',
        },
      );
      const subA2 = await pushSubscriptionService.registerSubscription(
        adminAId,
        {
          endpoint: 'https://fcm.googleapis.com/fcm/send/a-device-2',
          p256dh: 'p-a2',
          auth: 'a-a2',
          deviceLabel: 'A Device 2',
        },
      );
      const subB1 = await pushSubscriptionService.registerSubscription(
        adminBId,
        {
          endpoint: 'https://fcm.googleapis.com/fcm/send/b-device-1',
          p256dh: 'p-b1',
          auth: 'a-b1',
          deviceLabel: 'B Device 1',
        },
      );

      const notif = await prisma.notification.create({
        data: {
          eventType: 'APPOINTMENT_CREATED',
          category: NotificationCategory.APPOINTMENT,
          title: 'Appt',
          body: 'Body',
        },
      });

      await prisma.pushDelivery.create({
        data: {
          notificationId: notif.id,
          pushSubscriptionId: subA1.id,
          status: PushDeliveryStatus.PENDING,
          nextAttemptAt: new Date(Date.now() - 1000),
        },
      });

      jest.spyOn(webPushSender, 'sendNotification').mockResolvedValueOnce({
        ok: false,
        statusCode: 404,
        retryAfterSeconds: null,
        errorMessage: 'Not Found',
      });

      const claimed = await pushProcessor.claimBatch(10, 30000);
      expect(claimed).toHaveLength(1);
      expect(await pushProcessor.processDelivery(claimed[0])).toBe('EXPIRED');

      // Only subA1 is EXPIRED; subA2 and subB1 stay ACTIVE
      expect(
        (
          await prisma.pushSubscription.findUniqueOrThrow({
            where: { id: subA1.id },
          })
        ).status,
      ).toBe(SubscriptionStatus.EXPIRED);
      expect(
        (
          await prisma.pushSubscription.findUniqueOrThrow({
            where: { id: subA2.id },
          })
        ).status,
      ).toBe(SubscriptionStatus.ACTIVE);
      expect(
        (
          await prisma.pushSubscription.findUniqueOrThrow({
            where: { id: subB1.id },
          })
        ).status,
      ).toBe(SubscriptionStatus.ACTIVE);

      // Recover expired subA1 by re-registering same endpoint with fresh keys (preserves label if omitted)
      const recovered = await pushSubscriptionService.registerSubscription(
        adminAId,
        {
          endpoint: subA1.endpoint,
          p256dh: 'p-a1-fresh',
          auth: 'a-a1-fresh',
        },
      );
      expect(recovered.id).toBe(subA1.id);
      expect(recovered.status).toBe(SubscriptionStatus.ACTIVE);
      expect(recovered.expiredAt).toBeNull();
      expect(recovered.deviceLabel).toBe('A Device 1');
    });

    it('Test 7 (Revoke During In-Flight Claim & Logout Device Independence): Revoke cancels CLAIMED safely without worker overwrite, and logout A preserves Device B', async () => {
      const adminAId = '11111111-1111-4000-8000-000000000031';
      const adminBId = '11111111-1111-4000-8000-000000000032';

      await prisma.adminUser.createMany({
        data: [
          {
            id: adminAId,
            email: 'admin_a_logout@example.com',
            role: Role.ADMIN,
            isActive: true,
          },
          {
            id: adminBId,
            email: 'admin_b_logout@example.com',
            role: Role.ADMIN,
            isActive: true,
          },
        ],
      });

      const subA = await pushSubscriptionService.registerSubscription(
        adminAId,
        {
          endpoint: 'https://fcm.googleapis.com/fcm/send/logout-device-a',
          p256dh: 'pa',
          auth: 'aa',
          deviceLabel: 'Device A',
        },
      );
      const subB = await pushSubscriptionService.registerSubscription(
        adminAId,
        {
          endpoint: 'https://fcm.googleapis.com/fcm/send/logout-device-b',
          p256dh: 'pb',
          auth: 'ab',
          deviceLabel: 'Device B',
        },
      );

      const notif = await prisma.notification.create({
        data: {
          eventType: 'APPOINTMENT_CREATED',
          category: NotificationCategory.APPOINTMENT,
          title: 'In-flight test',
          body: 'Body',
        },
      });
      const delA = await prisma.pushDelivery.create({
        data: {
          notificationId: notif.id,
          pushSubscriptionId: subA.id,
          status: PushDeliveryStatus.PENDING,
          nextAttemptAt: new Date(Date.now() - 1000),
        },
      });

      // Claim delivery A while ACTIVE, then revoke subA mid-flight before send finishes
      const claimed = await pushProcessor.claimBatch(10, 30000);
      expect(claimed).toHaveLength(1);
      await pushSubscriptionService.revokeSubscription(adminAId, subA.id);

      jest.spyOn(webPushSender, 'sendNotification').mockResolvedValueOnce({
        ok: true,
        statusCode: 201,
        retryAfterSeconds: null,
        errorMessage: null,
      });
      const outcome = await pushProcessor.processDelivery(claimed[0]);
      expect(outcome).toBe('SKIPPED');
      expect(
        (
          await prisma.pushDelivery.findUniqueOrThrow({
            where: { id: delA.id },
          })
        ).status,
      ).toBe(PushDeliveryStatus.CANCELLED);
      expect(
        (
          await prisma.pushSubscription.findUniqueOrThrow({
            where: { id: subB.id },
          })
        ).status,
      ).toBe(SubscriptionStatus.ACTIVE);

      // Re-activate Device A; Admin B cannot revoke Device A via logout endpoint; Admin A logging out on A preserves Device B
      await pushSubscriptionService.registerSubscription(adminAId, {
        endpoint: subA.endpoint,
        p256dh: 'pa2',
        auth: 'aa2',
      });
      expect(
        await pushSubscriptionService.revokeByEndpoint(adminBId, subA.endpoint),
      ).toBeNull();
      expect(
        (
          await prisma.pushSubscription.findUniqueOrThrow({
            where: { id: subA.id },
          })
        ).status,
      ).toBe(SubscriptionStatus.ACTIVE);

      const logoutRevoked = await pushSubscriptionService.revokeByEndpoint(
        adminAId,
        subA.endpoint,
      );
      expect(logoutRevoked?.status).toBe(SubscriptionStatus.REVOKED);
      expect(
        (
          await prisma.pushSubscription.findUniqueOrThrow({
            where: { id: subB.id },
          })
        ).status,
      ).toBe(SubscriptionStatus.ACTIVE);
    });

    it('Test 8 (Concurrent 2-Worker SKIP LOCKED & VAPID 401 -> 201 Auto-Recovery): Disjoint worker claims and health check 503->200 recovery', async () => {
      const adminId = '11111111-1111-4000-8000-000000000041';
      await prisma.adminUser.create({
        data: {
          id: adminId,
          email: 'worker_race@example.com',
          role: Role.SUPER_ADMIN,
          isActive: true,
        },
      });

      const sub = await pushSubscriptionService.registerSubscription(adminId, {
        endpoint: 'https://fcm.googleapis.com/fcm/send/worker-race-sub',
        p256dh: 'p-race',
        auth: 'a-race',
      });

      const n1 = await prisma.notification.create({
        data: {
          eventType: 'APPOINTMENT_CREATED',
          category: NotificationCategory.APPOINTMENT,
          title: 'N1',
          body: 'B1',
        },
      });
      const n2 = await prisma.notification.create({
        data: {
          eventType: 'APPOINTMENT_CREATED',
          category: NotificationCategory.APPOINTMENT,
          title: 'N2',
          body: 'B2',
        },
      });

      const d1 = await prisma.pushDelivery.create({
        data: {
          notificationId: n1.id,
          pushSubscriptionId: sub.id,
          status: PushDeliveryStatus.PENDING,
          nextAttemptAt: new Date(Date.now() - 2000),
        },
      });
      const d2 = await prisma.pushDelivery.create({
        data: {
          notificationId: n2.id,
          pushSubscriptionId: sub.id,
          status: PushDeliveryStatus.PENDING,
          nextAttemptAt: new Date(Date.now() - 1000),
        },
      });

      const processor2 = new PushDeliveryProcessorService(
        prisma as any,
        webPushSender,
      );
      const [claim1, claim2] = await Promise.all([
        pushProcessor.claimBatch(1, 30000),
        processor2.claimBatch(1, 30000),
      ]);
      expect(claim1).toHaveLength(1);
      expect(claim2).toHaveLength(1);
      expect(claim1[0].id).not.toBe(claim2[0].id);

      // Worker 1 hits 401 VAPID auth failure -> FAILED + health check becomes 503
      const sendSpy = jest.spyOn(webPushSender, 'sendNotification');
      sendSpy.mockClear();
      sendSpy
        .mockResolvedValueOnce({
          ok: false,
          statusCode: 401,
          retryAfterSeconds: null,
          errorMessage: '401 Unauthorized',
        })
        .mockResolvedValueOnce({
          ok: true,
          statusCode: 201,
          retryAfterSeconds: null,
          errorMessage: null,
        });

      expect(await pushProcessor.processDelivery(claim1[0])).toBe('FAILED');
      expect(pushProcessor.getConsecutiveVapidAuthErrors()).toBe(1);

      const adminNotifService = new AdminNotificationsService(
        prisma as any,
        { isConfigured: () => true, getPublicKey: () => 'pk' } as any,
        pushProcessor,
      );
      await expect(
        adminNotifService.getPublicNotificationHealth(true),
      ).rejects.toThrow(ServiceUnavailableException);

      // Ensure acceptedAt of recovery is strictly > failed updatedAt, then Worker 1 sends 201 ACCEPTED
      await new Promise((r) => setTimeout(r, 20));
      expect(await pushProcessor.processDelivery(claim2[0])).toBe('ACCEPTED');
      expect(pushProcessor.getConsecutiveVapidAuthErrors()).toBe(0);

      const recovered =
        await adminNotifService.getPublicNotificationHealth(true);
      expect(recovered.status).toBe('ok');
      expect(sendSpy).toHaveBeenCalledTimes(2);
      expect(
        (await prisma.pushDelivery.findUniqueOrThrow({ where: { id: d1.id } }))
          .id,
      ).toBe(d1.id);
      expect(
        (await prisma.pushDelivery.findUniqueOrThrow({ where: { id: d2.id } }))
          .id,
      ).toBe(d2.id);
    });
  },
);
