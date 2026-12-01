import { Logger } from '@nestjs/common';
import { Role } from '@prisma/client';
import type { OperationalEventBus } from './operational-event-bus';

export const SSE_LIMITS = {
  MAX_CONNECTIONS_PER_ADMIN: 5,
  MAX_GLOBAL_CONNECTIONS: 50,
  HEARTBEAT_INTERVAL_MS: 20_000,
  SESSION_REVALIDATION_INTERVAL_MS: 60_000,
} as const;

export const ALLOWED_SSE_ROLES: readonly Role[] = [
  Role.SUPER_ADMIN,
  Role.ADMIN,
  Role.MANAGER,
];

export type CheckInOrigin = 'KIOSK' | 'ADMIN';

export type BookingSource = 'ONLINE';

export type OperationalEventType =
  | 'SYSTEM_PING'
  | 'CHECK_IN_COMPLETED'
  | 'BOOKING_CREATED'
  | 'NOTIFICATION_UNREAD_CHANGED';

export interface SystemPingEvent {
  eventId: string;
  eventType: 'SYSTEM_PING';
  occurredAt: string;
}

export interface CheckInCompletedEvent {
  eventId: string;
  eventType: 'CHECK_IN_COMPLETED';
  occurredAt: string;
  appointmentId: string;
  origin: CheckInOrigin;
}

export interface BookingCreatedEvent {
  eventId: string;
  eventType: 'BOOKING_CREATED';
  occurredAt: string;
  appointmentId: string;
  source: BookingSource;
}

export interface NotificationUnreadChangedEvent {
  eventId: string;
  eventType: 'NOTIFICATION_UNREAD_CHANGED';
  occurredAt: string;
  recipientAdminIds: readonly string[];
}

export type OperationalEvent =
  | SystemPingEvent
  | CheckInCompletedEvent
  | BookingCreatedEvent
  | NotificationUnreadChangedEvent;

export interface SseFrameEvent {
  id?: string;
  type?: string;
  data: Record<string, unknown>;
}

export function buildCheckInCompletedEventId(
  appointmentId: string,
  checkedInAt: Date,
): string {
  return `checkin:${appointmentId}:${checkedInAt.toISOString()}`;
}

export function buildBookingCreatedEventId(appointmentId: string): string {
  return `booking:${appointmentId}`;
}

export function buildNotificationUnreadEventId(notificationId: string): string {
  return `notif:${notificationId}`;
}

export function emitCheckInCompletedSafe(
  eventBus: OperationalEventBus,
  logger: Logger,
  params: {
    appointmentId: string;
    checkedInAt: Date;
    origin: CheckInOrigin;
  },
): void {
  try {
    eventBus.publish({
      eventId: buildCheckInCompletedEventId(
        params.appointmentId,
        params.checkedInAt,
      ),
      eventType: 'CHECK_IN_COMPLETED',
      occurredAt: params.checkedInAt.toISOString(),
      appointmentId: params.appointmentId,
      origin: params.origin,
    });
  } catch (err) {
    logger.error(
      `Failed to publish CHECK_IN_COMPLETED for appointment ${params.appointmentId} (origin=${params.origin})`,
      err instanceof Error ? err.stack : String(err),
    );
  }
}

export function emitBookingCreatedSafe(
  eventBus: OperationalEventBus,
  logger: Logger,
  params: {
    appointmentId: string;
    createdAt: Date;
  },
): void {
  try {
    eventBus.publish({
      eventId: buildBookingCreatedEventId(params.appointmentId),
      eventType: 'BOOKING_CREATED',
      occurredAt: params.createdAt.toISOString(),
      appointmentId: params.appointmentId,
      source: 'ONLINE',
    });
  } catch (err) {
    logger.error(
      `Failed to publish BOOKING_CREATED for appointment ${params.appointmentId}`,
      err instanceof Error ? err.stack : String(err),
    );
  }
}

export function emitNotificationUnreadChangedSafe(
  eventBus: OperationalEventBus,
  logger: Logger,
  params: {
    notificationId: string;
    createdAt: Date;
    recipientAdminIds: readonly string[];
  },
): void {
  const uniqueRecipientIds = Array.from(
    new Set(
      params.recipientAdminIds.filter(
        (id) => typeof id === 'string' && id.length > 0,
      ),
    ),
  );
  if (uniqueRecipientIds.length === 0) {
    return;
  }

  try {
    eventBus.publish({
      eventId: buildNotificationUnreadEventId(params.notificationId),
      eventType: 'NOTIFICATION_UNREAD_CHANGED',
      occurredAt: params.createdAt.toISOString(),
      recipientAdminIds: uniqueRecipientIds,
    });
  } catch (err) {
    logger.error(
      `Failed to publish NOTIFICATION_UNREAD_CHANGED for notification ${params.notificationId}`,
      err instanceof Error ? err.stack : String(err),
    );
  }
}
