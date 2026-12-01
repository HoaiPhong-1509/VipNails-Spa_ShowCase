import { Controller, Get, INestApplication } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { ThrottlerModule } from '@nestjs/throttler';
import { Role } from '@prisma/client';
import cookieParser from 'cookie-parser';
import * as http from 'http';
import request from 'supertest';
import { AuthService } from '../auth/auth.service';
import { ADMIN_SESSION_COOKIE_NAME } from '../auth/constants/auth.constants';
import { AdminAuthGuard } from '../auth/guards/admin-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { AppThrottlerGuard } from '../common/guards/app-throttler.guard';
import { AdminRealtimeController } from './admin-realtime.controller';
import { InProcessOperationalEventBus } from './in-process-operational-event-bus';
import { OPERATIONAL_EVENT_BUS } from './operational-event-bus';
import { SseConnectionRegistry } from './sse-connection.registry';

@Controller('dummy-throttled')
class DummyThrottledController {
  @Get()
  ping() {
    return { ok: true };
  }
}

describe('AdminRealtimeController (SSE)', () => {
  let app: INestApplication;
  let registry: SseConnectionRegistry;
  let mockAuthService: {
    validateSessionWithId: jest.Mock;
    validateSession: jest.Mock;
  };

  beforeEach(async () => {
    mockAuthService = {
      validateSessionWithId: jest.fn(),
      validateSession: jest.fn(),
    };

    const moduleRef = await Test.createTestingModule({
      controllers: [AdminRealtimeController],
      providers: [
        AdminAuthGuard,
        RolesGuard,
        SseConnectionRegistry,
        InProcessOperationalEventBus,
        {
          provide: OPERATIONAL_EVENT_BUS,
          useExisting: InProcessOperationalEventBus,
        },
        {
          provide: AuthService,
          useValue: mockAuthService,
        },
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    app.use(cookieParser());
    await app.init();

    registry = moduleRef.get(SseConnectionRegistry);
  });

  afterEach(async () => {
    await app.close();
  });

  it('returns 401 when no session cookie is present', async () => {
    await request(app.getHttpServer())
      .get('/api/admin/realtime/events')
      .expect(401);
    expect(registry.getActiveCount()).toBe(0);
  });

  it('returns 401 when session is revoked, inactive, or locked', async () => {
    mockAuthService.validateSessionWithId.mockResolvedValue(null);

    await request(app.getHttpServer())
      .get('/api/admin/realtime/events')
      .set('Cookie', [`${ADMIN_SESSION_COOKIE_NAME}=revoked-token`])
      .expect(401);
    expect(registry.getActiveCount()).toBe(0);
  });

  it('returns 403 when authenticated role is not allowed', async () => {
    mockAuthService.validateSessionWithId.mockResolvedValue({
      sessionId: 'sess-guest',
      user: {
        id: 'user-1',
        email: 'guest@example.com',
        role: 'CUSTOMER' as unknown as Role,
      },
    });

    await request(app.getHttpServer())
      .get('/api/admin/realtime/events')
      .set('Cookie', [`${ADMIN_SESSION_COOKIE_NAME}=valid-token`])
      .expect(403);
    expect(registry.getActiveCount()).toBe(0);
  });

  it('opens SSE stream for valid MANAGER/ADMIN/SUPER_ADMIN without PII or token leakage and cleans up on close', async () => {
    mockAuthService.validateSessionWithId.mockResolvedValue({
      sessionId: 'sess-admin',
      user: {
        id: 'admin-1',
        email: 'manager@example.com',
        role: Role.MANAGER,
      },
    });

    await app.listen(0);
    const address = app.getHttpServer().address() as { port: number };

    await new Promise<void>((resolve, reject) => {
      const clientReq = http.get(
        {
          hostname: '127.0.0.1',
          port: address.port,
          path: '/api/admin/realtime/events',
          headers: {
            Cookie: `${ADMIN_SESSION_COOKIE_NAME}=secret-session-token`,
          },
        },
        (res) => {
          let raw = '';
          res.on('data', (chunk: Buffer) => {
            raw += chunk.toString('utf8');
            if (raw.includes('connected')) {
              try {
                expect(res.statusCode).toBe(200);
                expect(res.headers['content-type']).toContain(
                  'text/event-stream',
                );
                expect(res.headers['cache-control']).toContain('no-cache');
                expect(res.headers['x-accel-buffering']).toBe('no');
                expect(raw).not.toContain('secret-session-token');
                expect(raw).not.toContain('manager@example.com');
                expect(registry.getActiveCount()).toBe(1);

                clientReq.destroy();
                const deadline = Date.now() + 1500;
                const pollCleanup = () => {
                  if (
                    registry.getActiveCount() === 0 ||
                    Date.now() >= deadline
                  ) {
                    try {
                      expect(registry.getActiveCount()).toBe(0);
                      resolve();
                    } catch (e) {
                      reject(e instanceof Error ? e : new Error(String(e)));
                    }
                    return;
                  }
                  setTimeout(pollCleanup, 10);
                };
                setTimeout(pollCleanup, 10);
              } catch (err) {
                clientReq.destroy();
                reject(err instanceof Error ? err : new Error(String(err)));
              }
            }
          });
        },
      );
      clientReq.on('error', (err) => {
        if ((err as NodeJS.ErrnoException).code !== 'ECONNRESET') {
          reject(err);
        }
      });
    });
  });

  it('rejects 6th connection for the same admin with 429 before opening stream', async () => {
    for (let i = 0; i < 5; i++) {
      registry.register({ adminUserId: 'admin-1', sessionId: `pre-${i}` });
    }

    mockAuthService.validateSessionWithId.mockResolvedValue({
      sessionId: 'sess-6',
      user: {
        id: 'admin-1',
        email: 'admin@example.com',
        role: Role.ADMIN,
      },
    });

    await request(app.getHttpServer())
      .get('/api/admin/realtime/events')
      .set('Cookie', [`${ADMIN_SESSION_COOKIE_NAME}=token-6`])
      .expect(429);

    expect(registry.getActiveCount()).toBe(5);
  });

  it('rejects requests with missing or empty sessionId with 401 and registers no connection', async () => {
    mockAuthService.validateSessionWithId.mockResolvedValue({
      sessionId: '',
      user: {
        id: 'admin-1',
        email: 'admin@example.com',
        role: Role.ADMIN,
      },
    });

    await request(app.getHttpServer())
      .get('/api/admin/realtime/events')
      .set('Cookie', [`${ADMIN_SESSION_COOKIE_NAME}=token-empty-sid`])
      .expect(401);

    mockAuthService.validateSessionWithId.mockResolvedValue({
      sessionId: '   ',
      user: {
        id: 'admin-1',
        email: 'admin@example.com',
        role: Role.ADMIN,
      },
    });

    await request(app.getHttpServer())
      .get('/api/admin/realtime/events')
      .set('Cookie', [`${ADMIN_SESSION_COOKIE_NAME}=token-ws-sid`])
      .expect(401);

    expect(registry.getActiveCount()).toBe(0);
  });

  it('closes active connections cleanly on application shutdown', async () => {
    registry.register({ adminUserId: 'admin-1', sessionId: 'sess-s1' });
    registry.register({ adminUserId: 'admin-2', sessionId: 'sess-s2' });
    expect(registry.getActiveCount()).toBe(2);

    await app.close();
    expect(registry.getActiveCount()).toBe(0);
  });

  it.each([Role.SUPER_ADMIN, Role.ADMIN, Role.MANAGER])(
    'delivers BOOKING_CREATED SSE frames without PII to %s sessions',
    async (role) => {
      mockAuthService.validateSessionWithId.mockResolvedValue({
        sessionId: `sess-${role}`,
        user: {
          id: `user-${role}`,
          email: `${role.toLowerCase()}@example.com`,
          role,
        },
      });

      const bus = app.get(InProcessOperationalEventBus);
      await app.listen(0);
      const address = app.getHttpServer().address() as { port: number };

      await new Promise<void>((resolve, reject) => {
        const clientReq = http.get(
          {
            hostname: '127.0.0.1',
            port: address.port,
            path: '/api/admin/realtime/events',
            headers: {
              Cookie: `${ADMIN_SESSION_COOKIE_NAME}=token-${role}`,
            },
          },
          (res) => {
            let raw = '';
            let published = false;
            res.on('data', (chunk: Buffer) => {
              raw += chunk.toString('utf8');
              if (!published && raw.includes('connected')) {
                published = true;
                bus.publish({
                  eventId: `booking:appt-${role}`,
                  eventType: 'BOOKING_CREATED',
                  occurredAt: '2026-11-27T16:10:00.000Z',
                  appointmentId: `appt-${role}`,
                  source: 'ONLINE',
                });
              }
              if (raw.includes('BOOKING_CREATED')) {
                try {
                  expect(raw).toContain(`booking:appt-${role}`);
                  expect(raw).toContain('"source":"ONLINE"');
                  expect(raw).not.toContain('customerName');
                  expect(raw).not.toContain('customerPhone');
                  clientReq.destroy();
                  setTimeout(() => resolve(), 30);
                } catch (err) {
                  clientReq.destroy();
                  reject(err instanceof Error ? err : new Error(String(err)));
                }
              }
            });
          },
        );
        clientReq.on('error', (err) => {
          if ((err as NodeJS.ErrnoException).code !== 'ECONNRESET') {
            reject(err);
          }
        });
      });
    },
  );

  it.each([Role.SUPER_ADMIN, Role.ADMIN, Role.MANAGER])(
    'delivers NOTIFICATION_UNREAD_CHANGED SSE frames only to targeted %s sessions without recipientAdminIds or PII',
    async (role) => {
      const targetUserId = `notif-user-${role}`;
      mockAuthService.validateSessionWithId.mockImplementation(
        async (token: string) => {
          if (token === `token-target-${role}`) {
            return {
              sessionId: `sess-target-${role}`,
              user: {
                id: targetUserId,
                email: `${role.toLowerCase()}@example.com`,
                role,
              },
            };
          }
          return {
            sessionId: `sess-other-${role}`,
            user: {
              id: `other-user-${role}`,
              email: 'other@example.com',
              role,
            },
          };
        },
      );

      const bus = app.get(InProcessOperationalEventBus);
      await app.listen(0);
      const address = app.getHttpServer().address() as { port: number };

      await new Promise<void>((resolve, reject) => {
        let targetRaw = '';
        let otherRaw = '';
        let connectedCount = 0;
        let published = false;

        const maybePublish = () => {
          if (!published && connectedCount === 2) {
            published = true;
            bus.publish({
              eventId: `notif:id-${role}`,
              eventType: 'NOTIFICATION_UNREAD_CHANGED',
              occurredAt: '2026-11-28T15:05:00.000Z',
              recipientAdminIds: [targetUserId],
            });
          }
        };

        const reqTarget = http.get(
          {
            hostname: '127.0.0.1',
            port: address.port,
            path: '/api/admin/realtime/events',
            headers: {
              Cookie: `${ADMIN_SESSION_COOKIE_NAME}=token-target-${role}`,
            },
          },
          (res) => {
            res.on('data', (chunk: Buffer) => {
              const prevConnected = targetRaw.includes('connected');
              targetRaw += chunk.toString('utf8');
              if (!prevConnected && targetRaw.includes('connected')) {
                connectedCount += 1;
                maybePublish();
              }
              if (targetRaw.includes('NOTIFICATION_UNREAD_CHANGED')) {
                setTimeout(() => {
                  try {
                    expect(targetRaw).toContain(`notif:id-${role}`);
                    expect(targetRaw).toContain(
                      '"eventType":"NOTIFICATION_UNREAD_CHANGED"',
                    );
                    expect(targetRaw).not.toContain('recipientAdminIds');
                    expect(targetRaw).not.toContain(targetUserId);
                    expect(otherRaw).not.toContain(
                      'NOTIFICATION_UNREAD_CHANGED',
                    );
                    reqTarget.destroy();
                    reqOther.destroy();
                    setTimeout(() => resolve(), 30);
                  } catch (err) {
                    reqTarget.destroy();
                    reqOther.destroy();
                    reject(err instanceof Error ? err : new Error(String(err)));
                  }
                }, 40);
              }
            });
          },
        );

        const reqOther = http.get(
          {
            hostname: '127.0.0.1',
            port: address.port,
            path: '/api/admin/realtime/events',
            headers: {
              Cookie: `${ADMIN_SESSION_COOKIE_NAME}=token-other-${role}`,
            },
          },
          (res) => {
            res.on('data', (chunk: Buffer) => {
              const prevConnected = otherRaw.includes('connected');
              otherRaw += chunk.toString('utf8');
              if (!prevConnected && otherRaw.includes('connected')) {
                connectedCount += 1;
                maybePublish();
              }
            });
          },
        );

        reqTarget.on('error', (err) => {
          if ((err as NodeJS.ErrnoException).code !== 'ECONNRESET') reject(err);
        });
        reqOther.on('error', (err) => {
          if ((err as NodeJS.ErrnoException).code !== 'ECONNRESET') reject(err);
        });
      });
    },
  );
});

describe('AdminRealtimeController Throttling Override', () => {
  let app: INestApplication;
  let registry: SseConnectionRegistry;

  beforeEach(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [ThrottlerModule.forRoot([{ ttl: 60000, limit: 5 }])],
      controllers: [AdminRealtimeController, DummyThrottledController],
      providers: [
        AdminAuthGuard,
        RolesGuard,
        SseConnectionRegistry,
        InProcessOperationalEventBus,
        {
          provide: OPERATIONAL_EVENT_BUS,
          useExisting: InProcessOperationalEventBus,
        },
        {
          provide: AuthService,
          useValue: {
            validateSessionWithId: jest.fn().mockResolvedValue({
              sessionId: 'sess-throttle',
              user: {
                id: 'admin-throttle',
                email: 'throttle@example.com',
                role: Role.ADMIN,
              },
            }),
          },
        },
        {
          provide: APP_GUARD,
          useClass: AppThrottlerGuard,
        },
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    app.use(cookieParser());
    await app.init();
    registry = moduleRef.get(SseConnectionRegistry);
  });

  afterEach(async () => {
    await app.close();
  });

  it('overrides global 5 req/60s limit to 30 req/60s on SSE while keeping normal endpoints at 5', async () => {
    // Normal endpoint must hit 429 on 6th request
    for (let i = 0; i < 5; i++) {
      await request(app.getHttpServer())
        .get('/api/dummy-throttled')
        .expect(200);
    }
    await request(app.getHttpServer()).get('/api/dummy-throttled').expect(429);

    // SSE endpoint must allow up to 30 requests (closing each so connection cap is not hit)
    await app.listen(0);
    const address = app.getHttpServer().address() as { port: number };

    const openAndCloseSse = () =>
      new Promise<number>((resolve, reject) => {
        const req = http.get(
          {
            hostname: '127.0.0.1',
            port: address.port,
            path: '/api/admin/realtime/events',
            headers: {
              Cookie: `${ADMIN_SESSION_COOKIE_NAME}=throttle-token`,
              'CF-Connecting-IP': '203.0.113.10',
            },
          },
          (res) => {
            if (res.statusCode !== 200) {
              res.resume();
              resolve(res.statusCode || 0);
              return;
            }
            res.on('data', () => {
              req.destroy();
              setTimeout(() => resolve(200), 10);
            });
          },
        );
        req.on('error', (err) => {
          if ((err as NodeJS.ErrnoException).code !== 'ECONNRESET') {
            reject(err);
          }
        });
      });

    for (let i = 1; i <= 30; i++) {
      const status = await openAndCloseSse();
      expect(status).toBe(200);
    }
    expect(registry.getActiveCount()).toBe(0);

    // 31st SSE request in the same window must hit 429 from Throttler
    const status31 = await openAndCloseSse();
    expect(status31).toBe(429);
  }, 15000);
});
