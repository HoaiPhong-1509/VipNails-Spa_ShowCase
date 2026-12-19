import {
  Injectable,
  BadRequestException,
  NotFoundException,
  ForbiddenException,
  ServiceUnavailableException,
  Logger,
  Optional,
} from '@nestjs/common';
import {
  Prisma,
  Role,
  NotificationCategory,
  OutboxStatus,
  PushDeliveryStatus,
  NotificationOutbox,
} from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import {
  DIRECTLY_AFFECTED_SECURITY_EVENTS,
  NOTIFICATION_EVENT_TYPES,
  isDirectlyAffectedSecurityEvent,
} from '../contracts/notification-events';
import { WebPushSenderService } from './web-push-sender.service';
import { PushDeliveryProcessorService } from './push-delivery-processor.service';
import { SystemAlertEscalationService } from './system-alert-escalation.service';
import { redactSensitiveString } from '../utils/operational-error-sanitizer';
import { NotificationOutboxWorker } from '../workers/notification-outbox.worker';
import { PushDeliveryWorker } from '../workers/push-delivery.worker';
import { NotificationRetentionWorker } from '../workers/notification-retention.worker';
import { ListNotificationsQueryDto } from '../dto/list-notifications-query.dto';
import {
  UpdatePreferencesDto,
  MarkAllReadDto,
} from '../dto/update-preferences.dto';

export interface NotificationItem {
  id: string; // recipientId
  notificationId: string;
  eventType: string;
  category: NotificationCategory;
  title: string;
  body: string;
  entityType: string | null;
  entityId: string | null;
  metadata: unknown;
  isRead: boolean;
  readAt: Date | null;
  createdAt: Date;
}

export interface PaginatedNotificationsResult {
  items: NotificationItem[];
  nextCursor: string | null;
  hasMore: boolean;
}

export interface CategoryPreference {
  category: NotificationCategory;
  inAppEnabled: boolean;
  pushEnabled: boolean;
  quietHoursStart?: string | null;
  quietHoursEnd?: string | null;
}

export interface NotificationAppointmentDetail {
  id: string;
  customerName: string;
  customerPhone: string;
  customerEmail: string | null;
  status: string;
  source: string;
  partySize: number;
  startAt: Date;
  endAt: Date;
  checkedInAt: Date | null;
  notes: string | null;
  totalDuration: number;
  serviceDuration: number;
  bufferMinutes: number;
  totalPrice: string;
  guests: Array<{
    guestIndex: number;
    totalDuration: number;
    serviceDuration: number;
    bufferMinutes: number;
    totalPrice: string;
    services: Array<{
      serviceName: string;
      variantName: string | null;
      categoryName: string | null;
      price: string;
      duration: number;
    }>;
  }>;
}

export interface NotificationSecurityDetail {
  adminUserId: string | null;
  email: string | null;
  currentRole: string | null;
  isActive: boolean | null;
  failedLoginAttempts: number | null;
  lockedUntil: Date | string | null;
  lastLoginAt: Date | null;
  previousRole: string | null;
  newRole: string | null;
  occurredAt: string | null;
}

export interface NotificationSystemDetail {
  runId: string | null;
  reason: string | null;
  occurredAt: string | null;
  details: Record<string, string | number | boolean | null> | null;
}

export interface NotificationDetailResult extends NotificationItem {
  appointment?: NotificationAppointmentDetail | null;
  security?: NotificationSecurityDetail | null;
  system?: NotificationSystemDetail | null;
}

interface CursorPayload {
  createdAt: string;
  id: string;
}

const UUID_REGEX =
  /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

