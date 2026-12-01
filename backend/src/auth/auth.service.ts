import { Injectable, UnauthorizedException, Optional } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { LoginDto } from './dto/login.dto';
import * as argon2 from 'argon2';
import * as crypto from 'crypto';
import { AuthenticatedAdmin } from './types/authenticated-admin';
import { SessionMetadata, IssuedSession } from './types/session-metadata';
import { getAdminSessionTtlDays } from './constants/auth.constants';
import { NotificationOutboxService } from '../notifications/services/notification-outbox.service';
import { PushSubscriptionService } from '../notifications/services/push-subscription.service';
import { SseConnectionRegistry } from '../operational-events/sse-connection.registry';
import {
  NOTIFICATION_EVENT_TYPES,
  EVENT_CATEGORY_MAP,
  buildSecurityAccountLockedKey,
} from '../notifications/contracts/notification-events';

@Injectable()
export class AuthService {
  constructor(
    private prisma: PrismaService,
    @Optional() private notificationOutboxService?: NotificationOutboxService,
    @Optional() private pushSubscriptionService?: PushSubscriptionService,
    @Optional() private sseConnectionRegistry?: SseConnectionRegistry,
  ) {}

  async issueSession(
    adminUserId: string,
    metadata?: SessionMetadata,
  ): Promise<IssuedSession> {
    const sessionToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto
      .createHash('sha256')
      .update(sessionToken)
      .digest('hex');

    const ttlDays = getAdminSessionTtlDays();
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + ttlDays);

    await this.prisma.session.create({
      data: {
        adminUserId,
        tokenHash,
        expiresAt,
        ipAddress: metadata?.ipAddress,
        userAgent: metadata?.userAgent,
      },
    });

