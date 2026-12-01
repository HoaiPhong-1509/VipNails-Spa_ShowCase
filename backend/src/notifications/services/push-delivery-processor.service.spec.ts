import {
  PushDeliveryStatus,
  SubscriptionStatus,
  NotificationCategory,
  Role,
} from '@prisma/client';
import {
  PushDeliveryProcessorService,
  PushDeliveryWithDetails,
} from './push-delivery-processor.service';
import { WebPushSenderService } from './web-push-sender.service';
import { NotificationOpsEventsService } from './notification-ops-events.service';
import { NOTIFICATION_EVENT_TYPES } from '../contracts/notification-events';

describe('PushDeliveryProcessorService', () => {
  let processor: PushDeliveryProcessorService;
  let mockPrisma: any;
  let mockWebPushSender: any;
  let mockTx: any;
  let opsEvents: NotificationOpsEventsService;

  beforeEach(() => {
    opsEvents = new NotificationOpsEventsService();
    mockTx = {
      pushDelivery: {
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      pushSubscription: {
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
    };

    mockPrisma = {
      // Default pre-send lastAttemptAt fence returns 1 matching row
      $queryRaw: jest.fn().mockResolvedValue([{ id: 'del-1' }]),
      $transaction: jest.fn((cb) => cb(mockTx)),
      pushDelivery: {
        findMany: jest.fn(),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        count: jest.fn().mockResolvedValue(0),
      },
      pushSubscription: {
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
    };

    mockWebPushSender = {
      buildWirePayload: jest.fn().mockReturnValue({
        notificationId: 'notif-1',
        eventType: 'APPOINTMENT_CREATED',
        category: 'APPOINTMENT',
        title: 'Title',
        body: 'Body',
        entityType: null,
        entityId: null,
        url: '/admin/appointments',
        createdAt: new Date().toISOString(),
      }),
      sendNotification: jest.fn().mockResolvedValue({
        ok: true,
        statusCode: 201,
        retryAfterSeconds: null,
        errorMessage: null,
        networkOutcome: 'ACCEPTED',
        knownNotSent: false,
        ambiguous: false,
      }),
    };

    processor = new PushDeliveryProcessorService(
      mockPrisma,
      mockWebPushSender as unknown as WebPushSenderService,
      opsEvents,
    );
  });

  const createMockItem = (
    overrides?: Partial<PushDeliveryWithDetails>,
  ): PushDeliveryWithDetails => {
    return {
      id: 'del-1',
      notificationId: 'notif-1',
      pushSubscriptionId: 'sub-1',
      status: PushDeliveryStatus.CLAIMED,
      claimToken: 'token-uuid-1',
      attemptCount: 0,
      maxAttempts: 3,
      nextAttemptAt: new Date(),
      expiresAt: null,
      lastAttemptAt: null,
      acceptedAt: null,
      finalizedAt: null,
      claimedAt: new Date(),
      claimExpiresAt: new Date(Date.now() + 30000),
      responseStatusCode: null,
      lastError: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      notification: {
        id: 'notif-1',
        outboxId: 'outbox-1',
        eventType: 'APPOINTMENT_CREATED',
        category: NotificationCategory.APPOINTMENT,
        title: 'New Appt',
        body: 'Details',
        entityType: 'APPOINTMENT',
        entityId: 'appt-1',
        metadata: null,
        escalatedAt: null,
        createdAt: new Date(),
      },
      pushSubscription: {
        id: 'sub-1',
        adminUserId: 'admin-1',
        endpoint: 'https://push.example.com/sub-1',
        p256dh: 'p256-key',
        auth: 'auth-key',
        userAgent: 'Chrome',
        deviceLabel: null,
        status: SubscriptionStatus.ACTIVE,
        lastDeliveredAt: null,
        revokedAt: null,
        expiredAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        adminUser: {
          id: 'admin-1',
          isActive: true,
          lockedUntil: null,
          role: Role.SUPER_ADMIN,
          notificationPreferences: [],
        },
      },
      ...overrides,
    };
  };

  it('claimBatch quarantines expired post-dispatch CLAIMED rows first and claims remaining eligible rows by claimToken', async () => {
    mockPrisma.$queryRaw
      .mockResolvedValueOnce([
        { id: 'del-ambig', notificationId: 'notif-x', attemptCount: 1 },
      ])
      .mockResolvedValueOnce([
        { id: 'del-1', claimToken: 'token-1' },
        { id: 'del-2', claimToken: 'token-2' },
      ]);

    mockPrisma.pushDelivery.findMany.mockResolvedValue([
      createMockItem({ id: 'del-1', claimToken: 'token-1' }),
      createMockItem({ id: 'del-2', claimToken: 'token-2' }),
    ]);

    const result = await processor.claimBatch(20, 30000);
    expect(result).toHaveLength(2);
    expect(mockPrisma.$queryRaw).toHaveBeenCalledTimes(2);
    expect(
      opsEvents
        .getRecentEvents()
        .events.some((e) => e.event === 'push.delivery.ambiguous_quarantined'),
    ).toBe(true);
    expect(mockPrisma.pushDelivery.findMany).toHaveBeenCalledWith({
      where: { id: { in: ['del-1', 'del-2'] } },
      include: {
        notification: true,
        pushSubscription: {
          include: {
            adminUser: {
              include: {
                notificationPreferences: true,
              },
            },
          },
        },
      },
    });
  });

  it('processDelivery returns SKIPPED when item has no claimToken', async () => {
    const item = createMockItem({ claimToken: null });
    const outcome = await processor.processDelivery(item);
    expect(outcome).toBe('SKIPPED');
    expect(mockWebPushSender.sendNotification).not.toHaveBeenCalled();
  });

  it('processDelivery cancels delivery if subscription is no longer ACTIVE', async () => {
    const item = createMockItem();
    item.pushSubscription.status = SubscriptionStatus.REVOKED;

    const outcome = await processor.processDelivery(item);
    expect(outcome).toBe('CANCELLED');
    expect(mockWebPushSender.sendNotification).not.toHaveBeenCalled();
    expect(mockPrisma.pushDelivery.updateMany).toHaveBeenCalledWith({
      where: {
        id: 'del-1',
        status: PushDeliveryStatus.CLAIMED,
        claimToken: 'token-uuid-1',
      },
      data: expect.objectContaining({
        status: PushDeliveryStatus.CANCELLED,
      }),
    });
  });

  it('processDelivery cancels delivery if admin is deactivated (P0-3c)', async () => {
    const item = createMockItem();
    item.pushSubscription.adminUser!.isActive = false;

    const outcome = await processor.processDelivery(item);
    expect(outcome).toBe('CANCELLED');
    expect(mockWebPushSender.sendNotification).not.toHaveBeenCalled();
    expect(mockPrisma.pushDelivery.updateMany).toHaveBeenCalledWith({
      where: {
        id: 'del-1',
        status: PushDeliveryStatus.CLAIMED,
        claimToken: 'token-uuid-1',
      },
      data: expect.objectContaining({
        status: PushDeliveryStatus.CANCELLED,
        lastError: 'Admin user is deactivated or not found',
      }),
    });
  });

  it('processDelivery cancels delivery if admin is locked (P0-3c)', async () => {
    const item = createMockItem();
    item.pushSubscription.adminUser!.lockedUntil = new Date(
      Date.now() + 600000,
    );

    const outcome = await processor.processDelivery(item);
    expect(outcome).toBe('CANCELLED');
    expect(mockWebPushSender.sendNotification).not.toHaveBeenCalled();
    expect(mockPrisma.pushDelivery.updateMany).toHaveBeenCalledWith({
      where: {
        id: 'del-1',
        status: PushDeliveryStatus.CLAIMED,
        claimToken: 'token-uuid-1',
      },
      data: expect.objectContaining({
        status: PushDeliveryStatus.CANCELLED,
        lastError: 'Admin user account is locked',
      }),
    });
  });

  it('processDelivery cancels delivery if category is not allowed for role (P0-3c)', async () => {
    const item = createMockItem();
    item.pushSubscription.adminUser!.role = 'MANAGER' as any;
    item.notification.category = NotificationCategory.SECURITY;

    const outcome = await processor.processDelivery(item);
    expect(outcome).toBe('CANCELLED');
    expect(mockWebPushSender.sendNotification).not.toHaveBeenCalled();
    expect(mockPrisma.pushDelivery.updateMany).toHaveBeenCalledWith({
      where: {
        id: 'del-1',
        status: PushDeliveryStatus.CLAIMED,
        claimToken: 'token-uuid-1',
      },
      data: expect.objectContaining({
        status: PushDeliveryStatus.CANCELLED,
        lastError: expect.stringContaining('is not permitted for role MANAGER'),
      }),
    });
  });

  it('processDelivery cancels delivery if ADMIN receives sensitive security event (Plan A)', async () => {
    const item = createMockItem();
    item.pushSubscription.adminUser!.role = Role.ADMIN;
    item.notification.category = NotificationCategory.SECURITY;
    item.notification.eventType =
      NOTIFICATION_EVENT_TYPES.SECURITY_ADMIN_ROLE_CHANGED;

    const outcome = await processor.processDelivery(item);
    expect(outcome).toBe('CANCELLED');
    expect(mockWebPushSender.sendNotification).not.toHaveBeenCalled();
    expect(mockPrisma.pushDelivery.updateMany).toHaveBeenCalledWith({
      where: {
        id: 'del-1',
        status: PushDeliveryStatus.CLAIMED,
        claimToken: 'token-uuid-1',
      },
      data: expect.objectContaining({
        status: PushDeliveryStatus.CANCELLED,
        lastError: expect.stringContaining('is not permitted for role ADMIN'),
      }),
    });
  });

  it('processDelivery accepts delivery when MANAGER is the directly affected target of a security event (Pre-Phase H)', async () => {
    const item = createMockItem();
    item.pushSubscription.adminUser!.role = Role.MANAGER;
    item.pushSubscription.adminUser!.id = 'admin-1';
    item.notification.category = NotificationCategory.SECURITY;
    item.notification.eventType =
      NOTIFICATION_EVENT_TYPES.SECURITY_ADMIN_ROLE_CHANGED;
    item.notification.entityType = 'ADMIN_USER';
    item.notification.entityId = 'admin-1';

    const outcome = await processor.processDelivery(item);
    expect(outcome).toBe('ACCEPTED');
    expect(mockWebPushSender.sendNotification).toHaveBeenCalledTimes(1);
  });

  it('processDelivery accepts delivery when ADMIN is the directly affected target of SECURITY_ADMIN_DEACTIVATED (Pre-Phase H)', async () => {
    const item = createMockItem();
    item.pushSubscription.adminUser!.role = Role.ADMIN;
    item.pushSubscription.adminUser!.id = 'admin-1';
    item.notification.category = NotificationCategory.SECURITY;
    item.notification.eventType =
      NOTIFICATION_EVENT_TYPES.SECURITY_ADMIN_DEACTIVATED;
    item.notification.entityType = 'ADMIN_USER';
    item.notification.entityId = 'admin-1';

    const outcome = await processor.processDelivery(item);
    expect(outcome).toBe('ACCEPTED');
    expect(mockWebPushSender.sendNotification).toHaveBeenCalledTimes(1);
  });

  it('processDelivery cancels direct security delivery if target adminUser is inactive or locked or entityId differs', async () => {
    const otherTargetItem = createMockItem();
    otherTargetItem.pushSubscription.adminUser!.role = Role.MANAGER;
    otherTargetItem.pushSubscription.adminUser!.id = 'admin-1';
    otherTargetItem.notification.category = NotificationCategory.SECURITY;
    otherTargetItem.notification.eventType =
      NOTIFICATION_EVENT_TYPES.SECURITY_ADMIN_ROLE_CHANGED;
    otherTargetItem.notification.entityType = 'ADMIN_USER';
    otherTargetItem.notification.entityId = 'other-admin';
    expect(await processor.processDelivery(otherTargetItem)).toBe('CANCELLED');

    const inactiveTargetItem = createMockItem();
    inactiveTargetItem.pushSubscription.adminUser!.role = Role.ADMIN;
    inactiveTargetItem.pushSubscription.adminUser!.id = 'admin-1';
    inactiveTargetItem.pushSubscription.adminUser!.isActive = false;
    inactiveTargetItem.notification.category = NotificationCategory.SECURITY;
    inactiveTargetItem.notification.eventType =
      NOTIFICATION_EVENT_TYPES.SECURITY_ADMIN_DEACTIVATED;
    inactiveTargetItem.notification.entityType = 'ADMIN_USER';
    inactiveTargetItem.notification.entityId = 'admin-1';
    expect(await processor.processDelivery(inactiveTargetItem)).toBe(
      'CANCELLED',
    );

    const lockedTargetItem = createMockItem();
    lockedTargetItem.pushSubscription.adminUser!.role = Role.MANAGER;
    lockedTargetItem.pushSubscription.adminUser!.id = 'admin-1';
    lockedTargetItem.pushSubscription.adminUser!.lockedUntil = new Date(
      Date.now() + 60_000,
    );
    lockedTargetItem.notification.category = NotificationCategory.SECURITY;
    lockedTargetItem.notification.eventType =
      NOTIFICATION_EVENT_TYPES.SECURITY_ACCOUNT_LOCKED;
    lockedTargetItem.notification.entityType = 'ADMIN_USER';
    lockedTargetItem.notification.entityId = 'admin-1';
    expect(await processor.processDelivery(lockedTargetItem)).toBe('CANCELLED');
    expect(mockWebPushSender.sendNotification).not.toHaveBeenCalled();
  });

  it('processDelivery cancels delivery if push is disabled in preference (P0-3c)', async () => {
    const item = createMockItem();
    item.pushSubscription.adminUser!.notificationPreferences = [
      {
        id: 'pref-1',
        adminUserId: 'admin-1',
        category: NotificationCategory.APPOINTMENT,
        inAppEnabled: true,
        pushEnabled: false,
        createdAt: new Date(),
        updatedAt: new Date(),
      } as any,
    ];

    const outcome = await processor.processDelivery(item);
    expect(outcome).toBe('CANCELLED');
    expect(mockWebPushSender.sendNotification).not.toHaveBeenCalled();
  });

  it('processDelivery marks EXPIRED if delivery reaches expiresAt before send (P1-1)', async () => {
    const item = createMockItem({
      expiresAt: new Date(Date.now() - 10000),
    });

    const outcome = await processor.processDelivery(item);
    expect(outcome).toBe('EXPIRED');
    expect(mockWebPushSender.sendNotification).not.toHaveBeenCalled();
    expect(mockPrisma.pushDelivery.updateMany).toHaveBeenCalledWith({
      where: {
        id: 'del-1',
        status: PushDeliveryStatus.CLAIMED,
        claimToken: 'token-uuid-1',
      },
      data: expect.objectContaining({
        status: PushDeliveryStatus.EXPIRED,
        lastError: 'Delivery TTL expired before send attempt',
      }),
    });
  });

  it('processDelivery marks ACCEPTED and updates lastDeliveredAt on 2xx', async () => {
    const item = createMockItem();
    mockWebPushSender.sendNotification.mockResolvedValue({
      ok: true,
      statusCode: 201,
      retryAfterSeconds: null,
      errorMessage: null,
    });

    const outcome = await processor.processDelivery(item);
    expect(outcome).toBe('ACCEPTED');
    expect(mockPrisma.pushDelivery.updateMany).toHaveBeenCalledWith({
      where: {
        id: 'del-1',
        status: PushDeliveryStatus.CLAIMED,
        claimToken: 'token-uuid-1',
      },
      data: expect.objectContaining({
        status: PushDeliveryStatus.ACCEPTED,
        responseStatusCode: 201,
        attemptCount: { increment: 1 },
      }),
    });
    expect(mockPrisma.pushSubscription.updateMany).toHaveBeenCalledWith({
      where: { id: 'sub-1', status: SubscriptionStatus.ACTIVE },
      data: { lastDeliveredAt: expect.any(Date) },
    });
  });

  it('processDelivery handles 410 Gone: marks EXPIRED, expires subscription, and cancels sibling pending deliveries', async () => {
    const item = createMockItem();
    mockWebPushSender.sendNotification.mockResolvedValue({
      ok: false,
      statusCode: 410,
      retryAfterSeconds: null,
      errorMessage: 'subscription has ceased to be valid',
    });

    const outcome = await processor.processDelivery(item);
    expect(outcome).toBe('EXPIRED');
    expect(mockPrisma.$transaction).toHaveBeenCalled();
    expect(mockTx.pushDelivery.updateMany).toHaveBeenCalledWith({
      where: {
        id: 'del-1',
        status: PushDeliveryStatus.CLAIMED,
        claimToken: 'token-uuid-1',
      },
      data: expect.objectContaining({
        status: PushDeliveryStatus.EXPIRED,
        responseStatusCode: 410,
      }),
    });
    expect(mockTx.pushSubscription.updateMany).toHaveBeenCalledWith({
      where: { id: 'sub-1', status: SubscriptionStatus.ACTIVE },
      data: { status: SubscriptionStatus.EXPIRED, expiredAt: expect.any(Date) },
    });
    expect(mockTx.pushDelivery.updateMany).toHaveBeenCalledWith({
      where: {
        pushSubscriptionId: 'sub-1',
        status: { in: [PushDeliveryStatus.PENDING, PushDeliveryStatus.RETRY] },
      },
      data: expect.objectContaining({
        status: PushDeliveryStatus.CANCELLED,
      }),
    });
  });

  it('processDelivery handles 401 Unauthorized as terminal FAILED (no retry)', async () => {
    const item = createMockItem();
    mockWebPushSender.sendNotification.mockResolvedValue({
      ok: false,
      statusCode: 401,
      retryAfterSeconds: null,
      errorMessage: 'Bad VAPID signature',
    });

    const outcome = await processor.processDelivery(item);
    expect(outcome).toBe('FAILED');
    expect(mockPrisma.pushDelivery.updateMany).toHaveBeenCalledWith({
      where: {
        id: 'del-1',
        status: PushDeliveryStatus.CLAIMED,
        claimToken: 'token-uuid-1',
      },
      data: expect.objectContaining({
        status: PushDeliveryStatus.FAILED,
        responseStatusCode: 401,
      }),
    });
  });

  it('processDelivery handles 429 Too Many Requests: sets RETRY with backoff', async () => {
    const item = createMockItem({ attemptCount: 0, maxAttempts: 3 });
    mockWebPushSender.sendNotification.mockResolvedValue({
      ok: false,
      statusCode: 429,
      retryAfterSeconds: 20,
      errorMessage: 'Rate limit exceeded',
    });

    const outcome = await processor.processDelivery(item);
    expect(outcome).toBe('RETRY');
    expect(mockPrisma.pushDelivery.updateMany).toHaveBeenCalledWith({
      where: {
        id: 'del-1',
        status: PushDeliveryStatus.CLAIMED,
        claimToken: 'token-uuid-1',
      },
      data: expect.objectContaining({
        status: PushDeliveryStatus.RETRY,
        attemptCount: 1,
        responseStatusCode: 429,
        nextAttemptAt: expect.any(Date),
      }),
    });
  });

  it('processDelivery handles 429 Too Many Requests: marks EXPIRED if nextAttemptAt exceeds expiresAt', async () => {
    // Delivery expires in 5 seconds, but retry backoff is 20s
    const item = createMockItem({
      attemptCount: 0,
      maxAttempts: 3,
      expiresAt: new Date(Date.now() + 5000),
    });
    mockWebPushSender.sendNotification.mockResolvedValue({
      ok: false,
      statusCode: 429,
      retryAfterSeconds: 20,
      errorMessage: 'Rate limit exceeded',
    });

    const outcome = await processor.processDelivery(item);
    expect(outcome).toBe('EXPIRED');
    expect(mockPrisma.pushDelivery.updateMany).toHaveBeenCalledWith({
      where: {
        id: 'del-1',
        status: PushDeliveryStatus.CLAIMED,
        claimToken: 'token-uuid-1',
      },
      data: expect.objectContaining({
        status: PushDeliveryStatus.EXPIRED,
        responseStatusCode: 429,
      }),
    });
  });

  it('processDelivery handles 429: falls back to 24h default when expiresAt is null', async () => {
    // Created 24 hours ago, expiresAt null
    const item = createMockItem({
      attemptCount: 0,
      maxAttempts: 3,
      createdAt: new Date(Date.now() - 24 * 60 * 60 * 1000 - 1000),
      expiresAt: null,
    });
    mockWebPushSender.sendNotification.mockResolvedValue({
      ok: false,
      statusCode: 429,
      retryAfterSeconds: 10,
      errorMessage: 'Rate limit exceeded',
    });

    const outcome = await processor.processDelivery(item);
    expect(outcome).toBe('EXPIRED');
  });

  it('processDelivery marks FAILED when attemptCount exhausts maxAttempts on 503', async () => {
    const item = createMockItem({ attemptCount: 2, maxAttempts: 3 });
    mockWebPushSender.sendNotification.mockResolvedValue({
      ok: false,
      statusCode: 503,
      retryAfterSeconds: null,
      errorMessage: 'Service Unavailable',
    });

    const outcome = await processor.processDelivery(item);
    expect(outcome).toBe('FAILED');
    expect(mockPrisma.pushDelivery.updateMany).toHaveBeenCalledWith({
      where: {
        id: 'del-1',
        status: PushDeliveryStatus.CLAIMED,
        claimToken: 'token-uuid-1',
      },
      data: expect.objectContaining({
        status: PushDeliveryStatus.FAILED,
        attemptCount: 3,
        responseStatusCode: 503,
      }),
    });
  });

  it('processDelivery returns SKIPPED when fencing update updates 0 rows (lease reclaimed)', async () => {
    const item = createMockItem();
    mockPrisma.pushDelivery.updateMany.mockResolvedValue({ count: 0 });

    const outcome = await processor.processDelivery(item);
    expect(outcome).toBe('SKIPPED');
  });

  it('processBatch runs with bounded concurrency and aggregates results', async () => {
    const items = [
      createMockItem({ id: 'del-1' }),
      createMockItem({ id: 'del-2' }),
      createMockItem({ id: 'del-3' }),
    ];

    const result = await processor.processBatch(items);
    expect(result.claimed).toBe(3);
    expect(result.accepted).toBe(3);
    expect(result.retried).toBe(0);
    expect(result.failed).toBe(0);
    expect(result.expired).toBe(0);
  });

  it('should collapse burst notifications exceeding limit with summary count and tag', async () => {
    // Mock 5 recent deliveries in the window
    mockPrisma.pushDelivery.count.mockResolvedValue(5);

    const delivery = {
      id: 'del-burst',
      claimToken: 'valid-token',
      pushSubscriptionId: 'sub-1',
      createdAt: new Date(),
      expiresAt: new Date(Date.now() + 60000),
      notification: {
        id: 'notif-burst',
        category: NotificationCategory.APPOINTMENT,
        eventType: NOTIFICATION_EVENT_TYPES.APPOINTMENT_CREATED,
        title: 'New Appointment',
        body: 'Alice booked',
      },
      pushSubscription: {
        id: 'sub-1',
        endpoint: 'https://push.example.com/burst',
        p256dh: 'key',
        auth: 'auth',
        status: SubscriptionStatus.ACTIVE,
        adminUser: {
          id: 'admin-1',
          role: Role.ADMIN,
          isActive: true,
        },
      },
    } as unknown as PushDeliveryWithDetails;

    const result = await processor.processDelivery(delivery);
    expect(result).toBe('ACCEPTED');

    expect(mockWebPushSender.sendNotification).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        title: 'VIP Nails & Spa',
        body: 'Bạn có 6 thông báo mới',
        tag: 'burst:admin-1',
      }),
    );
  });

  it('should NOT collapse burst for SYSTEM or SECURITY notifications', async () => {
    mockPrisma.pushDelivery.count.mockResolvedValue(10);

    const sysDelivery = {
      id: 'del-sys',
      claimToken: 'valid-token',
      pushSubscriptionId: 'sub-1',
      createdAt: new Date(),
      expiresAt: new Date(Date.now() + 60000),
      notification: {
        id: 'notif-sys',
        category: NotificationCategory.SYSTEM,
        eventType: NOTIFICATION_EVENT_TYPES.SYSTEM_BACKUP_FAILED,
        title: 'Backup Failed',
        body: 'Disk full',
      },
      pushSubscription: {
        id: 'sub-1',
        endpoint: 'https://push.example.com/sys',
        p256dh: 'key',
        auth: 'auth',
        status: SubscriptionStatus.ACTIVE,
        adminUser: {
          id: 'admin-1',
          role: Role.SUPER_ADMIN,
          isActive: true,
        },
      },
    } as unknown as PushDeliveryWithDetails;

    await processor.processDelivery(sysDelivery);

    // wirePayload should NOT be overwritten with burst summary
    expect(mockWebPushSender.sendNotification).toHaveBeenCalledWith(
      expect.anything(),
      expect.not.objectContaining({
        body: expect.stringContaining('thông báo mới'),
        tag: 'burst:admin-1',
      }),
    );
  });

  it('marks terminal FAILED on 403 Forbidden and increments consecutiveVapidAuthErrors', async () => {
    mockWebPushSender.sendNotification.mockResolvedValue({
      ok: false,
      statusCode: 403,
      retryAfterSeconds: null,
      errorMessage: 'VAPID public key mismatch',
    });

    expect(await processor.processDelivery(createMockItem({ id: 'd1' }))).toBe(
      'FAILED',
    );
    expect(await processor.processDelivery(createMockItem({ id: 'd2' }))).toBe(
      'FAILED',
    );
    expect(await processor.processDelivery(createMockItem({ id: 'd3' }))).toBe(
      'FAILED',
    );
    expect(processor.getConsecutiveVapidAuthErrors()).toBe(3);
    expect(mockPrisma.pushSubscription.updateMany).not.toHaveBeenCalled();
  });

  it('H4: marks post-transmission timeout conservatively as FAILED [AMBIGUOUS_DELIVERY] without auto-retry', async () => {
    mockWebPushSender.sendNotification.mockResolvedValueOnce({
      ok: false,
      statusCode: null,
      retryAfterSeconds: null,
      errorMessage:
        '[AMBIGUOUS_DELIVERY] Post-write timeout after TLS connection',
      networkOutcome: 'AMBIGUOUS_DELIVERY',
      networkPhase: 'HTTP_TRANSMISSION_STARTED',
      knownNotSent: false,
      ambiguous: true,
    });

    const outcome = await processor.processDelivery(
      createMockItem({ attemptCount: 0, maxAttempts: 3 }),
    );
    expect(outcome).toBe('FAILED');
    expect(mockPrisma.pushDelivery.updateMany).toHaveBeenLastCalledWith({
      where: {
        id: 'del-1',
        status: PushDeliveryStatus.CLAIMED,
        claimToken: 'token-uuid-1',
      },
      data: expect.objectContaining({
        status: PushDeliveryStatus.FAILED,
        attemptCount: 1,
        responseStatusCode: null,
        lastError: expect.stringMatching(/^\[AMBIGUOUS_DELIVERY\]/),
        claimToken: null,
      }),
    });
  });

  it('H4: retries proven KNOWN_NOT_SENT network failure (DNS/TCP/TLS pre-HTTP) up to maxAttempts', async () => {
    mockWebPushSender.sendNotification
      .mockResolvedValueOnce({
        ok: false,
        statusCode: null,
        retryAfterSeconds: null,
        errorMessage: 'getaddrinfo ENOTFOUND fcm.googleapis.com',
        networkOutcome: 'KNOWN_NOT_SENT_RETRYABLE',
        networkPhase: 'DNS_FAILED',
        knownNotSent: true,
        ambiguous: false,
      })
      .mockResolvedValueOnce({
        ok: false,
        statusCode: null,
        retryAfterSeconds: null,
        errorMessage: 'connect ECONNREFUSED',
        networkOutcome: 'KNOWN_NOT_SENT_RETRYABLE',
        networkPhase: 'TCP_CONNECT_FAILED',
        knownNotSent: true,
        ambiguous: false,
      });

    expect(
      await processor.processDelivery(
        createMockItem({ attemptCount: 0, maxAttempts: 2 }),
      ),
    ).toBe('RETRY');
    expect(
      await processor.processDelivery(
        createMockItem({ attemptCount: 1, maxAttempts: 2 }),
      ),
    ).toBe('FAILED');
  });

  it('H4: quarantines HTTP 500, 502, 504 as FAILED [AMBIGUOUS_DELIVERY] while keeping 503 retryable per H1', async () => {
    for (const code of [500, 502, 504]) {
      mockWebPushSender.sendNotification.mockResolvedValueOnce({
        ok: false,
        statusCode: code,
        retryAfterSeconds: null,
        errorMessage: `[AMBIGUOUS_DELIVERY] Provider returned HTTP ${code}`,
        networkOutcome: 'AMBIGUOUS_DELIVERY',
        knownNotSent: false,
        ambiguous: true,
      });

      const res = await processor.processDelivery(
        createMockItem({ attemptCount: 0, maxAttempts: 3 }),
      );
      expect(res).toBe('FAILED');
      expect(mockPrisma.pushDelivery.updateMany).toHaveBeenLastCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            status: PushDeliveryStatus.FAILED,
            responseStatusCode: code,
            lastError: expect.stringMatching(/^\[AMBIGUOUS_DELIVERY\]/),
          }),
        }),
      );
    }

    mockWebPushSender.sendNotification.mockResolvedValueOnce({
      ok: false,
      statusCode: 503,
      retryAfterSeconds: 10,
      errorMessage: 'Service Unavailable',
      networkOutcome: 'PROVIDER_RETRYABLE',
      knownNotSent: false,
      ambiguous: false,
    });
    expect(
      await processor.processDelivery(
        createMockItem({ attemptCount: 0, maxAttempts: 3 }),
      ),
    ).toBe('RETRY');
  });

  it('H4: marks HTTP 302 redirect and TLS certificate errors as terminal FAILED without retrying', async () => {
    mockWebPushSender.sendNotification
      .mockResolvedValueOnce({
        ok: false,
        statusCode: 302,
        retryAfterSeconds: null,
        errorMessage: 'Push provider returned redirect HTTP 302',
        networkOutcome: 'REDIRECT_REJECTED',
        knownNotSent: true,
        ambiguous: false,
      })
      .mockResolvedValueOnce({
        ok: false,
        statusCode: null,
        retryAfterSeconds: null,
        errorMessage: 'DEPTH_ZERO_SELF_SIGNED_CERT',
        networkOutcome: 'KNOWN_NOT_SENT_TLS_CERT',
        networkPhase: 'TLS_CERT_ERROR',
        knownNotSent: true,
        ambiguous: false,
      });

    expect(
      await processor.processDelivery(
        createMockItem({ attemptCount: 0, maxAttempts: 3 }),
      ),
    ).toBe('FAILED');
    expect(
      await processor.processDelivery(
        createMockItem({ attemptCount: 0, maxAttempts: 3 }),
      ),
    ).toBe('FAILED');
  });

  it('H4: aborts cleanly BEFORE sendNotification if pre-send lastAttemptAt fence fails, and logs late ACK on post-send lease loss', async () => {
    // Pre-send fence fails (0 rows) -> abort before opening socket
    mockPrisma.$queryRaw.mockResolvedValueOnce([]);
    const preFenceLost = await processor.processDelivery(createMockItem());
    expect(preFenceLost).toBe('SKIPPED');
    expect(mockWebPushSender.sendNotification).not.toHaveBeenCalled();

    // Pre-send fence succeeds, provider returns 201, but lease was quarantined/lost in DB -> SKIPPED + late_ack event
    mockPrisma.$queryRaw.mockResolvedValueOnce([{ id: 'del-1' }]);
    mockWebPushSender.sendNotification.mockResolvedValueOnce({
      ok: true,
      statusCode: 201,
      retryAfterSeconds: null,
      errorMessage: null,
    });
    mockPrisma.pushDelivery.updateMany.mockResolvedValueOnce({ count: 0 });
    const lateAck = await processor.processDelivery(createMockItem());
    expect(lateAck).toBe('SKIPPED');
    expect(mockPrisma.pushSubscription.updateMany).not.toHaveBeenCalled();
    expect(
      opsEvents
        .getRecentEvents()
        .events.some(
          (e) => e.event === 'push.delivery.late_ack_after_lease_loss',
        ),
    ).toBe(true);
  });

  it('H6: quarantines unexpected 200 OK response instead of marking ACCEPTED', async () => {
    mockPrisma.$queryRaw.mockResolvedValueOnce([{ id: 'del-1' }]);
    mockWebPushSender.sendNotification.mockResolvedValueOnce({
      ok: true,
      statusCode: 200,
      retryAfterSeconds: null,
      errorMessage: null,
    });

    const outcome = await processor.processDelivery(createMockItem());
    expect(outcome).toBe('FAILED');
    expect(mockPrisma.pushDelivery.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: PushDeliveryStatus.FAILED,
          responseStatusCode: 200,
          lastError: expect.stringContaining('[AMBIGUOUS_DELIVERY]'),
        }),
      }),
    );
    expect(mockPrisma.pushSubscription.updateMany).not.toHaveBeenCalled();
  });
});
