import {
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Logger,
  MessageEvent,
  OnModuleDestroy,
  Optional,
} from '@nestjs/common';
import * as crypto from 'crypto';
import { concat, finalize, Observable, of, Subject } from 'rxjs';
import { PrismaService } from '../prisma/prisma.service';
import {
  OPERATIONAL_EVENT_BUS,
  type OperationalEventBus,
} from './operational-event-bus';
import {
  ALLOWED_SSE_ROLES,
  SSE_LIMITS,
  type OperationalEvent,
} from './operational-events.types';

export interface RegisterSseConnectionInput {
  adminUserId: string;
  sessionId: string;
}

export interface RegisteredSseConnection {
  connectionId: string;
  stream$: Observable<MessageEvent>;
  cleanup: () => void;
}

interface SseConnectionEntry {
  connectionId: string;
  adminUserId: string;
  sessionId: string;
  connectedAt: Date;
  subject: Subject<MessageEvent>;
  closed: boolean;
}

@Injectable()
export class SseConnectionRegistry implements OnModuleDestroy {
  private readonly logger = new Logger(SseConnectionRegistry.name);

  private readonly connections = new Map<string, SseConnectionEntry>();
  private readonly bySessionId = new Map<string, Set<SseConnectionEntry>>();
  private readonly byAdminId = new Map<string, Set<SseConnectionEntry>>();

  private heartbeatTimer: NodeJS.Timeout | null = null;
  private revalidationTimer: NodeJS.Timeout | null = null;
  private busUnsubscribe: (() => void) | null = null;
  private isRevalidating = false;

  constructor(
    @Optional() private readonly prisma?: PrismaService,
    @Optional()
    @Inject(OPERATIONAL_EVENT_BUS)
    private readonly eventBus?: OperationalEventBus,
  ) {
    if (this.eventBus) {
      this.busUnsubscribe = this.eventBus.subscribe((event) => {
        this.broadcastOperationalEvent(event);
      });
    }
  }