@Injectable()
export class AdminNotificationsService {
  private readonly logger = new Logger(AdminNotificationsService.name);
  private healthCache: {
    expiresAt: number;
    result?: { status: string; timestamp: string };
    error?: unknown;
  } | null = null;
  private readonly HEALTH_CACHE_TTL_MS = 20_000;

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly webPushSender?: WebPushSenderService,
    @Optional()
    private readonly pushDeliveryProcessor?: PushDeliveryProcessorService,
    @Optional()
    private readonly escalationService?: SystemAlertEscalationService,
    @Optional()
    private readonly outboxWorker?: NotificationOutboxWorker,
    @Optional()
    private readonly pushDeliveryWorker?: PushDeliveryWorker,
    @Optional()
    private readonly retentionWorker?: NotificationRetentionWorker,
  ) {}

  /**
   * Returns list of eligible notification categories based on Admin Role (D3 Role Matrix).
   */
  getEligibleCategories(role: Role): NotificationCategory[] {
    switch (role) {
      case Role.SUPER_ADMIN:
        return [
          NotificationCategory.APPOINTMENT,
          NotificationCategory.SECURITY,
          NotificationCategory.SYSTEM,
        ];
      case Role.ADMIN:
        return [
          NotificationCategory.APPOINTMENT,
          NotificationCategory.SECURITY,
        ];
      case Role.MANAGER:
      default:
        return [NotificationCategory.APPOINTMENT];
    }
  }

  /**
   * Builds strict Prisma filter for notifications visible to the caller, combining:
   * - Current-role category/event eligibility
   * - Recipient-specific visibility for security events directly targeting this admin
   */
  buildVisibleNotificationFilter(
    adminUserId: string,
    role: Role,
  ): Prisma.NotificationWhereInput {
    if (role === Role.SUPER_ADMIN) {
      return {
        category: {
          in: [
            NotificationCategory.APPOINTMENT,
            NotificationCategory.SECURITY,
            NotificationCategory.SYSTEM,
          ],
        },
      };
    }

    const directSecurityTargetFilter: Prisma.NotificationWhereInput = {
      category: NotificationCategory.SECURITY,
      eventType: { in: [...DIRECTLY_AFFECTED_SECURITY_EVENTS] },
      entityType: 'ADMIN_USER',
      entityId: adminUserId,
    };

    if (role === Role.ADMIN) {
      return {
        OR: [
          { category: NotificationCategory.APPOINTMENT },
          {
            category: NotificationCategory.SECURITY,
            eventType: NOTIFICATION_EVENT_TYPES.SECURITY_ACCOUNT_LOCKED,
          },
          directSecurityTargetFilter,
        ],
      };
    }

    // Role.MANAGER (and fail-safe default)
    return {
      OR: [
        { category: NotificationCategory.APPOINTMENT },
        directSecurityTargetFilter,
      ],
    };
  }

  /**
   * Evaluates whether a specific notification record is visible to the current admin,
   * matching buildVisibleNotificationFilter without revealing unauthorized existence.
   */
  isNotificationVisibleToAdmin(
    notification: {
      category: NotificationCategory;
      eventType: string;
      entityType: string | null;
      entityId: string | null;
    },
    adminUserId: string,
    role: Role,
  ): boolean {
    if (role === Role.SUPER_ADMIN) {
      return true;
    }

    if (notification.category === NotificationCategory.APPOINTMENT) {
      return true;
    }

    if (notification.category === NotificationCategory.SECURITY) {
      if (
        role === Role.ADMIN &&
        notification.eventType ===
          NOTIFICATION_EVENT_TYPES.SECURITY_ACCOUNT_LOCKED
      ) {
        return true;
      }

      return (
        isDirectlyAffectedSecurityEvent(notification.eventType) &&
        notification.entityType === 'ADMIN_USER' &&
        notification.entityId === adminUserId
      );
    }

    return false;
  }

  /**
   * Encodes a createdAt + id pair into a base64url keyset cursor.
   */
  encodeCursor(createdAt: Date, id: string): string {
    const payload: CursorPayload = {
      createdAt: createdAt.toISOString(),
      id,
    };
    return Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  }

  /**
   * Decodes and validates a base64url cursor string.
   */
  decodeCursor(cursorStr: string): { cursorDate: Date; cursorId: string } {
    try {
      if (!cursorStr || cursorStr.length > 512) {
        throw new Error('Cursor missing or exceeds max length');
      }
      const json = Buffer.from(cursorStr, 'base64url').toString('utf8');
      const parsed = JSON.parse(json) as Partial<CursorPayload> | null;
      if (
        !parsed ||
        typeof parsed.createdAt !== 'string' ||
        typeof parsed.id !== 'string'
      ) {
        throw new Error('Invalid cursor payload shape');
      }
      const cursorDate = new Date(parsed.createdAt);
      if (isNaN(cursorDate.getTime())) {
        throw new Error('Invalid cursor date');
      }
      return { cursorDate, cursorId: parsed.id };
    } catch {
      throw new BadRequestException('Invalid cursor format');
    }
  }

  /**
   * Lists notifications for the given admin restricted to their current role and direct security targets.
   */
  async listNotifications(
    adminUserId: string,
    role: Role,
    query: ListNotificationsQueryDto,
  ): Promise<PaginatedNotificationsResult> {
    if (
      query.category === NotificationCategory.SYSTEM &&
      role !== Role.SUPER_ADMIN
    ) {
      throw new ForbiddenException(
        `Role ${role} is not permitted to view category ${query.category}`,
      );
    }

    const visibilityFilter = this.buildVisibleNotificationFilter(
      adminUserId,
      role,
    );
    const limit = query.limit || 20;
    const where: Prisma.NotificationRecipientWhereInput = {
      adminUserId,
      notification: query.category
        ? { AND: [visibilityFilter, { category: query.category }] }
        : visibilityFilter,
    };

    if (query.unreadOnly) {
      where.isRead = false;
    }

    if (query.cursor) {
      const { cursorDate, cursorId } = this.decodeCursor(query.cursor);
      where.OR = [
        { createdAt: { lt: cursorDate } },
        { createdAt: cursorDate, id: { lt: cursorId } },
      ];
    }

    const rows = await this.prisma.notificationRecipient.findMany({
      where,
      take: limit + 1,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      include: {
        notification: true,
      },
    });

    const hasMore = rows.length > limit;
    const items = hasMore ? rows.slice(0, limit) : rows;

    let nextCursor: string | null = null;
    if (hasMore && items.length > 0) {
      const last = items[items.length - 1];
      nextCursor = this.encodeCursor(last.createdAt, last.id);
    }

    const mappedItems: NotificationItem[] = items.map((r) => ({
      id: r.id,
      notificationId: r.notificationId,
      eventType: r.notification.eventType,
      category: r.notification.category,
      title: r.notification.title,
      body: r.notification.body,
      entityType: r.notification.entityType,
      entityId: r.notification.entityId,
      metadata: r.notification.metadata,
      isRead: r.isRead,
      readAt: r.readAt,
      createdAt: r.createdAt,
    }));

    return {
      items: mappedItems,
      nextCursor,
      hasMore,
    };
  }

  /**
   * Returns unread notification count for an admin restricted to their current role and direct security targets.
   */
  async getUnreadCount(
    adminUserId: string,
    role: Role,
  ): Promise<{ unreadCount: number }> {
    const unreadCount = await this.prisma.notificationRecipient.count({
      where: {
        adminUserId,
        isRead: false,
        notification: this.buildVisibleNotificationFilter(adminUserId, role),
      },
    });
    return { unreadCount };
  }

  /**
   * Idempotently marks a single notification as read if owned by the admin and visible under current authorization.
   */
  async markRead(
    adminUserId: string,
    role: Role,
    notificationId: string,
  ): Promise<{ notificationId: string; isRead: boolean; readAt: Date | null }> {
    const recipient = await this.prisma.notificationRecipient.findUnique({
      where: {
        notificationId_adminUserId: {
          notificationId,
          adminUserId,
        },
      },
      include: {
        notification: {
          select: {
            category: true,
            eventType: true,
            entityType: true,
            entityId: true,
          },
        },
      },
    });

    if (
      !recipient ||
      !recipient.notification ||
      !this.isNotificationVisibleToAdmin(
        recipient.notification,
        adminUserId,
        role,
      )
    ) {
      throw new NotFoundException('Notification not found');
    }

    if (!recipient.isRead) {
      const updated = await this.prisma.notificationRecipient.update({
        where: { id: recipient.id },
        data: {
          isRead: true,
          readAt: new Date(),
        },
      });
      return {
        notificationId,
        isRead: true,
        readAt: updated.readAt,
      };
    }

    // Preserve original readAt on idempotent repeated calls
    return {
      notificationId,
      isRead: true,
      readAt: recipient.readAt,
    };
  }

  /**
   * Returns enriched, role-scoped details for a single notification so admins can inspect
   * the underlying booking, security event, or system incident without navigating away.
   */
  async getNotificationDetail(
    adminUserId: string,
    role: Role,
    notificationId: string,
  ): Promise<NotificationDetailResult> {
    const recipient = await this.prisma.notificationRecipient.findUnique({
      where: {
        notificationId_adminUserId: {
          notificationId,
          adminUserId,
        },
      },
      include: {
        notification: {
          include: {
            outbox: {
              select: {
                payload: true,
              },
            },
          },
        },
      },
    });

    if (
      !recipient ||
      !recipient.notification ||
      !this.isNotificationVisibleToAdmin(
        recipient.notification,
        adminUserId,
        role,
      )
    ) {
      throw new NotFoundException('Notification not found');
    }

    const notif = recipient.notification;
    const metadataObj =
      notif.metadata &&
      typeof notif.metadata === 'object' &&
      !Array.isArray(notif.metadata)
        ? (notif.metadata as Record<string, unknown>)
        : {};
    const outboxPayload =
      notif.outbox?.payload &&
      typeof notif.outbox.payload === 'object' &&
      !Array.isArray(notif.outbox.payload)
        ? (notif.outbox.payload as Record<string, unknown>)
        : {};

    const baseResult: NotificationDetailResult = {
      id: recipient.id,
      notificationId: recipient.notificationId,
      eventType: notif.eventType,
      category: notif.category,
      title: notif.title,
      body: notif.body,
      entityType: notif.entityType,
      entityId: notif.entityId,
      metadata: notif.metadata,
      isRead: recipient.isRead,
      readAt: recipient.readAt,
      createdAt: recipient.createdAt,
    };

    if (notif.category === NotificationCategory.APPOINTMENT) {
      const appointmentId =
        notif.entityId ||
        (typeof metadataObj.appointmentId === 'string'
          ? metadataObj.appointmentId
          : null);

      if (
        appointmentId &&
        UUID_REGEX.test(appointmentId) &&
        this.prisma.appointment?.findUnique
      ) {
        const appt = await this.prisma.appointment.findUnique({
          where: { id: appointmentId },
          select: {
            id: true,
            customerName: true,
            customerPhone: true,
            notes: true,
            partySize: true,
            startAt: true,
            endAt: true,
            status: true,
            source: true,
            checkedInAt: true,
            customer: { select: { email: true } },
            guests: {
              orderBy: { guestIndex: 'asc' },
              select: {
                guestIndex: true,
                totalDuration: true,
                totalPrice: true,
                services: {
                  orderBy: { orderIndex: 'asc' },
                  select: {
                    serviceNameSnapshot: true,
                    priceSnapshot: true,
                    durationSnapshot: true,
                    service: {
                      select: {
                        name: true,
                        variantName: true,
                        category: { select: { name: true } },
                      },
                    },
                  },
                },
              },
            },
          },
        });

        if (appt) {
          const mappedGuests = appt.guests.map((g) => {
            const hasServices =
              Array.isArray(g.services) && g.services.length > 0;
            const guestServiceDuration = hasServices
              ? g.services.reduce(
                  (sum, s) => sum + (s.durationSnapshot || 0),
                  0,
                )
              : g.totalDuration || 0;
            const guestBufferMinutes = hasServices
              ? Math.max(0, (g.totalDuration || 0) - guestServiceDuration)
              : 0;
            return {
              guestIndex: g.guestIndex,
              totalDuration: g.totalDuration,
              serviceDuration: guestServiceDuration,
              bufferMinutes: guestBufferMinutes,
              totalPrice: Number(g.totalPrice || 0).toFixed(2),
              services: g.services.map((s) => {
                const rel = (
                  s as typeof s & {
                    service?: {
                      name?: string;
                      variantName?: string | null;
                      category?: { name: string } | null;
                    } | null;
                  }
                ).service;
                return {
                  serviceName: rel?.name ?? s.serviceNameSnapshot,
                  variantName: rel?.variantName ?? null,
                  categoryName: rel?.category?.name ?? null,
                  price: Number(s.priceSnapshot || 0).toFixed(2),
                  duration: s.durationSnapshot,
                };
              }),
            };
          });

          const totalDuration = mappedGuests.reduce(
            (max, g) => Math.max(max, g.totalDuration || 0),
            0,
          );
          const serviceDuration = mappedGuests.reduce(
            (max, g) => Math.max(max, g.serviceDuration || 0),
            0,
          );
          const bufferMinutes = Math.max(0, totalDuration - serviceDuration);
          const totalPriceNum = appt.guests.reduce(
            (sum, g) => sum + Number(g.totalPrice || 0),
            0,
          );
          baseResult.appointment = {
            id: appt.id,
            customerName: appt.customerName,
            customerPhone: appt.customerPhone,
            customerEmail: appt.customer?.email ?? null,
            status: appt.status,
            source: appt.source,
            partySize: appt.partySize,
            startAt: appt.startAt,
            endAt: appt.endAt,
            checkedInAt: appt.checkedInAt,
            notes: appt.notes ?? null,
            totalDuration,
            serviceDuration,
            bufferMinutes,
            totalPrice: totalPriceNum.toFixed(2),
            guests: mappedGuests,
          };
        } else {
          baseResult.appointment = null;
        }
      } else {
        baseResult.appointment = null;
      }
    } else if (notif.category === NotificationCategory.SECURITY) {
      const targetId =
        notif.entityId ||
        (typeof metadataObj.targetAdminUserId === 'string'
          ? metadataObj.targetAdminUserId
          : typeof metadataObj.adminUserId === 'string'
            ? metadataObj.adminUserId
            : null);

      const adminUser =
        targetId &&
        UUID_REGEX.test(targetId) &&
        this.prisma.adminUser?.findUnique
          ? await this.prisma.adminUser.findUnique({
              where: { id: targetId },
              select: {
                id: true,
                email: true,
                role: true,
                isActive: true,
                failedLoginAttempts: true,
                lockedUntil: true,
                lastLoginAt: true,
              },
            })
          : null;

      baseResult.security = {
        adminUserId: adminUser?.id ?? targetId,
        email:
          adminUser?.email ??
          (typeof outboxPayload.targetAdminEmail === 'string'
            ? outboxPayload.targetAdminEmail
            : typeof outboxPayload.adminEmail === 'string'
              ? outboxPayload.adminEmail
              : null),
        currentRole: adminUser?.role ?? null,
        isActive: adminUser?.isActive ?? null,
        failedLoginAttempts:
          adminUser?.failedLoginAttempts ??
          (typeof outboxPayload.failedAttempts === 'number'
            ? outboxPayload.failedAttempts
            : null),
        lockedUntil:
          adminUser?.lockedUntil ??
          (typeof outboxPayload.lockedUntil === 'string'
            ? outboxPayload.lockedUntil
            : null),
        lastLoginAt: adminUser?.lastLoginAt ?? null,
        previousRole:
          typeof outboxPayload.previousRole === 'string'
            ? outboxPayload.previousRole
            : null,
        newRole:
          typeof outboxPayload.newRole === 'string'
            ? outboxPayload.newRole
            : null,
        occurredAt:
          typeof outboxPayload.occurredAt === 'string'
            ? outboxPayload.occurredAt
            : null,
      };
    } else if (notif.category === NotificationCategory.SYSTEM) {
      const runIdRaw =
        outboxPayload.backupRunId ??
        outboxPayload.verifyRunId ??
        metadataObj.backupRunId ??
        metadataObj.verifyRunId ??
        null;
      const rawReason =
        outboxPayload.reason ?? outboxPayload.errorSummary ?? null;
      const safeReason =
        typeof rawReason === 'string' && rawReason.trim()
          ? redactSensitiveString(rawReason, 1000)
          : null;

      const rawDetails = outboxPayload.details;
      let safeDetails: Record<string, string | number | boolean | null> | null =
        null;
      if (
        rawDetails &&
        typeof rawDetails === 'object' &&
        !Array.isArray(rawDetails)
      ) {
        const sanitizedEntries: Record<
          string,
          string | number | boolean | null
        > = {};
        for (const [key, val] of Object.entries(
          rawDetails as Record<string, unknown>,
        )) {
          if (/(secret|password|token|cookie|auth|p256dh|vapid)/i.test(key)) {
            continue;
          }
          if (
            val === null ||
            typeof val === 'number' ||
            typeof val === 'boolean'
          ) {
            sanitizedEntries[key] = val;
          } else if (typeof val === 'string') {
            sanitizedEntries[key] = redactSensitiveString(val, 300);
          } else {
            sanitizedEntries[key] = redactSensitiveString(
              JSON.stringify(val),
              300,
            );
          }
        }
        if (Object.keys(sanitizedEntries).length > 0) {
          safeDetails = sanitizedEntries;
        }
      }

      baseResult.system = {
        runId: typeof runIdRaw === 'string' ? runIdRaw : null,
        reason: safeReason,
        occurredAt:
          typeof outboxPayload.occurredAt === 'string'
            ? outboxPayload.occurredAt
            : null,
        details: safeDetails,
      };
    }

    return baseResult;
  }

  /**
   * Marks all unread notifications as read for the admin within categories/direct-targets permitted to their current role.
   */
  async markAllRead(
    adminUserId: string,
    role: Role,
    dto?: MarkAllReadDto,
  ): Promise<{ updatedCount: number }> {
    if (
      dto?.category === NotificationCategory.SYSTEM &&
      role !== Role.SUPER_ADMIN
    ) {
      throw new ForbiddenException(
        `Role ${role} is not permitted to update category ${dto.category}`,
      );
    }

    const visibilityFilter = this.buildVisibleNotificationFilter(
      adminUserId,
      role,
    );
    const where: Prisma.NotificationRecipientWhereInput = {
      adminUserId,
      isRead: false,
      notification: dto?.category
        ? { AND: [visibilityFilter, { category: dto.category }] }
        : visibilityFilter,
    };

    const result = await this.prisma.notificationRecipient.updateMany({
      where,
      data: {
        isRead: true,
        readAt: new Date(),
      },
    });

    return { updatedCount: result.count };
  }

  /**
   * Gets category preferences for the admin according to their role.
   * Default opt-out is inAppEnabled=true, pushEnabled=true.
   */
  async getPreferences(
    adminUserId: string,
    role: Role,
  ): Promise<{ preferences: CategoryPreference[] }> {
    const eligible = this.getEligibleCategories(role);
    const existing = await this.prisma.notificationPreference.findMany({
      where: {
        adminUserId,
        category: { in: eligible },
      },
    });

    const prefMap = new Map(existing.map((p) => [p.category, p]));

    const preferences: CategoryPreference[] = eligible.map((cat) => {
      const found = prefMap.get(cat);
      return {
        category: cat,
        inAppEnabled: found ? found.inAppEnabled : true,
        pushEnabled: found ? found.pushEnabled : true,
        quietHoursStart: found?.quietHoursStart ?? null,
        quietHoursEnd: found?.quietHoursEnd ?? null,
      };
    });

    return { preferences };
  }

  /**
   * Updates category preferences for the admin with role-based permission validation.
   */
  async updatePreferences(
    adminUserId: string,
    role: Role,
    dto: UpdatePreferencesDto,
  ): Promise<{ preferences: CategoryPreference[] }> {
    const eligible = this.getEligibleCategories(role);
    const eligibleSet = new Set<string>(eligible);

    // Validate duplicate categories
    const seen = new Set<string>();
    for (const item of dto.preferences) {
      if (seen.has(item.category)) {
        throw new BadRequestException(
          `Duplicate category in preferences: ${item.category}`,
        );
      }
      seen.add(item.category);

      // Validate role authorization
      if (!eligibleSet.has(item.category)) {
        throw new ForbiddenException(
          `Role ${role} is not permitted to configure category ${item.category}`,
        );
      }

      // P0-1(a): Category SYSTEM cannot be disabled (silenced) for push or in-app
      if (
        item.category === NotificationCategory.SYSTEM &&
        (!item.inAppEnabled || !item.pushEnabled)
      ) {
        throw new BadRequestException(
          'System & Backup failure alerts (category SYSTEM) cannot be disabled. Both In-App and Push must remain enabled for system integrity.',
        );
      }
    }

    // Atomic upsert
    await this.prisma.$transaction(async (tx) => {
      for (const item of dto.preferences) {
        await tx.notificationPreference.upsert({
          where: {
            adminUserId_category: {
              adminUserId,
              category: item.category,
            },
          },
          create: {
            adminUserId,
            category: item.category,
            inAppEnabled: item.inAppEnabled,
            pushEnabled: item.pushEnabled,
            quietHoursStart: item.quietHoursStart ?? null,
            quietHoursEnd: item.quietHoursEnd ?? null,
          },
          update: {
            inAppEnabled: item.inAppEnabled,
            pushEnabled: item.pushEnabled,
            quietHoursStart: item.quietHoursStart ?? null,
            quietHoursEnd: item.quietHoursEnd ?? null,
          },
        });
      }
    });

    return this.getPreferences(adminUserId, role);
  }

  /**
   * Resets the health check in-memory cache (primarily for tests).
   */
  resetHealthCache(): void {
    this.healthCache = null;
  }

  /**
   * Public lightweight health check for uptime monitors (P1-4).
   * Returns 200 OK or throws 503 Service Unavailable if queues are backed up or VAPID is broken.
   * Protected by a 20,000ms in-memory TTL cache to safeguard Prisma connection pool under traffic bursts (R10.1).
   */
  async getPublicNotificationHealth(
    forceFresh = false,
  ): Promise<{ status: string; timestamp: string }> {
    const nowMs = Date.now();
    if (!forceFresh && this.healthCache && this.healthCache.expiresAt > nowMs) {
      if (this.healthCache.error) {
        throw this.healthCache.error instanceof Error
          ? this.healthCache.error
          : new Error('Notification health check unavailable');
      }
      return this.healthCache.result!;
    }

    try {
      const now = new Date();
      const fiveMinutesAgo = new Date(now.getTime() - 5 * 60 * 1000);
      const oneHourAgo = new Date(now.getTime() - 60 * 60 * 1000);

      // 1. Check oldest PENDING Outbox
      const oldestPendingOutbox =
        await this.prisma.notificationOutbox.findFirst({
          where: { status: OutboxStatus.PENDING },
          orderBy: { createdAt: 'asc' },
          select: { createdAt: true },
        });

      if (
        oldestPendingOutbox &&
        oldestPendingOutbox.createdAt < fiveMinutesAgo
      ) {
        throw new ServiceUnavailableException(
          'Oldest pending outbox record exceeds 5 minutes',
        );
      }

      // 2. Check oldest PENDING PushDelivery
      const oldestPendingDelivery = await this.prisma.pushDelivery.findFirst({
        where: { status: PushDeliveryStatus.PENDING },
        orderBy: { createdAt: 'asc' },
        select: { createdAt: true },
      });

      if (
        oldestPendingDelivery &&
        oldestPendingDelivery.createdAt < fiveMinutesAgo
      ) {
        throw new ServiceUnavailableException(
          'Oldest pending push delivery exceeds 5 minutes',
        );
      }

      // 3. Check Outbox FAILED in the last 1 hour
      const failedOutboxCount = await this.prisma.notificationOutbox.count({
        where: {
          status: OutboxStatus.FAILED,
          failedAt: { gte: oneHourAgo },
        },
      });

      if (failedOutboxCount > 0) {
        throw new ServiceUnavailableException(
          `There are ${failedOutboxCount} failed outbox records in the last hour`,
        );
      }

      // 4. Check VAPID configuration
      if (this.webPushSender && !this.webPushSender.isConfigured()) {
        throw new ServiceUnavailableException(
          'Web Push VAPID credentials are not configured',
        );
      }

      // 5. Check persistent VAPID error status in DB: inspect recent PushDelivery records with status = 'FAILED' and responseStatusCode 401/403 (R6)
      const recentVapidAuthFailure = await this.prisma.pushDelivery.findFirst({
        where: {
          status: PushDeliveryStatus.FAILED,
          updatedAt: { gte: oneHourAgo },
          OR: [
            { responseStatusCode: { in: [401, 403] } },
            { lastError: { contains: '401' } },
            { lastError: { contains: '403' } },
          ],
        },
        orderBy: { updatedAt: 'desc' },
      });

      if (recentVapidAuthFailure) {
        // Auto-recovery / anti-stick check: if a newer delivery succeeded (ACCEPTED), VAPID auth has recovered
        const newerAccepted = await this.prisma.pushDelivery.findFirst({
          where: {
            status: PushDeliveryStatus.ACCEPTED,
            acceptedAt: { gt: recentVapidAuthFailure.updatedAt },
          },
        });

        if (!newerAccepted) {
          throw new ServiceUnavailableException(
            'Recent permanent VAPID auth failure detected (HTTP 401/403)',
          );
        }
      }

      // 6. Check in-memory VAPID auth errors if worker is running
      if (
        this.pushDeliveryProcessor &&
        this.pushDeliveryProcessor.getConsecutiveVapidAuthErrors() >= 3
      ) {
        throw new ServiceUnavailableException(
          'Push delivery processor reports consecutive VAPID auth failures',
        );
      }

      // 7. Check SMTP configured (R6)
      if (
        this.escalationService &&
        !this.escalationService.isSmtpConfigured()
      ) {
        throw new ServiceUnavailableException(
          'Emergency alert SMTP transport is not configured',
        );
      }

      const result = {
        status: 'ok',
        timestamp: now.toISOString(),
      };
      this.healthCache = {
        expiresAt: nowMs + this.HEALTH_CACHE_TTL_MS,
        result,
      };
      return result;
    } catch (err) {
      this.healthCache = {
        expiresAt: nowMs + this.HEALTH_CACHE_TTL_MS,
        error: err,
      };
      throw err;
    }
  }

  /**
   * Detailed system health statistics for SUPER_ADMIN (P1-4).
   */
  async getSystemHealth(): Promise<Record<string, unknown>> {
    const now = new Date();
    const [
      outboxStats,
      deliveryStats,
      oldestOutbox,
      oldestDelivery,
      failedOutbox1h,
    ] = await Promise.all([
      this.prisma.notificationOutbox.groupBy({
        by: ['status'],
        _count: { id: true },
      }),
      this.prisma.pushDelivery.groupBy({
        by: ['status'],
        _count: { id: true },
      }),
      this.prisma.notificationOutbox.findFirst({
        where: { status: OutboxStatus.PENDING },
        orderBy: { createdAt: 'asc' },
        select: { createdAt: true },
      }),
      this.prisma.pushDelivery.findFirst({
        where: { status: PushDeliveryStatus.PENDING },
        orderBy: { createdAt: 'asc' },
        select: { createdAt: true },
      }),
      this.prisma.notificationOutbox.count({
        where: {
          status: OutboxStatus.FAILED,
          failedAt: { gte: new Date(now.getTime() - 60 * 60 * 1000) },
        },
      }),
    ]);

    const outboxCounts = Object.fromEntries(
      outboxStats.map((s) => [s.status, s._count.id]),
    );
    const deliveryCounts = Object.fromEntries(
      deliveryStats.map((s) => [s.status, s._count.id]),
    );

    const oldestOutboxAgeSec = oldestOutbox
      ? Math.floor((now.getTime() - oldestOutbox.createdAt.getTime()) / 1000)
      : null;
    const oldestDeliveryAgeSec = oldestDelivery
      ? Math.floor((now.getTime() - oldestDelivery.createdAt.getTime()) / 1000)
      : null;

    return {
      status: 'ok',
      timestamp: now.toISOString(),
      workers: {
        outbox: this.outboxWorker?.getWorkerStatus() ?? null,
        push: this.pushDeliveryWorker?.getWorkerStatus() ?? null,
        retention: this.retentionWorker?.getWorkerStatus() ?? null,
      },
      vapid: {
        configured: this.webPushSender
          ? this.webPushSender.isConfigured()
          : false,
        hasPublicKey: Boolean(this.webPushSender?.getPublicKey()),
        consecutiveAuthErrors:
          this.pushDeliveryProcessor?.getConsecutiveVapidAuthErrors() ?? 0,
      },
      queues: {
        outbox: outboxCounts,
        deliveries: deliveryCounts,
      },
      latencies: {
        oldestPendingOutboxAgeSeconds: oldestOutboxAgeSec,
        oldestPendingDeliveryAgeSeconds: oldestDeliveryAgeSec,
      },
      alerts: {
        failedOutboxLastHour: failedOutbox1h,
      },
    };
  }

  /**
   * Replays a FAILED outbox item by resetting status to PENDING (P1-4).
   */
  async replayFailedOutbox(outboxId: string): Promise<NotificationOutbox> {
    const item = await this.prisma.notificationOutbox.findUnique({
      where: { id: outboxId },
    });

    if (!item) {
      throw new NotFoundException('Notification outbox record not found');
    }

    if (item.status !== OutboxStatus.FAILED) {
      throw new BadRequestException(
        `Cannot replay outbox item with status "${item.status}". Only FAILED items can be replayed.`,
      );
    }

    return this.prisma.notificationOutbox.update({
      where: { id: outboxId },
      data: {
        status: OutboxStatus.PENDING,
        retryCount: 0,
        lastError: null,
        failedAt: null,
        scheduledAt: new Date(),
        claimedAt: null,
        claimExpiresAt: null,
      },
    });
  }
}
