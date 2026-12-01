import {
  Injectable,
  Logger,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import {
  PushSubscription,
  SubscriptionStatus,
  PushDeliveryStatus,
} from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { WebPushSenderService } from './web-push-sender.service';
import { assertSafePushEndpointNetwork } from '../utils/push-endpoint-validator';

export interface RegisterPushSubscriptionDto {
  endpoint: string;
  p256dh: string;
  auth: string;
  userAgent?: string | null;
  deviceLabel?: string | null;
}

export type SafePushSubscription = Omit<PushSubscription, 'p256dh' | 'auth'>;

@Injectable()
export class PushSubscriptionService {
  private readonly logger = new Logger(PushSubscriptionService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly webPushSender: WebPushSenderService,
  ) {}

  /**
   * Returns the server's public VAPID key.
   */
  getPublicKey(): string | null {
    return this.webPushSender.getPublicKey();
  }

  /**
   * Registers or reactivates a push subscription for the given admin.
   * Rejects with 409 ConflictException if the endpoint is already registered
   * to a different admin account, preventing cross-admin subscription hijacking.
   */
  async registerSubscription(
    adminUserId: string,
    input: RegisterPushSubscriptionDto,
  ): Promise<PushSubscription> {
    assertSafePushEndpointNetwork(input.endpoint);

    const existing = await this.prisma.pushSubscription.findUnique({
      where: { endpoint: input.endpoint },
    });

    const normalizedDeviceLabel = input.deviceLabel?.trim() || undefined;

    if (existing) {
      if (existing.adminUserId !== adminUserId) {
        throw new ConflictException(
          'Push endpoint is already registered by another admin user',
        );
      }

      // Reactivate own subscription with updated cryptographic keys & metadata
      return this.prisma.pushSubscription.update({
        where: { id: existing.id },
        data: {
          p256dh: input.p256dh,
          auth: input.auth,
          userAgent: input.userAgent ?? existing.userAgent,
          deviceLabel: normalizedDeviceLabel ?? existing.deviceLabel,
          status: SubscriptionStatus.ACTIVE,
          revokedAt: null,
          expiredAt: null,
        },
      });
    }

    // Create new subscription
    return this.prisma.pushSubscription.create({
      data: {
        adminUserId,
        endpoint: input.endpoint,
        p256dh: input.p256dh,
        auth: input.auth,
        userAgent: input.userAgent ?? null,
        deviceLabel: normalizedDeviceLabel ?? null,
        status: SubscriptionStatus.ACTIVE,
      },
    });
  }

  /**
   * Revokes all push subscriptions owned by an admin (e.g. when deactivated or locked),
   * and cancels all associated pending/retry/claimed push deliveries.
   */
  async revokeAllForAdmin(
    adminUserId: string,
    reason = 'Admin account deactivated or locked',
  ): Promise<number> {
    return this.prisma.$transaction(async (tx) => {
      const activeSubs = await tx.pushSubscription.findMany({
        where: { adminUserId, status: SubscriptionStatus.ACTIVE },
        select: { id: true },
      });

      if (activeSubs.length === 0) return 0;
      const subIds = activeSubs.map((s) => s.id);

      await tx.pushSubscription.updateMany({
        where: { id: { in: subIds } },
        data: {
          status: SubscriptionStatus.REVOKED,
          revokedAt: new Date(),
        },
      });

      await tx.pushDelivery.updateMany({
        where: {
          pushSubscriptionId: { in: subIds },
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
          finalizedAt: new Date(),
          lastError: reason,
        },
      });

      return activeSubs.length;
    });
  }

  /**
   * Revokes a push subscription owned by the admin and cancels all associated pending/retry deliveries.
   */
  async revokeSubscription(
    adminUserId: string,
    subscriptionId: string,
  ): Promise<PushSubscription> {
    const subscription = await this.prisma.pushSubscription.findUnique({
      where: { id: subscriptionId },
    });

    if (!subscription || subscription.adminUserId !== adminUserId) {
      throw new NotFoundException('Push subscription not found');
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.pushSubscription.update({
        where: { id: subscriptionId },
        data: {
          status: SubscriptionStatus.REVOKED,
          revokedAt: new Date(),
        },
      });

      await tx.pushDelivery.updateMany({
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
          finalizedAt: new Date(),
          lastError: 'Subscription revoked by user',
        },
      });

      return updated;
    });
  }

  /**
   * Revokes a push subscription identified by endpoint on admin logout (R3).
   * Cancels all pending/retry/claimed deliveries for this device.
   */
  async revokeByEndpoint(
    adminUserId: string,
    endpoint: string,
  ): Promise<PushSubscription | null> {
    if (!endpoint || !endpoint.trim()) return null;
    return this.prisma.$transaction(async (tx) => {
      const subscription = await tx.pushSubscription.findUnique({
        where: { endpoint: endpoint.trim() },
      });

      if (!subscription || subscription.adminUserId !== adminUserId) {
        return null;
      }

      const updated = await tx.pushSubscription.update({
        where: { id: subscription.id },
        data: {
          status: SubscriptionStatus.REVOKED,
          revokedAt: new Date(),
        },
      });

      await tx.pushDelivery.updateMany({
        where: {
          pushSubscriptionId: subscription.id,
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
          finalizedAt: new Date(),
          lastError: 'Admin logged out on device',
        },
      });

      return updated;
    });
  }

  /**
   * Lists all push subscriptions for an admin, stripping sensitive cryptographic keys (p256dh, auth).
   */
  async listSubscriptionsForAdmin(
    adminUserId: string,
  ): Promise<SafePushSubscription[]> {
    return this.prisma.pushSubscription.findMany({
      where: { adminUserId },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        adminUserId: true,
        endpoint: true,
        userAgent: true,
        deviceLabel: true,
        status: true,
        lastDeliveredAt: true,
        revokedAt: true,
        expiredAt: true,
        createdAt: true,
        updatedAt: true,
      },
    });
  }
}
