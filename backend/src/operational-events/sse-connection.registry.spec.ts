import { HttpException, HttpStatus } from '@nestjs/common';
import { Role } from '@prisma/client';
import { InProcessOperationalEventBus } from './in-process-operational-event-bus';
import { SSE_LIMITS } from './operational-events.types';
import { SseConnectionRegistry } from './sse-connection.registry';

describe('InProcessOperationalEventBus', () => {
  it('publishes events to active subscribers and isolates subscriber errors', () => {
    const bus = new InProcessOperationalEventBus();
    const received: string[] = [];

    const unsubBad = bus.subscribe(() => {
      throw new Error('boom');
    });
    const unsubGood = bus.subscribe((ev) => {
      received.push(ev.eventId);
    });

    bus.publish({
      eventId: 'ev-1',
      eventType: 'SYSTEM_PING',
      occurredAt: new Date().toISOString(),
    });

    expect(received).toEqual(['ev-1']);
    unsubBad();
    unsubGood();
    bus.onModuleDestroy();
  });
});

describe('SseConnectionRegistry', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('registers, emits initial frame + heartbeat, and cleans up on unregister', () => {
    const bus = new InProcessOperationalEventBus();
    const registry = new SseConnectionRegistry(undefined, bus);

    const conn = registry.register({
      adminUserId: 'admin-1',
      sessionId: 'sess-1',
    });

    const frames: Array<{ type?: string; data: unknown }> = [];
    let completed = false;
    const sub = conn.stream$.subscribe({
      next: (m) => frames.push({ type: m.type, data: m.data }),
      complete: () => {
        completed = true;
      },
    });

    expect(registry.getActiveCount()).toBe(1);
    expect(registry.getAdminActiveCount('admin-1')).toBe(1);
    expect(registry.getSessionActiveCount('sess-1')).toBe(1);

    registry.emitHeartbeat();
    expect(frames.some((f) => f.type === 'heartbeat')).toBe(true);

    conn.cleanup();
    expect(completed).toBe(true);
    expect(registry.getActiveCount()).toBe(0);
    expect(registry.getAdminActiveCount('admin-1')).toBe(0);
    expect(registry.getSessionActiveCount('sess-1')).toBe(0);

    sub.unsubscribe();
    registry.onModuleDestroy();
  });

  it('enforces max 5 connections per admin and rejects the 6th with 429', () => {
    const registry = new SseConnectionRegistry();
    for (let i = 0; i < SSE_LIMITS.MAX_CONNECTIONS_PER_ADMIN; i++) {
      registry.register({ adminUserId: 'admin-cap', sessionId: `sess-${i}` });
    }
    expect(registry.getAdminActiveCount('admin-cap')).toBe(5);

    try {
      registry.register({ adminUserId: 'admin-cap', sessionId: 'sess-6' });
      fail('Expected TooManyRequests');
    } catch (err) {
      expect(err).toBeInstanceOf(HttpException);
      expect((err as HttpException).getStatus()).toBe(
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    expect(registry.getAdminActiveCount('admin-cap')).toBe(5);
    registry.onModuleDestroy();
  });

  it('enforces max 50 global connections and rejects the 51st with 429', () => {
    const registry = new SseConnectionRegistry();
    for (let i = 0; i < SSE_LIMITS.MAX_GLOBAL_CONNECTIONS; i++) {
      registry.register({
        adminUserId: `admin-${Math.floor(i / 2)}`,
        sessionId: `sess-${i}`,
      });
    }
    expect(registry.getActiveCount()).toBe(50);

    try {
      registry.register({ adminUserId: 'admin-new', sessionId: 'sess-51' });
      fail('Expected TooManyRequests');
    } catch (err) {
      expect(err).toBeInstanceOf(HttpException);
      expect((err as HttpException).getStatus()).toBe(
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    expect(registry.getActiveCount()).toBe(50);
    registry.onModuleDestroy();
    expect(registry.getActiveCount()).toBe(0);
  });

  it('closes connections by sessionId and by adminId', () => {
    const registry = new SseConnectionRegistry();
    registry.register({ adminUserId: 'admin-1', sessionId: 'sess-a' });
    registry.register({ adminUserId: 'admin-1', sessionId: 'sess-a' });
    registry.register({ adminUserId: 'admin-1', sessionId: 'sess-b' });
    registry.register({ adminUserId: 'admin-2', sessionId: 'sess-c' });

    expect(registry.closeBySessionId('sess-a')).toBe(2);
    expect(registry.getActiveCount()).toBe(2);

    expect(registry.closeByAdminId('admin-1')).toBe(1);
    expect(registry.getActiveCount()).toBe(1);
    expect(registry.getAdminActiveCount('admin-2')).toBe(1);

    registry.onModuleDestroy();
  });

  it('revalidates active sessions and closes revoked/locked/inactive sessions fail-closed', async () => {
    const mockPrisma: any = {
      session: {
        findMany: jest.fn(),
      },
    };
    const registry = new SseConnectionRegistry(mockPrisma);

    registry.register({ adminUserId: 'admin-ok', sessionId: 'sess-ok' });
    registry.register({ adminUserId: 'admin-revoked', sessionId: 'sess-rev' });
    registry.register({ adminUserId: 'admin-locked', sessionId: 'sess-lock' });

    mockPrisma.session.findMany.mockResolvedValue([
      {
        id: 'sess-ok',
        revokedAt: null,
        expiresAt: new Date(Date.now() + 60_000),
        adminUser: {
          id: 'admin-ok',
          isActive: true,
          lockedUntil: null,
          role: Role.ADMIN,
        },
      },
      {
        id: 'sess-rev',
        revokedAt: new Date(),
        expiresAt: new Date(Date.now() + 60_000),
        adminUser: {
          id: 'admin-revoked',
          isActive: true,
          lockedUntil: null,
          role: Role.ADMIN,
        },
      },
      {
        id: 'sess-lock',
        revokedAt: null,
        expiresAt: new Date(Date.now() + 60_000),
        adminUser: {
          id: 'admin-locked',
          isActive: true,
          lockedUntil: new Date(Date.now() + 60_000),
          role: Role.ADMIN,
        },
      },
    ]);

    await registry.revalidateActiveSessions();
    expect(registry.getActiveCount()).toBe(1);
    expect(registry.getSessionActiveCount('sess-ok')).toBe(1);

    // Fail-closed when DB throws
    mockPrisma.session.findMany.mockRejectedValue(new Error('DB down'));
    await registry.revalidateActiveSessions();
    expect(registry.getActiveCount()).toBe(0);

    registry.onModuleDestroy();
  });

  it('handles duplicate unregister, post-cleanup closeBySessionId, and clears timers when empty', () => {
    const registry = new SseConnectionRegistry();
    const conn = registry.register({
      adminUserId: 'admin-1',
      sessionId: 'sess-1',
    });

    expect((registry as any).heartbeatTimer).not.toBeNull();
    expect((registry as any).revalidationTimer).not.toBeNull();

    conn.cleanup();
    // Second unregister must be a safe no-op
    expect(() => registry.unregister(conn.connectionId)).not.toThrow();
    expect(registry.closeBySessionId('sess-1')).toBe(0);
    expect(registry.getActiveCount()).toBe(0);
    expect((registry as any).heartbeatTimer).toBeNull();
    expect((registry as any).revalidationTimer).toBeNull();

    registry.onModuleDestroy();
  });

  it('uses snapshot iteration so errors/disconnects during heartbeat or broadcast do not skip remaining connections', () => {
    const bus = new InProcessOperationalEventBus();
    const registry = new SseConnectionRegistry(undefined, bus);

    const conn1 = registry.register({
      adminUserId: 'admin-1',
      sessionId: 'sess-1',
    });
    const conn2 = registry.register({
      adminUserId: 'admin-2',
      sessionId: 'sess-2',
    });

    const received2: string[] = [];
    conn2.stream$.subscribe((msg) => {
      if (msg.type) received2.push(msg.type);
    });

    // Force conn1's subject.next to throw on next emission (simulating broken stream)
    const entry1 = (registry as any).connections.get(conn1.connectionId);
    entry1.subject.next = () => {
      throw new Error('broken stream');
    };

    expect(() => registry.emitHeartbeat()).not.toThrow();
    expect(registry.getActiveCount()).toBe(1);
    expect(received2).toContain('heartbeat');

    // Now test broadcast when conn1 is closed mid-iteration
    const conn3 = registry.register({
      adminUserId: 'admin-3',
      sessionId: 'sess-3',
    });
    const entry3 = (registry as any).connections.get(conn3.connectionId);
    entry3.subject.next = () => {
      conn3.cleanup();
      throw new Error('disconnect during broadcast');
    };

    bus.publish({
      eventId: 'ev-safe',
      eventType: 'SYSTEM_PING',
      occurredAt: new Date().toISOString(),
    });
    expect(received2).toContain('SYSTEM_PING');
    expect(registry.getActiveCount()).toBe(1);

    registry.onModuleDestroy();
    expect(registry.getActiveCount()).toBe(0);
  });

  it('treats expiresAt === now as expired during periodic revalidation', async () => {
    const fixedNow = new Date('2026-11-26T00:00:00.000Z');
    jest.useFakeTimers().setSystemTime(fixedNow);
    try {
      const mockPrisma: any = {
        session: {
          findMany: jest.fn().mockResolvedValue([
            {
              id: 'sess-boundary',
              revokedAt: null,
              expiresAt: new Date('2026-11-26T00:00:00.000Z'),
              adminUser: {
                id: 'admin-b',
                isActive: true,
                lockedUntil: null,
                role: Role.ADMIN,
              },
            },
          ]),
        },
      };
      const registry = new SseConnectionRegistry(mockPrisma);
      registry.register({
        adminUserId: 'admin-b',
        sessionId: 'sess-boundary',
      });

      await registry.revalidateActiveSessions();
      expect(registry.getActiveCount()).toBe(0);
      registry.onModuleDestroy();
    } finally {
      jest.useRealTimers();
    }
  });

  it('broadcasts BOOKING_CREATED frames with minimal non-PII payload', () => {
    const bus = new InProcessOperationalEventBus();
    const registry = new SseConnectionRegistry(undefined, bus);

    const conn = registry.register({
      adminUserId: 'admin-1',
      sessionId: 'sess-1',
    });

    const frames: Array<{ id?: string; type?: string; data: unknown }> = [];
    conn.stream$.subscribe((m) =>
      frames.push({ id: m.id, type: m.type, data: m.data }),
    );

    bus.publish({
      eventId: 'booking:appt-123',
      eventType: 'BOOKING_CREATED',
      occurredAt: '2026-11-27T16:00:00.000Z',
      appointmentId: 'appt-123',
      source: 'ONLINE',
    });

    const bookingFrame = frames.find((f) => f.type === 'BOOKING_CREATED');
    expect(bookingFrame).toEqual({
      id: 'booking:appt-123',
      type: 'BOOKING_CREATED',
      data: {
        eventId: 'booking:appt-123',
        eventType: 'BOOKING_CREATED',
        occurredAt: '2026-11-27T16:00:00.000Z',
        appointmentId: 'appt-123',
        source: 'ONLINE',
      },
    });

    registry.onModuleDestroy();
  });

  it('routes NOTIFICATION_UNREAD_CHANGED only to recipientAdminIds and strips recipient list from SSE frame', () => {
    const bus = new InProcessOperationalEventBus();
    const registry = new SseConnectionRegistry(undefined, bus);

    const connSuperA = registry.register({
      adminUserId: 'super-1',
      sessionId: 'sess-super-1',
    });
    const connAdminA = registry.register({
      adminUserId: 'admin-1',
      sessionId: 'sess-admin-1',
    });
    const connAdminATab2 = registry.register({
      adminUserId: 'admin-1',
      sessionId: 'sess-admin-2',
    });
    const connManagerOther = registry.register({
      adminUserId: 'manager-other',
      sessionId: 'sess-manager-other',
    });

    const framesSuper: Array<{ id?: string; type?: string; data: unknown }> =
      [];
    const framesAdmin1: Array<{ id?: string; type?: string; data: unknown }> =
      [];
    const framesAdmin2: Array<{ id?: string; type?: string; data: unknown }> =
      [];
    const framesOther: Array<{ id?: string; type?: string; data: unknown }> =
      [];

    connSuperA.stream$.subscribe((m) =>
      framesSuper.push({ id: m.id, type: m.type, data: m.data }),
    );
    connAdminA.stream$.subscribe((m) =>
      framesAdmin1.push({ id: m.id, type: m.type, data: m.data }),
    );
    connAdminATab2.stream$.subscribe((m) =>
      framesAdmin2.push({ id: m.id, type: m.type, data: m.data }),
    );
    connManagerOther.stream$.subscribe((m) =>
      framesOther.push({ id: m.id, type: m.type, data: m.data }),
    );

    bus.publish({
      eventId: 'notif:notif-123',
      eventType: 'NOTIFICATION_UNREAD_CHANGED',
      occurredAt: '2026-11-28T15:00:00.000Z',
      recipientAdminIds: ['super-1', 'admin-1', 'offline-manager'],
    });

    const expectedFrame = {
      id: 'notif:notif-123',
      type: 'NOTIFICATION_UNREAD_CHANGED',
      data: {
        eventId: 'notif:notif-123',
        eventType: 'NOTIFICATION_UNREAD_CHANGED',
        occurredAt: '2026-11-28T15:00:00.000Z',
      },
    };

    expect(
      framesSuper.find((f) => f.type === 'NOTIFICATION_UNREAD_CHANGED'),
    ).toEqual(expectedFrame);
    expect(
      framesAdmin1.find((f) => f.type === 'NOTIFICATION_UNREAD_CHANGED'),
    ).toEqual(expectedFrame);
    expect(
      framesAdmin2.find((f) => f.type === 'NOTIFICATION_UNREAD_CHANGED'),
    ).toEqual(expectedFrame);
    expect(
      framesOther.find((f) => f.type === 'NOTIFICATION_UNREAD_CHANGED'),
    ).toBeUndefined();

    const rawFrameJson = JSON.stringify(expectedFrame);
    expect(rawFrameJson).not.toContain('recipientAdminIds');
    expect(rawFrameJson).not.toContain('offline-manager');

    registry.onModuleDestroy();
  });
});
