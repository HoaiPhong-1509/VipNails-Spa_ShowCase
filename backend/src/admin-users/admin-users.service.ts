import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
  Optional,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateAdminUserDto } from './dto/create-admin-user.dto';
import { UpdateAdminUserDto } from './dto/update-admin-user.dto';
import type { AuthenticatedAdmin } from '../auth/types/authenticated-admin';
import {
  Prisma,
  Role,
  SubscriptionStatus,
  PushDeliveryStatus,
} from '@prisma/client';
import { NotificationOutboxService } from '../notifications/services/notification-outbox.service';
import {
  NOTIFICATION_EVENT_TYPES,
  EVENT_CATEGORY_MAP,
  buildSecurityAdminRoleChangedKey,
  buildSecurityAdminDeactivatedKey,
} from '../notifications/contracts/notification-events';
import { SseConnectionRegistry } from '../operational-events/sse-connection.registry';

export const PROTECTED_SUPER_ADMIN_EMAILS: readonly string[] = [
  'admin@example.com',
  'owner@example.com',
];

export function isProtectedSuperAdmin(email?: string | null): boolean {
  if (!email) return false;
  const normalized = email.trim().toLowerCase();
  return PROTECTED_SUPER_ADMIN_EMAILS.some(
    (e) => e.toLowerCase() === normalized,
  );
}

