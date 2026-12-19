import {
  BadRequestException,
  NotFoundException,
  ForbiddenException,
} from '@nestjs/common';
import {
  Role,
  NotificationCategory,
  OutboxStatus,
  PushDeliveryStatus,
} from '@prisma/client';
import { AdminNotificationsService } from './admin-notifications.service';

describe('AdminNotificationsService', () => {
  let service: AdminNotificationsService;
  let mockPrisma: any;
  let mockTx: any;

  beforeEach(() => {
    mockTx = {
      notificationPreference: {
        upsert: jest.fn().mockResolvedValue({}),
      },
    };

    mockPrisma = {
      $transaction: jest.fn((cb) => cb(mockTx)),
      notificationRecipient: {
        findMany: jest.fn(),
        count: jest.fn(),
        findUnique: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn(),
      },
      notificationPreference: {
        findMany: jest.fn().mockResolvedValue([]),
        upsert: jest.fn(),
      },
      notificationOutbox: {
        findFirst: jest.fn().mockResolvedValue(null),
        findUnique: jest.fn().mockResolvedValue(null),
        update: jest.fn().mockResolvedValue({ id: 'out-1', status: 'PENDING' }),
        count: jest.fn().mockResolvedValue(0),
        groupBy: jest.fn().mockResolvedValue([]),
      },
      pushDelivery: {
        findFirst: jest.fn().mockResolvedValue(null),
        groupBy: jest.fn().mockResolvedValue([]),
      },
    };

    service = new AdminNotificationsService(mockPrisma);
  });

  describe('encodeCursor & decodeCursor', () => {
    it('encodes and decodes valid keyset cursor accurately', () => {
      const date = new Date('2026-11-24T12:00:00.000Z');
      const id = 'recipient-uuid-1';

      const cursor = service.encodeCursor(date, id);
      expect(typeof cursor).toBe('string');

      const decoded = service.decodeCursor(cursor);
      expect(decoded.cursorDate.toISOString()).toBe('2026-11-24T12:00:00.000Z');
      expect(decoded.cursorId).toBe(id);
    });

    it('throws BadRequestException for invalid cursor string, missing fields, or invalid timestamp', () => {
      expect(() => service.decodeCursor('invalid-base64-random')).toThrow(
        BadRequestException,
      );

      const invalidJson = Buffer.from(
        JSON.stringify({ createdAt: 'invalid-date', id: '123' }),
      ).toString('base64url');
      expect(() => service.decodeCursor(invalidJson)).toThrow(
        BadRequestException,
      );

      const missingId = Buffer.from(
        JSON.stringify({ createdAt: '2026-11-24T12:00:00.000Z' }),
      ).toString('base64url');
      expect(() => service.decodeCursor(missingId)).toThrow(
        BadRequestException,
      );
    });
  });

  describe('listNotifications', () => {
    const adminId = 'admin-1';

    it('returns empty list when no notifications found', async () => {
      mockPrisma.notificationRecipient.findMany.mockResolvedValue([]);

      const result = await service.listNotifications(adminId, Role.ADMIN, {
        limit: 20,
      });
      expect(result.items).toEqual([]);
      expect(result.nextCursor).toBeNull();
      expect(result.hasMore).toBe(false);
    });

    it('returns paginated items and generates nextCursor when hasMore is true', async () => {
      const now = new Date('2026-11-24T12:00:00Z');
      const mockRows = Array.from({ length: 3 }, (_, i) => ({
        id: `rec-${i}`,
        notificationId: `notif-${i}`,
        adminUserId: adminId,
        isRead: false,
        readAt: null,
        createdAt: new Date(now.getTime() - i * 1000),
        notification: {
          id: `notif-${i}`,
          eventType: 'APPOINTMENT_CREATED',
          category: NotificationCategory.APPOINTMENT,
          title: `Title ${i}`,
          body: `Body ${i}`,
          entityType: 'APPOINTMENT',
          entityId: `appt-${i}`,
          metadata: { i },
          createdAt: new Date(now.getTime() - i * 1000),
        },
      }));

      // When limit is 2, query takes limit + 1 = 3 rows
      mockPrisma.notificationRecipient.findMany.mockResolvedValue(mockRows);

      const result = await service.listNotifications(adminId, Role.ADMIN, {
        limit: 2,
      });

      expect(result.items).toHaveLength(2);
      expect(result.hasMore).toBe(true);
      expect(result.nextCursor).toBeDefined();

      const decoded = service.decodeCursor(result.nextCursor!);
      expect(decoded.cursorId).toBe('rec-1');
    });

    it('applies filters: unreadOnly, category, and cursor keyset condition', async () => {
      mockPrisma.notificationRecipient.findMany.mockResolvedValue([]);
      const cursor = service.encodeCursor(
        new Date('2026-11-24T10:00:00Z'),
        'rec-anchor',
      );

      await service.listNotifications(adminId, Role.ADMIN, {
        limit: 10,
        category: NotificationCategory.SECURITY,
        unreadOnly: true,
        cursor,
      });

      expect(mockPrisma.notificationRecipient.findMany).toHaveBeenCalledWith({
        where: expect.objectContaining({
          adminUserId: adminId,
          isRead: false,
          notification: {
            AND: [
              service.buildVisibleNotificationFilter(adminId, Role.ADMIN),
              { category: NotificationCategory.SECURITY },
            ],
          },
          OR: [
            { createdAt: { lt: expect.any(Date) } },
            { createdAt: expect.any(Date), id: { lt: 'rec-anchor' } },
          ],
        }),
        take: 11,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        include: { notification: true },
      });
    });

    it('scopes unfiltered and SECURITY category queries safely and throws ForbiddenException for disallowed SYSTEM category filter', async () => {
      mockPrisma.notificationRecipient.findMany.mockResolvedValue([]);

      await service.listNotifications(adminId, Role.MANAGER, { limit: 10 });
      expect(mockPrisma.notificationRecipient.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            adminUserId: adminId,
            notification: service.buildVisibleNotificationFilter(
              adminId,
              Role.MANAGER,
            ),
          }),
        }),
      );

      await service.listNotifications(adminId, Role.MANAGER, {
        limit: 10,
        category: NotificationCategory.SECURITY,
      });
      expect(
        mockPrisma.notificationRecipient.findMany,
      ).toHaveBeenLastCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            adminUserId: adminId,
            notification: {
              AND: [
                service.buildVisibleNotificationFilter(adminId, Role.MANAGER),
                { category: NotificationCategory.SECURITY },
              ],
            },
          }),
        }),
      );

      await expect(
        service.listNotifications(adminId, Role.ADMIN, {
          limit: 10,
          category: NotificationCategory.SYSTEM,
        }),
      ).rejects.toThrow(ForbiddenException);

      await expect(
        service.listNotifications(adminId, Role.MANAGER, {
          limit: 10,
          category: NotificationCategory.SYSTEM,
        }),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('getUnreadCount', () => {
    it('returns unread count scoped to current role and direct security target visibility filter', async () => {
      mockPrisma.notificationRecipient.count.mockResolvedValue(5);

      const result = await service.getUnreadCount('admin-1', Role.MANAGER);
      expect(result).toEqual({ unreadCount: 5 });
      expect(mockPrisma.notificationRecipient.count).toHaveBeenCalledWith({
        where: {
          adminUserId: 'admin-1',
          isRead: false,
          notification: service.buildVisibleNotificationFilter(
            'admin-1',
            Role.MANAGER,
          ),
        },
      });
    });
  });

  describe('markRead', () => {
    const adminId = 'admin-1';
    const notifId = 'notif-1';

    it('throws NotFoundException if notification recipient does not exist', async () => {
      mockPrisma.notificationRecipient.findUnique.mockResolvedValue(null);

      await expect(
        service.markRead(adminId, Role.ADMIN, notifId),
      ).rejects.toThrow(NotFoundException);
    });

    it('throws NotFoundException without leaking existence if notification is unrelated SECURITY for MANAGER or ADMIN', async () => {
      mockPrisma.notificationRecipient.findUnique.mockResolvedValue({
        id: 'rec-sec-1',
        notificationId: notifId,
        adminUserId: adminId,
        isRead: false,
        readAt: null,
        notification: {
          category: NotificationCategory.SECURITY,
          eventType: 'SECURITY_ADMIN_ROLE_CHANGED',
          entityType: 'ADMIN_USER',
          entityId: 'other-admin-id',
        },
      });

      await expect(
        service.markRead(adminId, Role.MANAGER, notifId),
      ).rejects.toThrow(NotFoundException);
      await expect(
        service.markRead(adminId, Role.ADMIN, notifId),
      ).rejects.toThrow(NotFoundException);
      expect(mockPrisma.notificationRecipient.update).not.toHaveBeenCalled();
    });

    it('allows MANAGER to mark their directly targeted SECURITY notification read', async () => {
      const readAtDate = new Date();
      mockPrisma.notificationRecipient.findUnique.mockResolvedValue({
        id: 'rec-sec-direct',
        notificationId: notifId,
        adminUserId: adminId,
        isRead: false,
        readAt: null,
        notification: {
          category: NotificationCategory.SECURITY,
          eventType: 'SECURITY_ADMIN_ROLE_CHANGED',
          entityType: 'ADMIN_USER',
          entityId: adminId,
        },
      });
      mockPrisma.notificationRecipient.update.mockResolvedValue({
        id: 'rec-sec-direct',
        notificationId: notifId,
        isRead: true,
        readAt: readAtDate,
      });

      const result = await service.markRead(adminId, Role.MANAGER, notifId);
      expect(result.isRead).toBe(true);
      expect(mockPrisma.notificationRecipient.update).toHaveBeenCalledTimes(1);
    });

    it('updates isRead to true and records readAt when currently unread', async () => {
      mockPrisma.notificationRecipient.findUnique.mockResolvedValue({
        id: 'rec-1',
        notificationId: notifId,
        adminUserId: adminId,
        isRead: false,
        readAt: null,
        notification: {
          category: NotificationCategory.APPOINTMENT,
          eventType: 'APPOINTMENT_CREATED',
          entityType: 'APPOINTMENT',
          entityId: 'appt-1',
        },
      });

      const readAtDate = new Date();
      mockPrisma.notificationRecipient.update.mockResolvedValue({
        id: 'rec-1',
        notificationId: notifId,
        isRead: true,
        readAt: readAtDate,
      });

      const result = await service.markRead(adminId, Role.ADMIN, notifId);
      expect(result.isRead).toBe(true);
      expect(result.readAt).toBe(readAtDate);
      expect(mockPrisma.notificationRecipient.update).toHaveBeenCalledWith({
        where: { id: 'rec-1' },
        data: { isRead: true, readAt: expect.any(Date) },
      });
    });

    it('is idempotent: preserves existing readAt timestamp without calling update', async () => {
      const originalReadAt = new Date('2026-11-20T10:00:00Z');
      mockPrisma.notificationRecipient.findUnique.mockResolvedValue({
        id: 'rec-1',
        notificationId: notifId,
        adminUserId: adminId,
        isRead: true,
        readAt: originalReadAt,
        notification: {
          category: NotificationCategory.SECURITY,
          eventType: 'SECURITY_ACCOUNT_LOCKED',
          entityType: 'ADMIN_USER',
          entityId: 'other-admin-id',
        },
      });

      const result = await service.markRead(adminId, Role.ADMIN, notifId);
      expect(result.isRead).toBe(true);
      expect(result.readAt).toBe(originalReadAt);
      expect(mockPrisma.notificationRecipient.update).not.toHaveBeenCalled();
    });
  });

  describe('markAllRead', () => {
    const adminId = 'admin-1';

    it('marks unread notifications as read restricted to current visibility filter', async () => {
      mockPrisma.notificationRecipient.updateMany.mockResolvedValue({
        count: 7,
      });

      const result = await service.markAllRead(adminId, Role.MANAGER);
      expect(result.updatedCount).toBe(7);
      expect(mockPrisma.notificationRecipient.updateMany).toHaveBeenCalledWith({
        where: {
          adminUserId: adminId,
          isRead: false,
          notification: service.buildVisibleNotificationFilter(
            adminId,
            Role.MANAGER,
          ),
        },
        data: { isRead: true, readAt: expect.any(Date) },
      });
    });

    it('marks all unread as read scoped to permitted category AND visibility filter, rejecting SYSTEM for non-SUPER_ADMIN', async () => {
      mockPrisma.notificationRecipient.updateMany.mockResolvedValue({
        count: 3,
      });

      const result = await service.markAllRead(adminId, Role.ADMIN, {
        category: NotificationCategory.APPOINTMENT,
      });
      expect(result.updatedCount).toBe(3);
      expect(mockPrisma.notificationRecipient.updateMany).toHaveBeenCalledWith({
        where: {
          adminUserId: adminId,
          isRead: false,
          notification: {
            AND: [
              service.buildVisibleNotificationFilter(adminId, Role.ADMIN),
              { category: NotificationCategory.APPOINTMENT },
            ],
          },
        },
        data: { isRead: true, readAt: expect.any(Date) },
      });

      await service.markAllRead(adminId, Role.MANAGER, {
        category: NotificationCategory.SECURITY,
      });
      expect(
        mockPrisma.notificationRecipient.updateMany,
      ).toHaveBeenLastCalledWith({
        where: {
          adminUserId: adminId,
          isRead: false,
          notification: {
            AND: [
              service.buildVisibleNotificationFilter(adminId, Role.MANAGER),
              { category: NotificationCategory.SECURITY },
            ],
          },
        },
        data: { isRead: true, readAt: expect.any(Date) },
      });

      await expect(
        service.markAllRead(adminId, Role.MANAGER, {
          category: NotificationCategory.SYSTEM,
        }),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('Role-Aware Preferences', () => {
    const adminId = 'admin-1';

    it('MANAGER receives only APPOINTMENT with default opt-out true/true', async () => {
      mockPrisma.notificationPreference.findMany.mockResolvedValue([]);

      const result = await service.getPreferences(adminId, Role.MANAGER);
      expect(result.preferences).toEqual([
        {
          category: NotificationCategory.APPOINTMENT,
          inAppEnabled: true,
          pushEnabled: true,
          quietHoursStart: null,
          quietHoursEnd: null,
        },
      ]);
    });

    it('ADMIN receives APPOINTMENT and SECURITY, merging saved DB values', async () => {
      mockPrisma.notificationPreference.findMany.mockResolvedValue([
        {
          category: NotificationCategory.SECURITY,
          inAppEnabled: true,
          pushEnabled: false,
        },
      ]);

      const result = await service.getPreferences(adminId, Role.ADMIN);
      expect(result.preferences).toEqual([
        {
          category: NotificationCategory.APPOINTMENT,
          inAppEnabled: true,
          pushEnabled: true, // Default
          quietHoursStart: null,
          quietHoursEnd: null,
        },
        {
          category: NotificationCategory.SECURITY,
          inAppEnabled: true,
          pushEnabled: false, // From DB
          quietHoursStart: null,
          quietHoursEnd: null,
        },
      ]);
    });

    it('SUPER_ADMIN receives APPOINTMENT, SECURITY, and SYSTEM', async () => {
      mockPrisma.notificationPreference.findMany.mockResolvedValue([]);

      const result = await service.getPreferences(adminId, Role.SUPER_ADMIN);
      expect(result.preferences).toHaveLength(3);
      expect(result.preferences.map((p) => p.category)).toEqual([
        NotificationCategory.APPOINTMENT,
        NotificationCategory.SECURITY,
        NotificationCategory.SYSTEM,
      ]);
    });

    it('updatePreferences throws BadRequestException on duplicate categories in request', async () => {
      await expect(
        service.updatePreferences(adminId, Role.ADMIN, {
          preferences: [
            {
              category: NotificationCategory.APPOINTMENT,
              inAppEnabled: true,
              pushEnabled: true,
            },
            {
              category: NotificationCategory.APPOINTMENT,
              inAppEnabled: false,
              pushEnabled: false,
            },
          ],
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('updatePreferences throws ForbiddenException (403) when role attempts unpermitted category', async () => {
      await expect(
        service.updatePreferences(adminId, Role.MANAGER, {
          preferences: [
            {
              category: NotificationCategory.SYSTEM,
              inAppEnabled: true,
              pushEnabled: true,
            },
          ],
        }),
      ).rejects.toThrow(ForbiddenException);

      await expect(
        service.updatePreferences(adminId, Role.ADMIN, {
          preferences: [
            {
              category: NotificationCategory.SYSTEM,
              inAppEnabled: true,
              pushEnabled: true,
            },
          ],
        }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('updatePreferences atomically upserts valid preferences and returns refreshed list', async () => {
      mockPrisma.notificationPreference.findMany.mockResolvedValue([
        {
          category: NotificationCategory.APPOINTMENT,
          inAppEnabled: false,
          pushEnabled: false,
        },
      ]);

      const result = await service.updatePreferences(adminId, Role.MANAGER, {
        preferences: [
          {
            category: NotificationCategory.APPOINTMENT,
            inAppEnabled: false,
            pushEnabled: false,
          },
        ],
      });

      expect(mockPrisma.$transaction).toHaveBeenCalled();
      expect(mockTx.notificationPreference.upsert).toHaveBeenCalledWith({
        where: {
          adminUserId_category: {
            adminUserId: adminId,
            category: NotificationCategory.APPOINTMENT,
          },
        },
        create: {
          adminUserId: adminId,
          category: NotificationCategory.APPOINTMENT,
          inAppEnabled: false,
          pushEnabled: false,
          quietHoursStart: null,
          quietHoursEnd: null,
        },
        update: {
          inAppEnabled: false,
          pushEnabled: false,
          quietHoursStart: null,
          quietHoursEnd: null,
        },
      });
      expect(result.preferences[0].inAppEnabled).toBe(false);
    });
  });

  describe('Health & Replay Monitoring (P1-4)', () => {
    it('getPublicNotificationHealth returns status ok when queues are healthy and VAPID configured', async () => {
      mockPrisma.notificationOutbox.findFirst.mockResolvedValue(null);
      mockPrisma.pushDelivery.findFirst.mockResolvedValue(null);
      mockPrisma.notificationOutbox.count.mockResolvedValue(0);

      const health = await service.getPublicNotificationHealth();
      expect(health.status).toBe('ok');
      expect(health.timestamp).toBeDefined();
    });

    it('getPublicNotificationHealth throws 503 if persistent VAPID auth failure in DB with no newer recovery', async () => {
      mockPrisma.notificationOutbox.findFirst.mockResolvedValue(null);
      // Call 1: oldestPendingDelivery -> null
      // Call 2: recentVapidAuthFailure -> error record
      // Call 3: newerAccepted -> null
      mockPrisma.pushDelivery.findFirst
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({
          id: 'del-auth-err',
          status: PushDeliveryStatus.FAILED,
          responseStatusCode: 401,
          lastError: 'Bad VAPID signature',
          updatedAt: new Date(Date.now() - 30 * 60 * 1000),
        })
        .mockResolvedValueOnce(null);

      await expect(service.getPublicNotificationHealth()).rejects.toThrow(
        /Recent permanent VAPID auth failure detected/,
      );
    });

    it('getPublicNotificationHealth returns 200 ok if a newer ACCEPTED delivery recovered after a 401/403 failure', async () => {
      mockPrisma.notificationOutbox.findFirst.mockResolvedValue(null);
      const failureTime = new Date(Date.now() - 30 * 60 * 1000);
      const recoveryTime = new Date(Date.now() - 10 * 60 * 1000);

      // Call 1: oldestPendingDelivery -> null
      // Call 2: recentVapidAuthFailure -> error record
      // Call 3: newerAccepted -> recovery record
      mockPrisma.pushDelivery.findFirst
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({
          id: 'del-auth-err',
          status: PushDeliveryStatus.FAILED,
          responseStatusCode: 401,
          lastError: 'Bad VAPID signature',
          updatedAt: failureTime,
        })
        .mockResolvedValueOnce({
          id: 'del-recovered',
          status: PushDeliveryStatus.ACCEPTED,
          acceptedAt: recoveryTime,
        });

      const health = await service.getPublicNotificationHealth();
      expect(health.status).toBe('ok');
    });

    it('getPublicNotificationHealth throws 503 if SMTP is not configured', async () => {
      mockPrisma.notificationOutbox.findFirst.mockResolvedValue(null);
      mockPrisma.pushDelivery.findFirst.mockResolvedValue(null);
      mockPrisma.notificationOutbox.count.mockResolvedValue(0);

      // Create service instance with mock escalationService returning false for SMTP
      const unconfiguredEscalation = {
        isSmtpConfigured: jest.fn().mockReturnValue(false),
      };
      const unconfiguredService = new AdminNotificationsService(
        mockPrisma,
        undefined,
        undefined,
        unconfiguredEscalation as any,
      );

      await expect(
        unconfiguredService.getPublicNotificationHealth(),
      ).rejects.toThrow(/Emergency alert SMTP transport is not configured/);
    });

    it('getPublicNotificationHealth throws 503 if oldest pending outbox is > 5 minutes', async () => {
      const tenMinutesAgo = new Date(Date.now() - 10 * 60 * 1000);
      mockPrisma.notificationOutbox.findFirst.mockResolvedValue({
        createdAt: tenMinutesAgo,
      });

      await expect(service.getPublicNotificationHealth()).rejects.toThrow();
    });

    it('getPublicNotificationHealth caches successful result for 20s without re-querying Prisma', async () => {
      mockPrisma.notificationOutbox.findFirst.mockResolvedValue(null);
      mockPrisma.pushDelivery.findFirst.mockResolvedValue(null);
      mockPrisma.notificationOutbox.count.mockResolvedValue(0);

      const health1 = await service.getPublicNotificationHealth();
      expect(health1.status).toBe('ok');
      expect(mockPrisma.notificationOutbox.findFirst).toHaveBeenCalledTimes(1);

      // Second call immediately within TTL cache
      const health2 = await service.getPublicNotificationHealth();
      expect(health2.status).toBe('ok');
      expect(health2.timestamp).toBe(health1.timestamp);
      // Prisma findFirst was NOT called a second time
      expect(mockPrisma.notificationOutbox.findFirst).toHaveBeenCalledTimes(1);

      // Third call with forceFresh = true bypasses cache
      const health3 = await service.getPublicNotificationHealth(true);
      expect(health3.status).toBe('ok');
      expect(mockPrisma.notificationOutbox.findFirst).toHaveBeenCalledTimes(2);
    });

    it('getPublicNotificationHealth caches 503 failure for 20s and rethrows without re-querying Prisma', async () => {
      const tenMinutesAgo = new Date(Date.now() - 10 * 60 * 1000);
      mockPrisma.notificationOutbox.findFirst.mockResolvedValue({
        createdAt: tenMinutesAgo,
      });

      await expect(service.getPublicNotificationHealth()).rejects.toThrow();
      expect(mockPrisma.notificationOutbox.findFirst).toHaveBeenCalledTimes(1);

      // Second call within 20s rethrows the cached error without querying DB
      await expect(service.getPublicNotificationHealth()).rejects.toThrow();
      expect(mockPrisma.notificationOutbox.findFirst).toHaveBeenCalledTimes(1);

      // After resetHealthCache, it queries again
      service.resetHealthCache();
      await expect(service.getPublicNotificationHealth()).rejects.toThrow();
      expect(mockPrisma.notificationOutbox.findFirst).toHaveBeenCalledTimes(2);
    });

    it('replayFailedOutbox resets FAILED record to PENDING', async () => {
      mockPrisma.notificationOutbox.findUnique.mockResolvedValue({
        id: 'outbox-1',
        status: OutboxStatus.FAILED,
      });
      mockPrisma.notificationOutbox.update.mockResolvedValue({
        id: 'outbox-1',
        status: OutboxStatus.PENDING,
        retryCount: 0,
      });

      const res = await service.replayFailedOutbox('outbox-1');
      expect(res.status).toBe(OutboxStatus.PENDING);
      expect(mockPrisma.notificationOutbox.update).toHaveBeenCalledWith({
        where: { id: 'outbox-1' },
        data: expect.objectContaining({
          status: OutboxStatus.PENDING,
          retryCount: 0,
        }),
      });
    });

    it('replayFailedOutbox throws BadRequestException if record is not FAILED', async () => {
      mockPrisma.notificationOutbox.findUnique.mockResolvedValue({
        id: 'outbox-2',
        status: OutboxStatus.PROCESSED,
      });

      await expect(service.replayFailedOutbox('outbox-2')).rejects.toThrow(
        BadRequestException,
      );
    });

    it('getSystemHealth exposes queue counts, oldest pending age, VAPID auth error count, and distinguishable worker statuses', async () => {
      const fiveMinAgo = new Date(Date.now() - 300_000);
      mockPrisma.notificationOutbox.groupBy.mockResolvedValue([
        { status: OutboxStatus.PENDING, _count: { id: 2 } },
        { status: OutboxStatus.FAILED, _count: { id: 1 } },
      ]);
      mockPrisma.pushDelivery.groupBy.mockResolvedValue([
        { status: PushDeliveryStatus.RETRY, _count: { id: 3 } },
        { status: PushDeliveryStatus.ACCEPTED, _count: { id: 10 } },
      ]);
      mockPrisma.notificationOutbox.findFirst.mockResolvedValue({
        createdAt: fiveMinAgo,
      });
      mockPrisma.pushDelivery.findFirst.mockResolvedValue({
        createdAt: fiveMinAgo,
      });
      mockPrisma.notificationOutbox.count.mockResolvedValue(1);

      const healthService = new AdminNotificationsService(
        mockPrisma,
        { isConfigured: () => true, getPublicKey: () => 'pk' } as any,
        { getConsecutiveVapidAuthErrors: () => 2 } as any,
        undefined,
        {
          getWorkerStatus: () => ({
            enabled: true,
            isRunning: false,
            lastError: null,
          }),
        } as any,
        {
          getWorkerStatus: () => ({
            enabled: true,
            isRunning: true,
            lastError: 'Transient error',
          }),
        } as any,
        {
          getWorkerStatus: () => ({
            enabled: false,
            isRunning: false,
            scheduleTime: '04:30',
          }),
        } as any,
      );

      const sysHealth = (await healthService.getSystemHealth()) as any;
      expect(sysHealth.status).toBe('ok');
      expect(sysHealth.queues.outbox).toEqual({ PENDING: 2, FAILED: 1 });
      expect(sysHealth.queues.deliveries).toEqual({ RETRY: 3, ACCEPTED: 10 });
      expect(
        sysHealth.latencies.oldestPendingOutboxAgeSeconds,
      ).toBeGreaterThanOrEqual(299);
      expect(
        sysHealth.latencies.oldestPendingDeliveryAgeSeconds,
      ).toBeGreaterThanOrEqual(299);
      expect(sysHealth.vapid.consecutiveAuthErrors).toBe(2);
      expect(sysHealth.alerts.failedOutboxLastHour).toBe(1);
      expect(sysHealth.workers.outbox.enabled).toBe(true);
      expect(sysHealth.workers.push.lastError).toBe('Transient error');
      expect(sysHealth.workers.retention.enabled).toBe(false);
    });
  });

  describe('getNotificationDetail', () => {
    it('returns full appointment breakdown for an APPOINTMENT notification', async () => {
      const apptUuid = '11111111-1111-4111-8111-111111111111';
      mockPrisma.appointment = {
        findUnique: jest.fn().mockResolvedValue({
          id: apptUuid,
          customerName: 'Alice Nguyen',
          customerPhone: '5550101234',
          notes: 'Prefer gel manicure',
          partySize: 1,
          startAt: new Date('2026-12-01T16:00:00.000Z'),
          endAt: new Date('2026-12-01T16:45:00.000Z'),
          status: 'PENDING',
          source: 'ONLINE',
          checkedInAt: null,
          customer: { email: 'alice@example.com' },
          guests: [
            {
              guestIndex: 1,
              totalDuration: 45,
              totalPrice: '55.00',
              services: [
                {
                  serviceNameSnapshot: 'Gel Manicure',
                  priceSnapshot: '55.00',
                  durationSnapshot: 45,
                },
              ],
            },
          ],
        }),
      };

      mockPrisma.notificationRecipient.findUnique.mockResolvedValue({
        id: 'rec-1',
        notificationId: 'notif-appt-1',
        isRead: false,
        readAt: null,
        createdAt: new Date('2026-11-29T12:00:00.000Z'),
        notification: {
          id: 'notif-appt-1',
          eventType: 'APPOINTMENT_CREATED',
          category: NotificationCategory.APPOINTMENT,
          title: 'New Appointment Booked',
          body: 'New appointment received.',
          entityType: 'APPOINTMENT',
          entityId: apptUuid,
          metadata: { appointmentId: apptUuid },
          outbox: { payload: {} },
        },
      });

      const detail = await service.getNotificationDetail(
        'admin-1',
        Role.MANAGER,
        'notif-appt-1',
      );

      expect(detail.appointment?.customerName).toBe('Alice Nguyen');
      expect(detail.appointment?.totalPrice).toBe('55.00');
      expect(detail.appointment?.guests).toHaveLength(1);
      expect(detail.appointment?.guests[0].services[0].serviceName).toBe(
        'Gel Manicure',
      );
    });

    it('enriches appointment notification detail with categoryName, variantName, serviceDuration, and bufferMinutes', async () => {
      const apptUuid = '22222222-2222-4222-8222-222222222222';
      mockPrisma.appointment = {
        findUnique: jest.fn().mockResolvedValue({
          id: apptUuid,
          customerName: 'Phong Tran',
          customerPhone: '5550101234',
          notes: null,
          partySize: 1,
          startAt: new Date('2026-12-01T16:00:00.000Z'),
          endAt: new Date('2026-12-01T17:00:00.000Z'),
          status: 'PENDING',
          source: 'ONLINE',
          checkedInAt: null,
          customer: { email: null },
          guests: [
            {
              guestIndex: 1,
              totalDuration: 60,
              totalPrice: '85.00',
              services: [
                {
                  serviceNameSnapshot: 'Organic Pedicure',
                  priceSnapshot: '45.00',
                  durationSnapshot: 25,
                  service: {
                    name: 'Organic Pedicure',
                    variantName: 'Gel',
                    category: { name: 'Pedicures' },
                  },
                },
                {
                  serviceNameSnapshot: 'Gel Manicure',
                  priceSnapshot: '40.00',
                  durationSnapshot: 25,
                  service: {
                    name: 'Gel Manicure',
                    variantName: null,
                    category: { name: 'Manicures' },
                  },
                },
              ],
            },
          ],
        }),
      };

      mockPrisma.notificationRecipient.findUnique.mockResolvedValue({
        id: 'rec-2',
        notificationId: 'notif-appt-2',
        isRead: false,
        readAt: null,
        createdAt: new Date('2026-11-29T12:00:00.000Z'),
        notification: {
          id: 'notif-appt-2',
          eventType: 'APPOINTMENT_CREATED',
          category: NotificationCategory.APPOINTMENT,
          title: 'New Appointment Booked',
          body: 'New appointment received.',
          entityType: 'APPOINTMENT',
          entityId: apptUuid,
          metadata: { appointmentId: apptUuid },
          outbox: { payload: {} },
        },
      });

      const detail = await service.getNotificationDetail(
        'admin-1',
        Role.MANAGER,
        'notif-appt-2',
      );

      expect(detail.appointment?.totalDuration).toBe(60);
      expect(detail.appointment?.serviceDuration).toBe(50);
      expect(detail.appointment?.bufferMinutes).toBe(10);
      expect(detail.appointment?.guests[0].serviceDuration).toBe(50);
      expect(detail.appointment?.guests[0].bufferMinutes).toBe(10);
      expect(detail.appointment?.guests[0].services[0]).toMatchObject({
        serviceName: 'Organic Pedicure',
        variantName: 'Gel',
        categoryName: 'Pedicures',
      });
    });

    it('skips DB lookup and returns appointment: null when entityId is not a valid UUID', async () => {
      mockPrisma.appointment = {
        findUnique: jest.fn(),
      };
      mockPrisma.notificationRecipient.findUnique.mockResolvedValue({
        id: 'rec-invalid-1',
        notificationId: 'notif-appt-invalid',
        isRead: false,
        readAt: null,
        createdAt: new Date('2026-11-29T12:00:00.000Z'),
        notification: {
          id: 'notif-appt-invalid',
          eventType: 'APPOINTMENT_CREATED',
          category: NotificationCategory.APPOINTMENT,
          title: 'New Appointment Booked',
          body: 'New appointment received.',
          entityType: 'APPOINTMENT',
          entityId: 'not-a-uuid',
          metadata: {},
          outbox: { payload: {} },
        },
      });

      const detail = await service.getNotificationDetail(
        'admin-1',
        Role.MANAGER,
        'notif-appt-invalid',
      );

      expect(detail.appointment).toBeNull();
      expect(mockPrisma.appointment.findUnique).not.toHaveBeenCalled();
    });

    it('returns sanitized failure diagnostics for SYSTEM notifications (SUPER_ADMIN only)', async () => {
      mockPrisma.notificationRecipient.findUnique.mockResolvedValue({
        id: 'rec-sys-1',
        notificationId: 'notif-sys-1',
        isRead: false,
        readAt: null,
        createdAt: new Date('2026-11-29T12:00:00.000Z'),
        notification: {
          id: 'notif-sys-1',
          eventType: 'SYSTEM_BACKUP_FAILED',
          category: NotificationCategory.SYSTEM,
          title: 'System Alert: Backup Failed',
          body: 'Automated database backup failed.',
          entityType: 'SYSTEM_BACKUP',
          entityId: null,
          metadata: { backupRunId: 'backup-123' },
          outbox: {
            payload: {
              backupRunId: 'backup-123',
              reason: 'Insufficient disk space (512MB available)',
              occurredAt: '2026-11-29T08:00:00.000Z',
              details: { step: 'pg_dump', availableMb: 512 },
            },
          },
        },
      });

      await expect(
        service.getNotificationDetail('admin-2', Role.ADMIN, 'notif-sys-1'),
      ).rejects.toThrow(NotFoundException);

      const superDetail = await service.getNotificationDetail(
        'super-1',
        Role.SUPER_ADMIN,
        'notif-sys-1',
      );

      expect(superDetail.system?.runId).toBe('backup-123');
      expect(superDetail.system?.reason).toContain('Insufficient disk space');
      expect(superDetail.system?.details).toEqual({
        step: 'pg_dump',
        availableMb: 512,
      });
    });
  });
});
