import { Injectable, Logger } from '@nestjs/common';
import {
  Prisma,
  Role,
  NotificationCategory,
  SubscriptionStatus,
} from '@prisma/client';
import {
  NOTIFICATION_EVENT_TYPES,
  isDirectlyAffectedSecurityEvent,
} from '../contracts/notification-events';
import { PrismaService } from '../../prisma/prisma.service';

export function isWithinQuietHours(
  startStr?: string | null,
  endStr?: string | null,
  timeZone: string = process.env.SALON_TIMEZONE || 'America/New_York',
  now: Date = new Date(),
): boolean {
  if (!startStr || !endStr) return false;
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hour: 'numeric',
      minute: 'numeric',
      hour12: false,
    }).formatToParts(now);

    const hour = parseInt(
      parts.find((p) => p.type === 'hour')?.value || '0',
      10,
    );
    const minute = parseInt(
      parts.find((p) => p.type === 'minute')?.value || '0',
      10,
    );
    const currentMinutes = hour * 60 + minute;

    const [startH, startM] = startStr.split(':').map((v) => parseInt(v, 10));
    const [endH, endM] = endStr.split(':').map((v) => parseInt(v, 10));
    const startMinutes = startH * 60 + startM;
    const endMinutes = endH * 60 + endM;

    if (startMinutes <= endMinutes) {
      return currentMinutes >= startMinutes && currentMinutes < endMinutes;
    } else {
      // Midnight crossing (e.g. 22:00 to 08:00)
      return currentMinutes >= startMinutes || currentMinutes < endMinutes;
    }
  } catch {
    return false;
  }
}

export interface ResolvedRecipients {
  inAppRecipientAdminIds: string[];
  targetPushSubscriptionIds: string[];
}