  register(input: RegisterSseConnectionInput): RegisteredSseConnection {
    if (this.connections.size >= SSE_LIMITS.MAX_GLOBAL_CONNECTIONS) {
      throw new HttpException(
        'Too many active realtime connections',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const adminConnections = this.byAdminId.get(input.adminUserId);
    if (
      adminConnections &&
      adminConnections.size >= SSE_LIMITS.MAX_CONNECTIONS_PER_ADMIN
    ) {
      throw new HttpException(
        'Too many active realtime connections for this admin',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const connectionId = crypto.randomUUID();
    const subject = new Subject<MessageEvent>();
    const entry: SseConnectionEntry = {
      connectionId,
      adminUserId: input.adminUserId,
      sessionId: input.sessionId,
      connectedAt: new Date(),
      subject,
      closed: false,
    };

    this.connections.set(connectionId, entry);

    let sessionSet = this.bySessionId.get(input.sessionId);
    if (!sessionSet) {
      sessionSet = new Set();
      this.bySessionId.set(input.sessionId, sessionSet);
    }
    sessionSet.add(entry);

    let adminSet = this.byAdminId.get(input.adminUserId);
    if (!adminSet) {
      adminSet = new Set();
      this.byAdminId.set(input.adminUserId, adminSet);
    }
    adminSet.add(entry);

    this.ensureTimersStarted();

    const stream$ = concat(
      of<MessageEvent>({
        type: 'connected',
        data: {
          connectedAt: entry.connectedAt.toISOString(),
        },
      }),
      subject.asObservable(),
    ).pipe(
      finalize(() => {
        this.unregister(connectionId);
      }),
    );

    return {
      connectionId,
      stream$,
      cleanup: () => this.unregister(connectionId),
    };
  }

  unregister(connectionId: string): void {
    const entry = this.connections.get(connectionId);
    if (!entry) return;

    this.connections.delete(connectionId);

    const sessionSet = this.bySessionId.get(entry.sessionId);
    if (sessionSet) {
      sessionSet.delete(entry);
      if (sessionSet.size === 0) {
        this.bySessionId.delete(entry.sessionId);
      }
    }

    const adminSet = this.byAdminId.get(entry.adminUserId);
    if (adminSet) {
      adminSet.delete(entry);
      if (adminSet.size === 0) {
        this.byAdminId.delete(entry.adminUserId);
      }
    }

    if (!entry.closed) {
      entry.closed = true;
      entry.subject.complete();
    }

    if (this.connections.size === 0) {
      this.stopTimers();
    }
  }

  closeBySessionId(sessionId: string, reason = 'session_revoked'): number {
    const entries = this.bySessionId.get(sessionId);
    if (!entries || entries.size === 0) return 0;

    const snapshot = Array.from(entries);
    for (const entry of snapshot) {
      this.closeEntry(entry, reason);
    }
    return snapshot.length;
  }

  closeByAdminId(adminUserId: string, reason = 'admin_revoked'): number {
    const entries = this.byAdminId.get(adminUserId);
    if (!entries || entries.size === 0) return 0;

    const snapshot = Array.from(entries);
    for (const entry of snapshot) {
      this.closeEntry(entry, reason);
    }
    return snapshot.length;
  }

  closeAll(reason = 'shutdown'): number {
    const snapshot = Array.from(this.connections.values());
    for (const entry of snapshot) {
      this.closeEntry(entry, reason);
    }
    this.stopTimers();
    return snapshot.length;
  }

  getActiveCount(): number {
    return this.connections.size;
  }

  getAdminActiveCount(adminUserId: string): number {
    return this.byAdminId.get(adminUserId)?.size ?? 0;
  }

  getSessionActiveCount(sessionId: string): number {
    return this.bySessionId.get(sessionId)?.size ?? 0;
  }

  emitHeartbeat(): void {
    if (this.connections.size === 0) return;

    const nowIso = new Date().toISOString();
    const snapshot = Array.from(this.connections.values());
    for (const entry of snapshot) {
      if (entry.closed || !this.connections.has(entry.connectionId)) continue;
      try {
        entry.subject.next({
          type: 'heartbeat',
          data: { ts: nowIso },
        });
      } catch (err) {
        this.logger.warn(
          `Failed to emit SSE heartbeat to connection ${entry.connectionId}: ${
            err instanceof Error ? err.message : String(err)
          }`,
        );
        this.unregister(entry.connectionId);
      }
    }
  }

  async revalidateActiveSessions(): Promise<void> {
    if (!this.prisma || this.connections.size === 0 || this.isRevalidating) {
      return;
    }

    this.isRevalidating = true;
    try {
      const sessionIds = Array.from(this.bySessionId.keys());
      if (sessionIds.length === 0) {
        return;
      }

      const sessions = await this.prisma.session.findMany({
        where: { id: { in: sessionIds } },
        include: {
          adminUser: {
            select: {
              id: true,
              isActive: true,
              lockedUntil: true,
              role: true,
            },
          },
        },
      });

      const sessionMap = new Map(sessions.map((s) => [s.id, s]));
      const now = new Date();

      for (const sessionId of sessionIds) {
        const session = sessionMap.get(sessionId);
        const isInvalid =
          !session ||
          session.revokedAt !== null ||
          session.expiresAt <= now ||
          !session.adminUser?.isActive ||
          (session.adminUser.lockedUntil !== null &&
            session.adminUser.lockedUntil > now) ||
          !ALLOWED_SSE_ROLES.includes(session.adminUser.role);

        if (isInvalid) {
          this.closeBySessionId(sessionId, 'session_revalidation_failed');
        }
      }
    } catch (err) {
      // Fail-closed on DB errors so revoked/locked sessions cannot stay open
      this.logger.error(
        'Session revalidation query failed; closing active SSE streams fail-closed',
        err instanceof Error ? err.stack : String(err),
      );
      this.closeAll('revalidation_db_error');
    } finally {
      this.isRevalidating = false;
    }
  }

  onModuleDestroy(): void {
    this.closeAll('shutdown');
    if (this.busUnsubscribe) {
      this.busUnsubscribe();
      this.busUnsubscribe = null;
    }
  }

  private broadcastOperationalEvent(event: OperationalEvent): void {
    if (this.connections.size === 0) return;

    if (event.eventType === 'NOTIFICATION_UNREAD_CHANGED') {
      const targetAdminIds = Array.from(new Set(event.recipientAdminIds));
      for (const adminId of targetAdminIds) {
        const adminConnections = this.byAdminId.get(adminId);
        if (!adminConnections || adminConnections.size === 0) continue;

        const snapshot = Array.from(adminConnections);
        for (const entry of snapshot) {
          if (entry.closed || !this.connections.has(entry.connectionId)) {
            continue;
          }
          try {
            entry.subject.next({
              id: event.eventId,
              type: event.eventType,
              data: {
                eventId: event.eventId,
                eventType: event.eventType,
                occurredAt: event.occurredAt,
              },
            });
          } catch (err) {
            this.logger.warn(
              `Failed to broadcast notification unread change to ${entry.connectionId}: ${
                err instanceof Error ? err.message : String(err)
              }`,
            );
            this.unregister(entry.connectionId);
          }
        }
      }
      return;
    }

    const snapshot = Array.from(this.connections.values());
    for (const entry of snapshot) {
      if (entry.closed || !this.connections.has(entry.connectionId)) continue;
      try {
        const data: Record<string, unknown> =
          event.eventType === 'CHECK_IN_COMPLETED'
            ? {
                eventId: event.eventId,
                eventType: event.eventType,
                occurredAt: event.occurredAt,
                appointmentId: event.appointmentId,
                origin: event.origin,
              }
            : event.eventType === 'BOOKING_CREATED'
              ? {
                  eventId: event.eventId,
                  eventType: event.eventType,
                  occurredAt: event.occurredAt,
                  appointmentId: event.appointmentId,
                  source: event.source,
                }
              : {
                  eventId: event.eventId,
                  eventType: event.eventType,
                  occurredAt: event.occurredAt,
                };
        entry.subject.next({
          id: event.eventId,
          type: event.eventType,
          data,
        });
      } catch (err) {
        this.logger.warn(
          `Failed to broadcast operational event to ${entry.connectionId}: ${
            err instanceof Error ? err.message : String(err)
          }`,
        );
        this.unregister(entry.connectionId);
      }
    }
  }

  private closeEntry(entry: SseConnectionEntry, reason: string): void {
    if (!entry.closed) {
      try {
        entry.subject.next({
          type: 'stream_closed',
          data: { reason },
        });
      } catch {
        // Ignore write error on closing stream
      }
    }
    this.unregister(entry.connectionId);
  }

  private ensureTimersStarted(): void {
    if (!this.heartbeatTimer) {
      this.heartbeatTimer = setInterval(() => {
        this.emitHeartbeat();
      }, SSE_LIMITS.HEARTBEAT_INTERVAL_MS);
      this.heartbeatTimer.unref?.();
    }

    if (!this.revalidationTimer) {
      this.revalidationTimer = setInterval(() => {
        void this.revalidateActiveSessions();
      }, SSE_LIMITS.SESSION_REVALIDATION_INTERVAL_MS);
      this.revalidationTimer.unref?.();
    }
  }

  private stopTimers(): void {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    if (this.revalidationTimer) {
      clearInterval(this.revalidationTimer);
      this.revalidationTimer = null;
    }
  }
}
