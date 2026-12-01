import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { Role, NotificationCategory, SubscriptionStatus } from '@prisma/client';
import { AdminNotificationsController } from './admin-notifications.controller';
import { AdminNotificationsService } from '../services/admin-notifications.service';
import { PushSubscriptionService } from '../services/push-subscription.service';
import { AuthenticatedAdmin } from '../../auth/types/authenticated-admin';
import { RegisterPushSubscriptionDto } from '../dto/register-push-subscription.dto';
import { ListNotificationsQueryDto } from '../dto/list-notifications-query.dto';

describe('AdminNotificationsController', () => {
  let controller: AdminNotificationsController;
  let mockAdminNotifService: any;
  let mockPushSubService: any;

  const mockAdmin: AuthenticatedAdmin = {
    id: '11111111-1111-4000-8000-000000000001',
    email: 'admin@example.com',
    role: Role.ADMIN,
  };

  beforeEach(() => {
    mockAdminNotifService = {
      listNotifications: jest.fn().mockResolvedValue({
        items: [],
        nextCursor: null,
        hasMore: false,
      }),
      getUnreadCount: jest.fn().mockResolvedValue({ unreadCount: 3 }),
      markRead: jest.fn().mockResolvedValue({
        notificationId: 'notif-1',
        isRead: true,
        readAt: new Date(),
      }),
      getNotificationDetail: jest.fn().mockResolvedValue({
        id: 'rec-1',
        notificationId: 'notif-1',
        category: NotificationCategory.APPOINTMENT,
      }),
      markAllRead: jest.fn().mockResolvedValue({ updatedCount: 4 }),
      getPreferences: jest.fn().mockResolvedValue({
        preferences: [
          {
            category: NotificationCategory.APPOINTMENT,
            inAppEnabled: true,
            pushEnabled: true,
          },
        ],
      }),
      updatePreferences: jest.fn().mockResolvedValue({
        preferences: [
          {
            category: NotificationCategory.APPOINTMENT,
            inAppEnabled: true,
            pushEnabled: false,
          },
        ],
      }),
    };

    mockPushSubService = {
      getPublicKey: jest.fn().mockReturnValue('mock-vapid-public-key'),
      listSubscriptionsForAdmin: jest.fn().mockResolvedValue([]),
      registerSubscription: jest.fn().mockResolvedValue({
        id: 'sub-1',
        adminUserId: mockAdmin.id,
        endpoint: 'https://push.example.com/sub-1',
        deviceLabel: 'Admin Phone',
        userAgent: 'Chrome',
        status: SubscriptionStatus.ACTIVE,
        createdAt: new Date(),
        updatedAt: new Date(),
        p256dh: 'secret-p256dh', // Must be omitted in controller response!
        auth: 'secret-auth', // Must be omitted in controller response!
      }),
      revokeSubscription: jest.fn().mockResolvedValue({
        id: 'sub-1',
        status: SubscriptionStatus.REVOKED,
        revokedAt: new Date(),
      }),
    };

    controller = new AdminNotificationsController(
      mockAdminNotifService as unknown as AdminNotificationsService,
      mockPushSubService as unknown as PushSubscriptionService,
    );
  });

  describe('listNotifications', () => {
    it('delegates to service with current user id, role, and query dto', async () => {
      const query = { limit: 15, unreadOnly: true };
      const res = await controller.listNotifications(mockAdmin, query as any);

      expect(mockAdminNotifService.listNotifications).toHaveBeenCalledWith(
        mockAdmin.id,
        mockAdmin.role,
        query,
      );
      expect(res).toEqual({ items: [], nextCursor: null, hasMore: false });
    });
  });

  describe('getUnreadCount', () => {
    it('delegates to service with current user id and role', async () => {
      const res = await controller.getUnreadCount(mockAdmin);
      expect(mockAdminNotifService.getUnreadCount).toHaveBeenCalledWith(
        mockAdmin.id,
        mockAdmin.role,
      );
      expect(res).toEqual({ unreadCount: 3 });
    });
  });

  describe('markRead', () => {
    it('delegates to service with current user id, role, and notificationId', async () => {
      const res = await controller.markRead(mockAdmin, 'notif-1');
      expect(mockAdminNotifService.markRead).toHaveBeenCalledWith(
        mockAdmin.id,
        mockAdmin.role,
        'notif-1',
      );
      expect(res.isRead).toBe(true);
    });
  });

  describe('markAllRead', () => {
    it('delegates to service with current user id, role, and category dto', async () => {
      const dto = { category: NotificationCategory.APPOINTMENT };
      const res = await controller.markAllRead(mockAdmin, dto);
      expect(mockAdminNotifService.markAllRead).toHaveBeenCalledWith(
        mockAdmin.id,
        mockAdmin.role,
        dto,
      );
      expect(res).toEqual({ updatedCount: 4 });
    });
  });

  describe('preferences', () => {
    it('getPreferences delegates to service with current user id and role', async () => {
      const res = await controller.getPreferences(mockAdmin);
      expect(mockAdminNotifService.getPreferences).toHaveBeenCalledWith(
        mockAdmin.id,
        mockAdmin.role,
      );
      expect(res.preferences).toHaveLength(1);
    });

    it('updatePreferences delegates to service with current user id, role, and dto', async () => {
      const dto = {
        preferences: [
          {
            category: NotificationCategory.APPOINTMENT,
            inAppEnabled: true,
            pushEnabled: false,
          },
        ],
      };
      const res = await controller.updatePreferences(mockAdmin, dto);
      expect(mockAdminNotifService.updatePreferences).toHaveBeenCalledWith(
        mockAdmin.id,
        mockAdmin.role,
        dto,
      );
      expect(res.preferences[0].pushEnabled).toBe(false);
    });
  });

  describe('push endpoints', () => {
    it('getVapidPublicKey returns enabled and publicKey', () => {
      const res = controller.getVapidPublicKey();
      expect(res).toEqual({
        enabled: true,
        publicKey: 'mock-vapid-public-key',
      });
    });

    it('listPushSubscriptions wraps returned subscriptions and never exposes keys', async () => {
      mockPushSubService.listSubscriptionsForAdmin.mockResolvedValue([
        {
          id: 'sub-1',
          adminUserId: mockAdmin.id,
          endpoint: 'https://push.example.com/sub-1',
          userAgent: 'Chrome',
          deviceLabel: 'Laptop',
          status: SubscriptionStatus.ACTIVE,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      ]);

      const res = await controller.listPushSubscriptions(mockAdmin);
      expect(res.subscriptions).toHaveLength(1);
      expect((res.subscriptions[0] as any).p256dh).toBeUndefined();
      expect((res.subscriptions[0] as any).auth).toBeUndefined();
    });

    it('registerPushSubscription registers device and sanitizes p256dh / auth from response', async () => {
      const dto = {
        endpoint: 'https://fcm.googleapis.com/fcm/send/device-1',
        keys: { p256dh: 'raw-p256dh', auth: 'raw-auth' },
        deviceLabel: 'Admin Phone',
      };
      const mockReq = { headers: { 'user-agent': 'CustomAgent/1.0' } } as any;

      const res = await controller.registerPushSubscription(
        mockAdmin,
        dto as any,
        mockReq,
      );

      expect(mockPushSubService.registerSubscription).toHaveBeenCalledWith(
        mockAdmin.id,
        {
          endpoint: dto.endpoint,
          p256dh: 'raw-p256dh',
          auth: 'raw-auth',
          deviceLabel: 'Admin Phone',
          userAgent: 'CustomAgent/1.0',
        },
      );

      expect(res.id).toBe('sub-1');
      expect((res as any).p256dh).toBeUndefined();
      expect((res as any).auth).toBeUndefined();
    });

    it('revokePushSubscription revokes device and returns confirmation', async () => {
      const res = await controller.revokePushSubscription(mockAdmin, 'sub-1');
      expect(mockPushSubService.revokeSubscription).toHaveBeenCalledWith(
        mockAdmin.id,
        'sub-1',
      );
      expect(res.status).toBe(SubscriptionStatus.REVOKED);
    });

    it('getSystemHealth delegates to service', async () => {
      mockAdminNotifService.getSystemHealth = jest
        .fn()
        .mockResolvedValue({ status: 'ok' });
      const res = await controller.getSystemHealth();
      expect(res).toEqual({ status: 'ok' });
      expect(mockAdminNotifService.getSystemHealth).toHaveBeenCalled();
    });

    it('replayFailedOutbox delegates to service', async () => {
      mockAdminNotifService.replayFailedOutbox = jest
        .fn()
        .mockResolvedValue({ id: 'out-1', status: 'PENDING' });
      const res = await controller.replayFailedOutbox(
        '11111111-1111-4000-8000-000000000001',
      );
      expect(res).toEqual({ id: 'out-1', status: 'PENDING' });
      expect(mockAdminNotifService.replayFailedOutbox).toHaveBeenCalledWith(
        '11111111-1111-4000-8000-000000000001',
      );
    });

    it('RegisterPushSubscriptionDto rejects non-HTTPS endpoints, invalid URLs, and missing/empty keys', async () => {
      const pipe = new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      });
      const meta = {
        type: 'body' as const,
        metatype: RegisterPushSubscriptionDto,
      };

      await expect(
        pipe.transform(
          {
            endpoint: 'http://insecure.example.com/push',
            keys: { p256dh: 'abc', auth: 'def' },
          },
          meta,
        ),
      ).rejects.toThrow(BadRequestException);

      await expect(
        pipe.transform(
          { endpoint: 'not-a-valid-url', keys: { p256dh: 'abc', auth: 'def' } },
          meta,
        ),
      ).rejects.toThrow(BadRequestException);

      await expect(
        pipe.transform(
          {
            endpoint: 'https://fcm.googleapis.com/fcm/send/valid',
            keys: { p256dh: '', auth: 'def' },
          },
          meta,
        ),
      ).rejects.toThrow(BadRequestException);

      await expect(
        pipe.transform(
          {
            endpoint: 'https://fcm.googleapis.com/fcm/send/valid',
            keys: { p256dh: 'abc', auth: '' },
          },
          meta,
        ),
      ).rejects.toThrow(BadRequestException);

      const valid = await pipe.transform(
        {
          endpoint: 'https://fcm.googleapis.com/fcm/send/valid',
          keys: { p256dh: 'abc', auth: 'def' },
        },
        meta,
      );
      expect(valid).toBeInstanceOf(RegisterPushSubscriptionDto);

      const validMozilla = await pipe.transform(
        {
          endpoint: 'https://updates.push.services.mozilla.com/wpush/v2/abc',
          keys: { p256dh: 'abc', auth: 'def' },
        },
        meta,
      );
      expect(validMozilla).toBeInstanceOf(RegisterPushSubscriptionDto);

      const validApple = await pipe.transform(
        {
          endpoint: 'https://web.push.apple.com/QABCDEF123',
          keys: { p256dh: 'abc', auth: 'def' },
        },
        meta,
      );
      expect(validApple).toBeInstanceOf(RegisterPushSubscriptionDto);

      const ssrfUrls = [
        'https://127.0.0.1/push',
        'https://169.254.169.254/latest/meta-data',
        'https://10.0.0.5/hook',
        'https://192.168.1.10/hook',
        'https://[::1]/push',
        'https://localhost/admin/hooks',
        'https://localhost:3001/api/health',
        'https://internal.service.local/hook',
        'https://user:pass@fcm.googleapis.com/fcm/send/valid',
        'https://fcm.googleapis.com:8443/fcm/send/valid',
        'https://evil.example.com/webhook',
      ];
      for (const badEndpoint of ssrfUrls) {
        await expect(
          pipe.transform(
            { endpoint: badEndpoint, keys: { p256dh: 'abc', auth: 'def' } },
            meta,
          ),
        ).rejects.toThrow(BadRequestException);
      }
    });

    it('ListNotificationsQueryDto rejects oversized and non-UUID cursors', async () => {
      const pipe = new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      });
      const meta = {
        type: 'query' as const,
        metatype: ListNotificationsQueryDto,
      };

      await expect(
        pipe.transform({ cursor: 'a'.repeat(513) }, meta),
      ).rejects.toThrow(BadRequestException);

      const nonUuidCursor = Buffer.from(
        JSON.stringify({
          createdAt: '2026-11-28T12:00:00.000Z',
          id: 'not-a-valid-uuid',
        }),
      ).toString('base64url');
      await expect(
        pipe.transform({ cursor: nonUuidCursor }, meta),
      ).rejects.toThrow(BadRequestException);

      const validUuidCursor = Buffer.from(
        JSON.stringify({
          createdAt: '2026-11-28T12:00:00.000Z',
          id: '11111111-1111-4000-8000-000000000001',
        }),
      ).toString('base64url');
      const ok = await pipe.transform({ cursor: validUuidCursor }, meta);
      expect(ok.cursor).toBe(validUuidCursor);
    });
  });
});