@Injectable()
export class NotificationRecipientResolverService {
  private readonly logger = new Logger(
    NotificationRecipientResolverService.name,
  );

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Resolves target in-app admin recipients and push subscriptions for an event
   * following Role Recipient Matrix (D3), directly affected security target inclusion,
   * Active & Unlocked filters, NotificationPreferences, Actor Self-Notification
   * suppression (Option 3), and multi-device subscription resolution.
   */
  async resolveRecipients(
    db: Prisma.TransactionClient | PrismaService,
    eventType: string,
    category: NotificationCategory,
    actorAdminId: string | null,
    targetAdminUserId: string | null = null,
  ): Promise<ResolvedRecipients> {
    const allowedRoles = this.getAllowedRoles(eventType);
    const now = new Date();

    // 1. Query candidate active & unlocked admins matching the role matrix
    const roleEligibleAdmins = await db.adminUser.findMany({
      where: {
        role: { in: allowedRoles },
        isActive: true,
        OR: [{ lockedUntil: null }, { lockedUntil: { lte: now } }],
      },
      select: {
        id: true,
        email: true,
        role: true,
        isActive: true,
        lockedUntil: true,
      },
    });

    type CandidateAdmin = {
      id: string;
      email: string;
      role: Role;
      isActive?: boolean;
      lockedUntil?: Date | null;
      isDirectSecurityTarget?: boolean;
    };

    const candidateMap = new Map<string, CandidateAdmin>();
    for (const admin of roleEligibleAdmins) {
      candidateMap.set(admin.id, { ...admin, isDirectSecurityTarget: false });
    }

    // 1b. Pre-Phase H: Include directly affected admin for account security events
    // regardless of current role, inactive status, or lockout state (without duplicate).
    const normalizedTargetId =
      typeof targetAdminUserId === 'string' &&
      targetAdminUserId.trim().length > 0
        ? targetAdminUserId.trim()
        : null;

    if (normalizedTargetId && isDirectlyAffectedSecurityEvent(eventType)) {
      const existing = candidateMap.get(normalizedTargetId);
      if (existing) {
        existing.isDirectSecurityTarget = true;
      } else if (typeof db.adminUser?.findUnique === 'function') {
        const targetAdmin = await db.adminUser.findUnique({
          where: { id: normalizedTargetId },
          select: {
            id: true,
            email: true,
            role: true,
            isActive: true,
            lockedUntil: true,
          },
        });
        if (targetAdmin) {
          candidateMap.set(targetAdmin.id, {
            ...targetAdmin,
            isDirectSecurityTarget: true,
          });
        }
      }
    }

    const candidateAdmins = Array.from(candidateMap.values());

    if (candidateAdmins.length === 0) {
      return {
        inAppRecipientAdminIds: [],
        targetPushSubscriptionIds: [],
      };
    }

    const candidateAdminIds = candidateAdmins.map((a) => a.id);

    // 2. Query preferences for this category
    const preferences = await db.notificationPreference.findMany({
      where: {
        adminUserId: { in: candidateAdminIds },
        category,
      },
    });

    const prefMap = new Map<
      string,
      {
        inAppEnabled: boolean;
        pushEnabled: boolean;
        quietHoursStart?: string | null;
        quietHoursEnd?: string | null;
      }
    >();
    for (const pref of preferences) {
      const prefWithQuietHours = pref as typeof pref & {
        quietHoursStart?: string | null;
        quietHoursEnd?: string | null;
      };
      prefMap.set(pref.adminUserId, {
        inAppEnabled: pref.inAppEnabled,
        pushEnabled: pref.pushEnabled,
        quietHoursStart: prefWithQuietHours.quietHoursStart,
        quietHoursEnd: prefWithQuietHours.quietHoursEnd,
      });
    }

    // 3. Filter admins by in-app and push preference, quiet hours & Actor Self-Notification (Option 3)
    const inAppRecipientAdminIds: string[] = [];
    const pushEligibleAdminIds: string[] = [];

    for (const admin of candidateAdmins) {
      const userPref = prefMap.get(admin.id);
      // Default opt-out is true/true when no preference record exists
      let inAppEnabled = userPref ? userPref.inAppEnabled : true;
      let pushEnabled = userPref ? userPref.pushEnabled : true;

      // P0-1a & R2: Category SYSTEM is strictly mandatory; force inApp and push true regardless of legacy DB records
      if (category === NotificationCategory.SYSTEM) {
        inAppEnabled = true;
        pushEnabled = true;
      } else if (admin.isDirectSecurityTarget) {
        // Pre-Phase H: Directly affected target always gets In-App notification history
        inAppEnabled = true;
      }

      // In-App recipient decision
      if (inAppEnabled) {
        inAppRecipientAdminIds.push(admin.id);
      }

      // Push recipient decision (Actor Option 3 & Quiet Hours):
      // Never send push to actor, inactive accounts, or currently locked accounts.
      // APPOINTMENT push notifications during quiet hours are suppressed. SECURITY & SYSTEM bypass quiet hours.
      const isActor = actorAdminId !== null && admin.id === actorAdminId;
      const isAccountActiveAndUnlocked =
        admin.isActive !== false &&
        (!admin.lockedUntil || admin.lockedUntil.getTime() <= now.getTime());
      let pushSuppressedByQuietHours = false;
      if (
        category === NotificationCategory.APPOINTMENT &&
        userPref?.quietHoursStart &&
        userPref?.quietHoursEnd
      ) {
        pushSuppressedByQuietHours = isWithinQuietHours(
          userPref.quietHoursStart,
          userPref.quietHoursEnd,
        );
      }

      if (
        pushEnabled &&
        !isActor &&
        isAccountActiveAndUnlocked &&
        !pushSuppressedByQuietHours
      ) {
        pushEligibleAdminIds.push(admin.id);
      }
    }

    // 4. Resolve active push subscriptions for push-eligible admins across multiple devices
    let targetPushSubscriptionIds: string[] = [];
    if (pushEligibleAdminIds.length > 0) {
      const subscriptions = await db.pushSubscription.findMany({
        where: {
          adminUserId: { in: pushEligibleAdminIds },
          status: SubscriptionStatus.ACTIVE,
        },
        select: {
          id: true,
        },
      });
      targetPushSubscriptionIds = subscriptions.map((s) => s.id);
    }

    return {
      inAppRecipientAdminIds,
      targetPushSubscriptionIds,
    };
  }

  /**
   * Returns the allowed roles based on Role Recipient Matrix (D3 — OWNER APPROVED)
   */
  getAllowedRoles(eventType: string): Role[] {
    switch (eventType) {
      case NOTIFICATION_EVENT_TYPES.APPOINTMENT_CREATED:
      case NOTIFICATION_EVENT_TYPES.APPOINTMENT_ADMIN_CREATED:
      case NOTIFICATION_EVENT_TYPES.APPOINTMENT_CONFIRMED:
      case NOTIFICATION_EVENT_TYPES.APPOINTMENT_CANCELLED:
        return [Role.SUPER_ADMIN, Role.ADMIN, Role.MANAGER];

      case NOTIFICATION_EVENT_TYPES.SECURITY_ACCOUNT_LOCKED:
        return [Role.SUPER_ADMIN, Role.ADMIN];

      case NOTIFICATION_EVENT_TYPES.SECURITY_ADMIN_ROLE_CHANGED:
      case NOTIFICATION_EVENT_TYPES.SECURITY_ADMIN_DEACTIVATED:
      case NOTIFICATION_EVENT_TYPES.SYSTEM_BACKUP_FAILED:
      case NOTIFICATION_EVENT_TYPES.SYSTEM_BACKUP_VERIFY_FAILED:
        return [Role.SUPER_ADMIN];

      default:
        // Unknown events fallback to SUPER_ADMIN only for safety
        this.logger.warn(
          `Unknown eventType "${eventType}" in Role Matrix. Defaulting to SUPER_ADMIN only.`,
        );
        return [Role.SUPER_ADMIN];
    }
  }
}