@Injectable()
export class AdminUsersService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional()
    private readonly notificationOutboxService?: NotificationOutboxService,
    @Optional() private readonly sseConnectionRegistry?: SseConnectionRegistry,
  ) {}

  async findAll() {
    const users = await this.prisma.adminUser.findMany({
      select: {
        id: true,
        email: true,
        role: true,
        isActive: true,
        lastLoginAt: true,
        createdAt: true,
        updatedAt: true,
        googleSubjectId: true,
      },
      orderBy: { createdAt: 'desc' },
    });

    return users.map((u) => ({
      ...u,
      isProtected: isProtectedSuperAdmin(u.email),
    }));
  }

  async findOne(id: string) {
    const user = await this.prisma.adminUser.findUnique({
      where: { id },
      select: {
        id: true,
        email: true,
        role: true,
        isActive: true,
        lastLoginAt: true,
        createdAt: true,
        updatedAt: true,
        googleSubjectId: true,
      },
    });

    if (!user) {
      throw new NotFoundException('Admin user not found');
    }

    return {
      ...user,
      isProtected: isProtectedSuperAdmin(user.email),
    };
  }

  async create(createAdminUserDto: CreateAdminUserDto) {
    const normalizedEmail = createAdminUserDto.email.trim().toLowerCase();
    const existingUser = await this.prisma.adminUser.findUnique({
      where: { email: normalizedEmail },
    });

    if (existingUser) {
      throw new BadRequestException(
        'Admin user with this email already exists',
      );
    }

    const newUser = await this.prisma.adminUser.create({
      data: {
        email: normalizedEmail,
        role: createAdminUserDto.role,
        isActive: true,
        googleSubjectId: null,
        passwordHash: null,
      },
      select: {
        id: true,
        email: true,
        role: true,
        isActive: true,
        lastLoginAt: true,
        createdAt: true,
        updatedAt: true,
        googleSubjectId: true,
      },
    });

    return {
      ...newUser,
      isProtected: isProtectedSuperAdmin(newUser.email),
    };
  }

  async update(
    id: string,
    updateAdminUserDto: UpdateAdminUserDto,
    currentUser: AuthenticatedAdmin,
  ) {
    const runInTx = <T>(
      cb: (tx: Prisma.TransactionClient) => Promise<T>,
    ): Promise<T> =>
      this.prisma.$transaction
        ? this.prisma.$transaction(cb)
        : cb(this.prisma as unknown as Prisma.TransactionClient);

    let shouldCloseSse = false;
    let closeReason = 'admin_revoked';

    const result = await runInTx(async (tx) => {
      const adminRepo = tx.adminUser ?? this.prisma.adminUser;
      const targetUser = await adminRepo.findUnique({
        where: { id },
      });

      if (!targetUser) {
        throw new NotFoundException('Admin user not found');
      }

      // 1. Self-protection: cannot deactivate or demote yourself
      if (id === currentUser.id) {
        if (updateAdminUserDto.isActive === false) {
          throw new ForbiddenException('Cannot deactivate yourself');
        }
        if (
          updateAdminUserDto.role &&
          updateAdminUserDto.role !== Role.SUPER_ADMIN &&
          targetUser.role === Role.SUPER_ADMIN
        ) {
          throw new ForbiddenException('Cannot demote yourself');
        }
      }

      // 2. Protected Root Super Admin: cannot be deactivated or demoted by anyone
      if (isProtectedSuperAdmin(targetUser.email)) {
        if (updateAdminUserDto.isActive === false) {
          throw new ForbiddenException(
            'Cannot deactivate protected root Super Admin accounts',
          );
        }
        if (
          updateAdminUserDto.role &&
          updateAdminUserDto.role !== Role.SUPER_ADMIN
        ) {
          throw new ForbiddenException(
            'Cannot demote protected root Super Admin accounts',
          );
        }
      }

      // 3. Peer Super Admin protection: Only a Protected Root Super Admin can demote another Super Admin
      if (
        targetUser.role === Role.SUPER_ADMIN &&
        updateAdminUserDto.role &&
        updateAdminUserDto.role !== Role.SUPER_ADMIN &&
        !isProtectedSuperAdmin(currentUser.email)
      ) {
        throw new ForbiddenException(
          'Only root Super Admins can change another Super Admin role',
        );
      }

      // 4. Last SUPER_ADMIN protection
      if (
        targetUser.role === Role.SUPER_ADMIN &&
        (updateAdminUserDto.isActive === false ||
          (updateAdminUserDto.role &&
            updateAdminUserDto.role !== Role.SUPER_ADMIN))
      ) {
        const activeSuperAdmins = await adminRepo.count({
          where: { role: Role.SUPER_ADMIN, isActive: true },
        });
        if (activeSuperAdmins <= 1) {
          throw new ForbiddenException(
            'Cannot demote or deactivate the last active SUPER_ADMIN',
          );
        }
      }

      const updated = await adminRepo.update({
        where: { id },
        data: updateAdminUserDto,
        select: {
          id: true,
          email: true,
          role: true,
          isActive: true,
          lastLoginAt: true,
          createdAt: true,
          updatedAt: true,
          googleSubjectId: true,
        },
      });

      // State-transition guard: ROLE CHANGED
      if (
        updateAdminUserDto.role &&
        updateAdminUserDto.role !== targetUser.role
      ) {
        if (this.notificationOutboxService) {
          await this.notificationOutboxService.enqueueInTransaction(tx, {
            eventType: NOTIFICATION_EVENT_TYPES.SECURITY_ADMIN_ROLE_CHANGED,
            category:
              EVENT_CATEGORY_MAP[
                NOTIFICATION_EVENT_TYPES.SECURITY_ADMIN_ROLE_CHANGED
              ],
            deduplicationKey: buildSecurityAdminRoleChangedKey(
              updated.id,
              targetUser.role,
              updated.role,
              updated.updatedAt ? updated.updatedAt.getTime() : Date.now(),
            ),
            payload: {
              eventType: NOTIFICATION_EVENT_TYPES.SECURITY_ADMIN_ROLE_CHANGED,
              category:
                EVENT_CATEGORY_MAP[
                  NOTIFICATION_EVENT_TYPES.SECURITY_ADMIN_ROLE_CHANGED
                ],
              actorAdminId: currentUser.id,
              occurredAt: new Date().toISOString(),
              targetAdminUserId: updated.id,
              targetAdminEmail: updated.email,
              previousRole: targetUser.role,
              newRole: updated.role,
              updatedAt: updated.updatedAt
                ? updated.updatedAt.toISOString()
                : new Date().toISOString(),
            },
          });
        }
      }

      // State-transition guard: DEACTIVATED
      if (targetUser.isActive === true && updated.isActive === false) {
        // Revoke active push subscriptions and cancel pending/retry/claimed deliveries (R3/R10)
        if (tx.pushSubscription) {
          const activeSubs = await tx.pushSubscription.findMany({
            where: {
              adminUserId: updated.id,
              status: SubscriptionStatus.ACTIVE,
            },
            select: { id: true },
          });

          if (activeSubs.length > 0) {
            const subIds = activeSubs.map((s: { id: string }) => s.id);
            await tx.pushSubscription.updateMany({
              where: { id: { in: subIds } },
              data: {
                status: SubscriptionStatus.REVOKED,
                revokedAt: new Date(),
              },
            });
            if (tx.pushDelivery) {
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
                  lastError: 'Admin user was deactivated',
                },
              });
            }
          }
        }

        if (this.notificationOutboxService) {
          await this.notificationOutboxService.enqueueInTransaction(tx, {
            eventType: NOTIFICATION_EVENT_TYPES.SECURITY_ADMIN_DEACTIVATED,
            category:
              EVENT_CATEGORY_MAP[
                NOTIFICATION_EVENT_TYPES.SECURITY_ADMIN_DEACTIVATED
              ],
            deduplicationKey: buildSecurityAdminDeactivatedKey(
              updated.id,
              updated.updatedAt ? updated.updatedAt.getTime() : Date.now(),
            ),
            payload: {
              eventType: NOTIFICATION_EVENT_TYPES.SECURITY_ADMIN_DEACTIVATED,
              category:
                EVENT_CATEGORY_MAP[
                  NOTIFICATION_EVENT_TYPES.SECURITY_ADMIN_DEACTIVATED
                ],
              actorAdminId: currentUser.id,
              occurredAt: new Date().toISOString(),
              targetAdminUserId: updated.id,
              targetAdminEmail: updated.email,
              updatedAt: updated.updatedAt
                ? updated.updatedAt.toISOString()
                : new Date().toISOString(),
            },
          });
        }
      }

      const isRoleChanged = Boolean(
        updateAdminUserDto.role && updateAdminUserDto.role !== targetUser.role,
      );
      const isDeactivated =
        targetUser.isActive === true && updated.isActive === false;

      if (isRoleChanged || isDeactivated) {
        shouldCloseSse = true;
        closeReason = isDeactivated
          ? 'admin_deactivated'
          : 'admin_role_changed';

        if (tx.session?.updateMany) {
          await tx.session.updateMany({
            where: { adminUserId: updated.id, revokedAt: null },
            data: { revokedAt: new Date() },
          });
        } else if (tx.session?.deleteMany) {
          await tx.session.deleteMany({
            where: { adminUserId: updated.id },
          });
        }
      }

      return {
        ...updated,
        isProtected: isProtectedSuperAdmin(updated.email),
      };
    });

    if (shouldCloseSse && this.sseConnectionRegistry) {
      try {
        this.sseConnectionRegistry.closeByAdminId(id, closeReason);
      } catch {
        // Best-effort SSE closure must not roll back or fail committed update
      }
    }

    return result;
  }

  async remove(id: string, currentUser: AuthenticatedAdmin) {
    const targetUser = await this.prisma.adminUser.findUnique({
      where: { id },
    });

    if (!targetUser) {
      throw new NotFoundException('Admin user not found');
    }

    // 1. Cannot delete yourself
    if (id === currentUser.id) {
      throw new ForbiddenException('Cannot delete yourself');
    }

    // 2. Cannot delete protected Root Super Admin accounts
    if (isProtectedSuperAdmin(targetUser.email)) {
      throw new ForbiddenException(
        'Cannot delete protected root Super Admin accounts',
      );
    }

    // 3. Super Admins cannot be deleted directly (must be demoted to Admin or Manager role first)
    if (targetUser.role === Role.SUPER_ADMIN) {
      throw new ForbiddenException(
        'Super Admin accounts cannot be deleted directly. Demote to Admin or Manager role first.',
      );
    }

    await this.prisma.adminUser.delete({ where: { id } });
    return { success: true };
  }

  async revokeSessions(id: string) {
    const targetUser = await this.prisma.adminUser.findUnique({
      where: { id },
    });
    if (!targetUser) {
      throw new NotFoundException('Admin user not found');
    }

    await this.prisma.session.deleteMany({
      where: { adminUserId: id },
    });

    if (this.sseConnectionRegistry) {
      try {
        this.sseConnectionRegistry.closeByAdminId(id, 'sessions_revoked');
      } catch {
        // Best-effort SSE closure must not fail committed session revocation
      }
    }

    return { success: true, message: 'Sessions revoked successfully' };
  }
}
