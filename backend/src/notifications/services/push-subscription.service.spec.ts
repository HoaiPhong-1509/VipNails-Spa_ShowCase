import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { SubscriptionStatus, PushDeliveryStatus } from '@prisma/client';
import { PushSubscriptionService } from './push-subscription.service';
import { WebPushSenderService } from './web-push-sender.service';

describe('PushSubscriptionService', () => {
  let service: PushSubscriptionService;
  let mockPrisma: any;
  let mockWebPushSender: any;
  let mockTx: any;

  beforeEach(() => {
    mockTx = {
      pushSubscription: {
        update: jest.fn().mockResolvedValue({
          id: 'sub-1',
          status: SubscriptionStatus.REVOKED,
        }),
      },
      pushDelivery: {
        updateMany: jest.fn().mockResolvedValue({ count: 2 }),
      },
    };

    mockPrisma = {
      $transaction: jest.fn((cb) => cb(mockTx)),
      pushSubscription: {
        findUnique: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        findMany: jest.fn(),
      },
    };

    mockWebPushSender = {
      getPublicKey: jest.fn().mockReturnValue('mock-vapid-public-key'),
    };

    service = new PushSubscriptionService(
      mockPrisma,
      mockWebPushSender as unknown as WebPushSenderService,
    );
  });

  describe('getPublicKey', () => {
    it('delegates to WebPushSenderService.getPublicKey', () => {
      expect(service.getPublicKey()).toBe('mock-vapid-public-key');
      expect(mockWebPushSender.getPublicKey).toHaveBeenCalled();
    });
  });

  describe('registerSubscription', () => {
    const adminUserId = 'admin-uuid-1';
    const input = {
      endpoint: 'https://push.example.com/sub-1',
      p256dh: 'new-p256dh-key',
      auth: 'new-auth-key',
      userAgent: 'Mozilla/5.0 Chrome',
      deviceLabel: 'Admin Laptop',
    };

    it('creates new subscription with ACTIVE status if endpoint is not registered', async () => {
      mockPrisma.pushSubscription.findUnique.mockResolvedValue(null);
      mockPrisma.pushSubscription.create.mockResolvedValue({
        id: 'sub-new',
        adminUserId,
        ...input,
        status: SubscriptionStatus.ACTIVE,
      });

      const result = await service.registerSubscription(adminUserId, input);

      expect(result.id).toBe('sub-new');
      expect(mockPrisma.pushSubscription.create).toHaveBeenCalledWith({
        data: {
          adminUserId,
          endpoint: input.endpoint,
          p256dh: input.p256dh,
          auth: input.auth,
          userAgent: input.userAgent,
          deviceLabel: input.deviceLabel,
          status: SubscriptionStatus.ACTIVE,
        },
      });
    });

    it('reactivates existing subscription if endpoint belongs to same admin', async () => {
      mockPrisma.pushSubscription.findUnique.mockResolvedValue({
        id: 'sub-existing',
        adminUserId,
        endpoint: input.endpoint,
        status: SubscriptionStatus.REVOKED,
      });
      mockPrisma.pushSubscription.update.mockResolvedValue({
        id: 'sub-existing',
        adminUserId,
        ...input,
        status: SubscriptionStatus.ACTIVE,
        revokedAt: null,
        expiredAt: null,
      });

      const result = await service.registerSubscription(adminUserId, input);

      expect(result.status).toBe(SubscriptionStatus.ACTIVE);
      expect(mockPrisma.pushSubscription.update).toHaveBeenCalledWith({
        where: { id: 'sub-existing' },
        data: {
          p256dh: input.p256dh,
          auth: input.auth,
          userAgent: input.userAgent,
          deviceLabel: input.deviceLabel,
          status: SubscriptionStatus.ACTIVE,
          revokedAt: null,
          expiredAt: null,
        },
      });
    });

    it('throws ConflictException (409) if endpoint is already registered by another admin', async () => {
      mockPrisma.pushSubscription.findUnique.mockResolvedValue({
        id: 'sub-existing',
        adminUserId: 'other-admin-uuid-999',
        endpoint: input.endpoint,
        userAgent: 'Old Agent',
        deviceLabel: 'Old Label',
      });

      await expect(
        service.registerSubscription(adminUserId, input),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe('revokeAllForAdmin', () => {
    it('revokes all active subscriptions and cancels pending deliveries', async () => {
      mockTx.pushSubscription.findMany = jest
        .fn()
        .mockResolvedValue([{ id: 'sub-1' }, { id: 'sub-2' }]);
      mockTx.pushSubscription.updateMany = jest
        .fn()
        .mockResolvedValue({ count: 2 });

      const count = await service.revokeAllForAdmin(
        'admin-uuid-1',
        'Deactivated',
      );

      expect(count).toBe(2);
      expect(mockTx.pushSubscription.updateMany).toHaveBeenCalledWith({
        where: { id: { in: ['sub-1', 'sub-2'] } },
        data: {
          status: SubscriptionStatus.REVOKED,
          revokedAt: expect.any(Date),
        },
      });
      expect(mockTx.pushDelivery.updateMany).toHaveBeenCalledWith({
        where: {
          pushSubscriptionId: { in: ['sub-1', 'sub-2'] },
          status: {
            in: [
              PushDeliveryStatus.PENDING,
              PushDeliveryStatus.RETRY,
              PushDeliveryStatus.CLAIMED,
            ],
          },
        },
        data: {
          status: PushDeliveryStatus.CANCELLED,
          finalizedAt: expect.any(Date),
          lastError: 'Deactivated',
        },
      });
    });

    it('returns 0 if admin has no active subscriptions', async () => {
      mockTx.pushSubscription.findMany = jest.fn().mockResolvedValue([]);
      const count = await service.revokeAllForAdmin('admin-uuid-2');
      expect(count).toBe(0);
    });
  });

  describe('revokeSubscription', () => {
    const adminUserId = 'admin-uuid-1';
    const subscriptionId = 'sub-uuid-1';

    it('throws NotFoundException if subscription not found or owned by different admin', async () => {
      mockPrisma.pushSubscription.findUnique.mockResolvedValue(null);

      await expect(
        service.revokeSubscription(adminUserId, subscriptionId),
      ).rejects.toThrow(NotFoundException);

      mockPrisma.pushSubscription.findUnique.mockResolvedValue({
        id: subscriptionId,
        adminUserId: 'other-admin',
      });

      await expect(
        service.revokeSubscription(adminUserId, subscriptionId),
      ).rejects.toThrow(NotFoundException);
    });

    it('revokes subscription and cancels pending/retry deliveries in transaction', async () => {
      mockPrisma.pushSubscription.findUnique.mockResolvedValue({
        id: subscriptionId,
        adminUserId,
        status: SubscriptionStatus.ACTIVE,
      });

      const result = await service.revokeSubscription(
        adminUserId,
        subscriptionId,
      );

      expect(result.status).toBe(SubscriptionStatus.REVOKED);
      expect(mockPrisma.$transaction).toHaveBeenCalled();
      expect(mockTx.pushSubscription.update).toHaveBeenCalledWith({
        where: { id: subscriptionId },
        data: {
          status: SubscriptionStatus.REVOKED,
          revokedAt: expect.any(Date),
        },
      });
      expect(mockTx.pushDelivery.updateMany).toHaveBeenCalledWith({
        where: {
          pushSubscriptionId: subscriptionId,
          status: {
            in: [
              PushDeliveryStatus.PENDING,
              PushDeliveryStatus.RETRY,
              PushDeliveryStatus.CLAIMED,
            ],
          },
        },
        data: {
          status: PushDeliveryStatus.CANCELLED,
          finalizedAt: expect.any(Date),
          lastError: 'Subscription revoked by user',
        },
      });
    });
  });

  describe('revokeByEndpoint (Logout cleanup R3)', () => {
    it('revokes subscription and cancels PENDING/RETRY/CLAIMED deliveries on active logout', async () => {
      mockTx.pushSubscription.findUnique = jest.fn().mockResolvedValue({
        id: 'sub-device-1',
        adminUserId: 'admin-1',
        endpoint: 'https://push.example.com/device-1',
      });
      mockTx.pushSubscription.update = jest.fn().mockResolvedValue({
        id: 'sub-device-1',
        status: SubscriptionStatus.REVOKED,
      });
      mockTx.pushDelivery.updateMany = jest
        .fn()
        .mockResolvedValue({ count: 3 });

      const result = await service.revokeByEndpoint(
        'admin-1',
        'https://push.example.com/device-1',
      );

      expect(result).not.toBeNull();
      expect(result?.status).toBe(SubscriptionStatus.REVOKED);
      expect(mockTx.pushDelivery.updateMany).toHaveBeenCalledWith({
        where: {
          pushSubscriptionId: 'sub-device-1',
          status: {
            in: [
              PushDeliveryStatus.PENDING,
              PushDeliveryStatus.RETRY,
              PushDeliveryStatus.CLAIMED,
            ],
          },
        },
        data: {
          status: PushDeliveryStatus.CANCELLED,
          finalizedAt: expect.any(Date),
          lastError: 'Admin logged out on device',
        },
      });
    });

    it('returns null if endpoint does not match admin user', async () => {
      mockTx.pushSubscription.findUnique = jest.fn().mockResolvedValue({
        id: 'sub-device-1',
        adminUserId: 'super-admin-1',
        endpoint: 'https://push.example.com/device-1',
      });

      const result = await service.revokeByEndpoint(
        'manager-1',
        'https://push.example.com/device-1',
      );

      expect(result).toBeNull();
    });
  });

  describe('listSubscriptionsForAdmin', () => {
    it('returns sanitized subscriptions without p256dh and auth', async () => {
      mockPrisma.pushSubscription.findMany.mockResolvedValue([
        {
          id: 'sub-1',
          adminUserId: 'admin-1',
          endpoint: 'https://push.example.com/1',
          userAgent: 'Chrome',
          deviceLabel: 'Office',
          status: SubscriptionStatus.ACTIVE,
          lastDeliveredAt: null,
          revokedAt: null,
          expiredAt: null,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      ]);

      const result = await service.listSubscriptionsForAdmin('admin-1');

      expect(result).toHaveLength(1);
      expect((result[0] as any).p256dh).toBeUndefined();
      expect((result[0] as any).auth).toBeUndefined();
      expect(mockPrisma.pushSubscription.findMany).toHaveBeenCalledWith({
        where: { adminUserId: 'admin-1' },
        orderBy: { createdAt: 'desc' },
        select: expect.objectContaining({
          id: true,
          endpoint: true,
        }),
      });
    });
  });

  describe('whitespace deviceLabel normalization', () => {
    it('preserves existing deviceLabel when update receives blank or whitespace label', async () => {
      mockPrisma.pushSubscription.findUnique.mockResolvedValue({
        id: 'sub-existing',
        adminUserId: 'admin-uuid-1',
        endpoint: 'https://push.example.com/sub-1',
        userAgent: 'Chrome',
        deviceLabel: 'Front Desk iPad',
        status: SubscriptionStatus.ACTIVE,
      });
      mockPrisma.pushSubscription.update.mockResolvedValue({
        id: 'sub-existing',
        deviceLabel: 'Front Desk iPad',
        status: SubscriptionStatus.ACTIVE,
      });

      await service.registerSubscription('admin-uuid-1', {
        endpoint: 'https://push.example.com/sub-1',
        p256dh: 'k2',
        auth: 'a2',
        deviceLabel: '   ',
      });

      expect(mockPrisma.pushSubscription.update).toHaveBeenCalledWith({
        where: { id: 'sub-existing' },
        data: expect.objectContaining({
          deviceLabel: 'Front Desk iPad',
        }),
      });
    });

    it('rejects loopback, private IP, metadata IP, credentials, and non-443 endpoints as SSRF defense-in-depth', async () => {
      const unsafeUrls = [
        'https://127.0.0.1/push',
        'https://localhost/push',
        'https://169.254.169.254/latest/meta-data',
        'https://10.0.0.1/hook',
        'https://[::1]/push',
        'https://user:pass@fcm.googleapis.com/fcm/send/1',
        'https://fcm.googleapis.com:8443/fcm/send/1',
      ];
      for (const endpoint of unsafeUrls) {
        await expect(
          service.registerSubscription('admin-uuid-1', {
            endpoint,
            p256dh: 'k2',
            auth: 'a2',
          }),
        ).rejects.toThrow(BadRequestException);
      }
      expect(mockPrisma.pushSubscription.findUnique).not.toHaveBeenCalled();
    });
  });
});