    return {
      sessionToken,
      expiresAt,
    };
  }

  async login(
    loginDto: LoginDto,
    metadata?: SessionMetadata,
  ): Promise<{
    user: AuthenticatedAdmin;
    sessionToken: string;
    expiresAt: Date;
  }> {
    const email = loginDto.email.trim().toLowerCase();

    const admin = await this.prisma.adminUser.findUnique({
      where: { email },
    });

    if (!admin || !admin.isActive) {
      throw new UnauthorizedException('Invalid email or password.');
    }

    if (admin.lockedUntil && admin.lockedUntil > new Date()) {
      throw new UnauthorizedException('Invalid email or password.');
    }

    if (!admin.passwordHash) {
      throw new UnauthorizedException('Invalid email or password.');
    }

    const isPasswordValid = await argon2.verify(
      admin.passwordHash,
      loginDto.password,
    );

    if (!isPasswordValid) {
      const runInTx = <T>(
        cb: (tx: Prisma.TransactionClient) => Promise<T>,
      ): Promise<T> =>
        this.prisma.$transaction
          ? this.prisma.$transaction(cb)
          : cb(this.prisma as unknown as Prisma.TransactionClient);

      let didLockAccount = false;

      await runInTx(async (tx) => {
        const adminRepo = tx.adminUser ?? this.prisma.adminUser;
        const current = await adminRepo.findUnique({
          where: { id: admin.id },
          select: {
            id: true,
            email: true,
            failedLoginAttempts: true,
            lockedUntil: true,
          },
        });

        const currentAttempts =
          current?.failedLoginAttempts ?? admin.failedLoginAttempts;
        const newAttempts = currentAttempts + 1;
        const isAlreadyLocked =
          current?.lockedUntil && current.lockedUntil > new Date();

        if (newAttempts >= 5 && !isAlreadyLocked) {
          const lockUntil = new Date(Date.now() + 15 * 60 * 1000);
          await adminRepo.update({
            where: { id: admin.id },
            data: {
              failedLoginAttempts: newAttempts,
              lockedUntil: lockUntil,
            },
          });
          didLockAccount = true;

          if (this.notificationOutboxService) {
            await this.notificationOutboxService.enqueueInTransaction(tx, {
              eventType: NOTIFICATION_EVENT_TYPES.SECURITY_ACCOUNT_LOCKED,
              category:
                EVENT_CATEGORY_MAP[
                  NOTIFICATION_EVENT_TYPES.SECURITY_ACCOUNT_LOCKED
                ],
              deduplicationKey: buildSecurityAccountLockedKey(
                admin.id,
                lockUntil.getTime(),
              ),
              payload: {
                eventType: NOTIFICATION_EVENT_TYPES.SECURITY_ACCOUNT_LOCKED,
                category:
                  EVENT_CATEGORY_MAP[
                    NOTIFICATION_EVENT_TYPES.SECURITY_ACCOUNT_LOCKED
                  ],
                actorAdminId: null,
                occurredAt: new Date().toISOString(),
                adminUserId: admin.id,
                adminEmail: admin.email,
                failedAttempts: newAttempts,
                lockedUntil: lockUntil.toISOString(),
              },
            });
          }
        } else {
          await adminRepo.update({
            where: { id: admin.id },
            data: { failedLoginAttempts: newAttempts },
          });
        }
      });

      if (didLockAccount && this.sseConnectionRegistry) {
        try {
          this.sseConnectionRegistry.closeByAdminId(admin.id, 'account_locked');
        } catch {
          // Best-effort SSE closure must not mask committed lockout
        }
      }

      throw new UnauthorizedException('Invalid email or password.');
    }

    await this.prisma.adminUser.update({
      where: { id: admin.id },
      data: {
        failedLoginAttempts: 0,
        lockedUntil: null,
        lastLoginAt: new Date(),
      },
    });

    const { sessionToken, expiresAt } = await this.issueSession(
      admin.id,
      metadata,
    );

    return {
      user: {
        id: admin.id,
        email: admin.email,
        role: admin.role,
      },
      sessionToken,
      expiresAt,
    };
  }

  async logout(sessionToken: string, pushEndpoint?: string): Promise<void> {
    if (!sessionToken) return;

    const tokenHash = crypto
      .createHash('sha256')
      .update(sessionToken)
      .digest('hex');

    const session = await this.prisma.session.findUnique({
      where: { tokenHash },
      select: { id: true, adminUserId: true },
    });

    await this.prisma.session.updateMany({
      where: { tokenHash, revokedAt: null },
      data: { revokedAt: new Date() },
    });

    if (session?.id && this.sseConnectionRegistry) {
      try {
        this.sseConnectionRegistry.closeBySessionId(session.id, 'logout');
      } catch {
        // Best-effort SSE closure must not roll back or fail logout
      }
    }

    if (session && pushEndpoint && this.pushSubscriptionService) {
      await this.pushSubscriptionService.revokeByEndpoint(
        session.adminUserId,
        pushEndpoint,
      );
    }
  }

  async validateSessionWithId(
    sessionToken: string,
  ): Promise<{ user: AuthenticatedAdmin; sessionId: string } | null> {
    if (!sessionToken) return null;

    const tokenHash = crypto
      .createHash('sha256')
      .update(sessionToken)
      .digest('hex');

    const session = await this.prisma.session.findUnique({
      where: { tokenHash },
      include: { adminUser: true },
    });

    if (!session) return null;
    if (session.revokedAt) return null;
    const now = new Date();
    if (session.expiresAt <= now) return null;
    if (!session.adminUser.isActive) return null;
    if (session.adminUser.lockedUntil && session.adminUser.lockedUntil > now) {
      return null;
    }

    return {
      sessionId: session.id,
      user: {
        id: session.adminUser.id,
        email: session.adminUser.email,
        role: session.adminUser.role,
      },
    };
  }

  async validateSession(
    sessionToken: string,
  ): Promise<AuthenticatedAdmin | null> {
    const result = await this.validateSessionWithId(sessionToken);
    return result ? result.user : null;
  }
}
