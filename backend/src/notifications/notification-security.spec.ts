import { INestApplication, Logger, ValidationPipe } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { ThrottlerModule } from '@nestjs/throttler';
import {
  NotificationCategory,
  OutboxStatus,
  Role,
  SubscriptionStatus,
} from '@prisma/client';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import type { App } from 'supertest/types';
import * as webpush from 'web-push';
import { AppointmentsService } from '../appointments/appointments.service';
import { AuthService } from '../auth/auth.service';
import { ADMIN_SESSION_COOKIE_NAME } from '../auth/constants/auth.constants';
import { AdminAuthGuard } from '../auth/guards/admin-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { AppThrottlerGuard } from '../common/guards/app-throttler.guard';
import { CsrfGuard } from '../common/guards/csrf.guard';
import type { CreateAppointmentDto } from '../appointments/dto/create-appointment.dto';
import { CURRENT_TOS_VERSION } from '../policies/constants/policies.constant';
import { PoliciesService } from '../policies/policies.service';
import { PrismaService } from '../prisma/prisma.service';
import { AdminNotificationsController } from './controllers/admin-notifications.controller';
import { NotificationHealthController } from './controllers/notification-health.controller';
import { NotificationContentFormatter } from './formatters/notification-content.formatter';
import { NOTIFICATION_EVENT_TYPES } from './contracts/notification-events';
import { AdminNotificationsService } from './services/admin-notifications.service';
import { NotificationOutboxService } from './services/notification-outbox.service';
import { PushSubscriptionService } from './services/push-subscription.service';
import { WebPushSenderService } from './services/web-push-sender.service';

describe('Notification Domain Phase G Security, RBAC, IDOR, SSRF, Throttling & PII Regression', () => {
  const originalEnv = process.env;

  describe('HTTP Controller Security (Guards, RBAC, CSRF, SSRF, IDOR, Validation, Rate Limiting)', () => {
    let app: INestApplication;
    let httpServer: App;
    let createPushSubMock: jest.Mock;

    const superAdmin = {
      id: '11111111-1111-4000-8000-000000000001',
      email: 'super@example.com',
      role: Role.SUPER_ADMIN,
    };
    const adminUser = {
      id: '11111111-1111-4000-8000-000000000002',
      email: 'admin@example.com',
      role: Role.ADMIN,
    };
    const managerUser = {
      id: '11111111-1111-4000-8000-000000000003',
      email: 'manager@example.com',
      role: Role.MANAGER,
    };

    const ownedNotifRecipientId = 'aaaaaaaa-aaaa-4000-8000-000000000001';
    const ownedNotifId = 'bbbbbbbb-bbbb-4000-8000-000000000001';
    const ownedSubId = 'cccccccc-cccc-4000-8000-000000000001';
    const failedOutboxId = 'dddddddd-dddd-4000-8000-000000000001';

    beforeEach(async () => {
      const testVapidKeys = webpush.generateVAPIDKeys();
      process.env = {
        ...originalEnv,
        NODE_ENV: 'development',
        APP_ORIGIN: 'http://localhost:3000',
        VAPID_PUBLIC_KEY: testVapidKeys.publicKey,
        VAPID_PRIVATE_KEY: testVapidKeys.privateKey,
      };

      const mockAuthService = {
        validateSessionWithId: jest.fn((token: string) => {
          if (token === 'token-super') {
            return Promise.resolve({
              sessionId: 'sess-super',
              user: superAdmin,
            });
          }
          if (token === 'token-admin') {
            return Promise.resolve({
              sessionId: 'sess-admin',
              user: adminUser,
            });
          }
          if (token === 'token-manager') {
            return Promise.resolve({
              sessionId: 'sess-manager',
              user: managerUser,
            });
          }
          if (token === 'token-forged-role') {
            return Promise.resolve({
              sessionId: 'sess-customer',
              user: {
                id: '99999999-9999-4000-8000-000000000009',
                email: 'customer@example.com',
                role: 'CUSTOMER' as Role,
              },
            });
          }
          return Promise.resolve(null);
        }),
        validateSession: jest.fn(),
      };

      const txMock = {
        notificationPreference: {
          upsert: jest.fn().mockResolvedValue({}),
        },
        pushSubscription: {
          findUnique: jest.fn(),
          update: jest.fn().mockResolvedValue({
            id: ownedSubId,
            status: SubscriptionStatus.REVOKED,
            revokedAt: new Date(),
          }),
        },
        pushDelivery: {
          updateMany: jest.fn().mockResolvedValue({ count: 0 }),
        },
      };

      createPushSubMock = jest.fn((args: { data: Record<string, unknown> }) =>
        Promise.resolve({
          id: 'eeeeeeee-eeee-4000-8000-000000000001',
          ...args.data,
          createdAt: new Date(),
          updatedAt: new Date(),
        }),
      );

      const mockPrisma = {
        $transaction: jest.fn((cb: (tx: typeof txMock) => Promise<unknown>) =>
          cb(txMock),
        ),
        $queryRaw: jest.fn().mockResolvedValue([{ ok: 1 }]),
        notificationRecipient: {
          findMany: jest.fn().mockResolvedValue([]),
          count: jest.fn().mockResolvedValue(0),
          findUnique: jest.fn(
            (args: {
              where?: {
                notificationId_adminUserId?: {
                  notificationId?: string;
                  adminUserId?: string;
                };
              };
            }) => {
              if (
                args.where?.notificationId_adminUserId?.notificationId ===
                  ownedNotifId &&
                args.where?.notificationId_adminUserId?.adminUserId ===
                  adminUser.id
              ) {
                return Promise.resolve({
                  id: ownedNotifRecipientId,
                  notificationId: ownedNotifId,
                  adminUserId: adminUser.id,
                  isRead: false,
                  readAt: null,
                  notification: {
                    category: NotificationCategory.APPOINTMENT,
                    eventType: NOTIFICATION_EVENT_TYPES.APPOINTMENT_CREATED,
                    entityType: 'APPOINTMENT',
                    entityId: 'appt-1',
                  },
                });
              }
              if (
                args.where?.notificationId_adminUserId?.notificationId ===
                  'bbbbbbbb-bbbb-4000-8000-000000000099' &&
                args.where?.notificationId_adminUserId?.adminUserId ===
                  managerUser.id
              ) {
                return Promise.resolve({
                  id: 'aaaaaaaa-aaaa-4000-8000-000000000099',
                  notificationId: 'bbbbbbbb-bbbb-4000-8000-000000000099',
                  adminUserId: managerUser.id,
                  isRead: false,
                  readAt: null,
                  notification: {
                    category: NotificationCategory.SECURITY,
                    eventType:
                      NOTIFICATION_EVENT_TYPES.SECURITY_ADMIN_ROLE_CHANGED,
                    entityType: 'ADMIN_USER',
                    entityId: adminUser.id,
                  },
                });
              }
              if (
                args.where?.notificationId_adminUserId?.notificationId ===
                  'bbbbbbbb-bbbb-4000-8000-000000000098' &&
                args.where?.notificationId_adminUserId?.adminUserId ===
                  managerUser.id
              ) {
                return Promise.resolve({
                  id: 'aaaaaaaa-aaaa-4000-8000-000000000098',
                  notificationId: 'bbbbbbbb-bbbb-4000-8000-000000000098',
                  adminUserId: managerUser.id,
                  isRead: false,
                  readAt: null,
                  notification: {
                    category: NotificationCategory.SECURITY,
                    eventType:
                      NOTIFICATION_EVENT_TYPES.SECURITY_ADMIN_ROLE_CHANGED,
                    entityType: 'ADMIN_USER',
                    entityId: managerUser.id,
                  },
                });
              }
              return Promise.resolve(null);
            },
          ),
          update: jest.fn().mockResolvedValue({
            notificationId: ownedNotifId,
            isRead: true,
            readAt: new Date(),
          }),
          updateMany: jest.fn().mockResolvedValue({ count: 0 }),
        },
        notificationPreference: {
          findMany: jest.fn().mockResolvedValue([]),
          upsert: jest.fn().mockResolvedValue({}),
        },
        pushSubscription: {
          findMany: jest.fn().mockResolvedValue([
            {
              id: ownedSubId,
              adminUserId: adminUser.id,
              endpoint: 'https://fcm.googleapis.com/fcm/send/admin-owned',
              userAgent: 'Chrome',
              deviceLabel: 'Admin Device',
              status: SubscriptionStatus.ACTIVE,
              lastDeliveredAt: null,
              revokedAt: null,
              expiredAt: null,
              createdAt: new Date(),
              updatedAt: new Date(),
            },
          ]),
          findUnique: jest.fn(
            (args: { where?: { id?: string; endpoint?: string } }) => {
              if (
                args.where?.id === ownedSubId ||
                args.where?.endpoint ===
                  'https://fcm.googleapis.com/fcm/send/admin-owned'
              ) {
                return Promise.resolve({
                  id: ownedSubId,
                  adminUserId: adminUser.id,
                  endpoint: 'https://fcm.googleapis.com/fcm/send/admin-owned',
                  p256dh: 'secret-p256dh-never-expose',
                  auth: 'secret-auth-never-expose',
                  status: SubscriptionStatus.ACTIVE,
                });
              }
              return Promise.resolve(null);
            },
          ),
          create: createPushSubMock,
          update: jest.fn(),
        },
        notificationOutbox: {
          count: jest.fn().mockResolvedValue(0),
          groupBy: jest.fn().mockResolvedValue([]),
          findFirst: jest.fn().mockResolvedValue(null),
          findUnique: jest.fn((args: { where?: { id?: string } }) => {
            if (args.where?.id === failedOutboxId) {
              return Promise.resolve({
                id: failedOutboxId,
                status: OutboxStatus.FAILED,
                retryCount: 3,
              });
            }
            return Promise.resolve(null);
          }),
          update: jest.fn((args: { where: { id: string } }) =>
            Promise.resolve({
              id: args.where.id,
              status: OutboxStatus.PENDING,
            }),
          ),
        },
        pushDelivery: {
          groupBy: jest.fn().mockResolvedValue([]),
          findFirst: jest.fn().mockResolvedValue(null),
        },
      };

      const moduleRef = await Test.createTestingModule({
        imports: [ThrottlerModule.forRoot([{ ttl: 60000, limit: 100 }])],
        controllers: [
          AdminNotificationsController,
          NotificationHealthController,
        ],
        providers: [
          AdminAuthGuard,
          RolesGuard,
          WebPushSenderService,
          PushSubscriptionService,
          AdminNotificationsService,
          { provide: PrismaService, useValue: mockPrisma },
          { provide: AuthService, useValue: mockAuthService },
          { provide: APP_GUARD, useClass: CsrfGuard },
          { provide: APP_GUARD, useClass: AppThrottlerGuard },
        ],
      }).compile();

      app = moduleRef.createNestApplication();
      app.setGlobalPrefix('api');
      app.use(cookieParser());
      app.useGlobalPipes(
        new ValidationPipe({
          whitelist: true,
          forbidNonWhitelisted: true,
          transform: true,
        }),
      );
      await app.init();
      httpServer = app.getHttpServer() as App;
    });

    afterEach(async () => {
      process.env = originalEnv;
      if (app) {
        await app.close();
      }
    });

    it('rejects unauthenticated, revoked-session, and non-admin roles on notification endpoints', async () => {
      await request(httpServer).get('/api/admin/notifications').expect(401);

      await request(httpServer)
        .get('/api/admin/notifications/system-health')
        .set('Cookie', [`${ADMIN_SESSION_COOKIE_NAME}=revoked-or-locked`])
        .expect(401);

      await request(httpServer)
        .get('/api/admin/notifications')
        .set('Cookie', [`${ADMIN_SESSION_COOKIE_NAME}=token-forged-role`])
        .expect(403);

      const healthRes = await request(httpServer)
        .get('/api/health/notifications')
        .expect(200);
      expect(healthRes.text).toBe('');
    });

    it('enforces RBAC matrix across SUPER_ADMIN, ADMIN, and MANAGER for system-health, replay, and preferences', async () => {
      for (const cookie of ['token-manager', 'token-admin']) {
        await request(httpServer)
          .get('/api/admin/notifications/system-health')
          .set('Cookie', [`${ADMIN_SESSION_COOKIE_NAME}=${cookie}`])
          .expect(403);

        await request(httpServer)
          .post(`/api/admin/notifications/outbox/${failedOutboxId}/replay`)
          .set('Origin', 'http://localhost:3000')
          .set('Cookie', [`${ADMIN_SESSION_COOKIE_NAME}=${cookie}`])
          .expect(403);
      }

      for (const forbiddenCat of [
        NotificationCategory.SECURITY,
        NotificationCategory.SYSTEM,
      ]) {
        await request(httpServer)
          .put('/api/admin/notifications/preferences')
          .set('Origin', 'http://localhost:3000')
          .set('Cookie', [`${ADMIN_SESSION_COOKIE_NAME}=token-manager`])
          .send({
            preferences: [
              {
                category: forbiddenCat,
                inAppEnabled: true,
                pushEnabled: false,
              },
            ],
          })
          .expect(403);
      }

      await request(httpServer)
        .put('/api/admin/notifications/preferences')
        .set('Origin', 'http://localhost:3000')
        .set('Cookie', [`${ADMIN_SESSION_COOKIE_NAME}=token-admin`])
        .send({
          preferences: [
            {
              category: NotificationCategory.SYSTEM,
              inAppEnabled: true,
              pushEnabled: true,
            },
          ],
        })
        .expect(403);

      await request(httpServer)
        .get('/api/admin/notifications/system-health')
        .set('Cookie', [`${ADMIN_SESSION_COOKIE_NAME}=token-super`])
        .expect(200);

      await request(httpServer)
        .post(`/api/admin/notifications/outbox/${failedOutboxId}/replay`)
        .set('Origin', 'http://localhost:3000')
        .set('Cookie', [`${ADMIN_SESSION_COOKIE_NAME}=token-super`])
        .expect(200);
    });

    it('prevents cross-admin IDOR and never leaks p256dh/auth in push subscription responses', async () => {
      // MANAGER attempting to read-mark ADMIN notification -> 404
      await request(httpServer)
        .patch(`/api/admin/notifications/${ownedNotifId}/read`)
        .set('Origin', 'http://localhost:3000')
        .set('Cookie', [`${ADMIN_SESSION_COOKIE_NAME}=token-manager`])
        .expect(404);

      // Downgraded MANAGER attempting to read-mark unrelated SECURITY notification -> 404 (no oracle)
      await request(httpServer)
        .patch(
          '/api/admin/notifications/bbbbbbbb-bbbb-4000-8000-000000000099/read',
        )
        .set('Origin', 'http://localhost:3000')
        .set('Cookie', [`${ADMIN_SESSION_COOKIE_NAME}=token-manager`])
        .expect(404);

      // Directly affected MANAGER CAN read-mark their own directly targeted SECURITY notification -> 200
      await request(httpServer)
        .patch(
          '/api/admin/notifications/bbbbbbbb-bbbb-4000-8000-000000000098/read',
        )
        .set('Origin', 'http://localhost:3000')
        .set('Cookie', [`${ADMIN_SESSION_COOKIE_NAME}=token-manager`])
        .expect(200);

      // MANAGER can filter ?category=SECURITY and mark-all-read SECURITY scoped strictly to direct targets (returns 200),
      // while SYSTEM remains strictly 403 Forbidden
      await request(httpServer)
        .get('/api/admin/notifications?category=SECURITY')
        .set('Cookie', [`${ADMIN_SESSION_COOKIE_NAME}=token-manager`])
        .expect(200);

      await request(httpServer)
        .post('/api/admin/notifications/mark-all-read')
        .set('Origin', 'http://localhost:3000')
        .set('Cookie', [`${ADMIN_SESSION_COOKIE_NAME}=token-manager`])
        .send({ category: NotificationCategory.SECURITY })
        .expect(200);

      await request(httpServer)
        .get('/api/admin/notifications?category=SYSTEM')
        .set('Cookie', [`${ADMIN_SESSION_COOKIE_NAME}=token-manager`])
        .expect(403);

      await request(httpServer)
        .post('/api/admin/notifications/mark-all-read')
        .set('Origin', 'http://localhost:3000')
        .set('Cookie', [`${ADMIN_SESSION_COOKIE_NAME}=token-manager`])
        .send({ category: NotificationCategory.SYSTEM })
        .expect(403);

      await request(httpServer)
        .delete(`/api/admin/notifications/push/subscriptions/${ownedSubId}`)
        .set('Origin', 'http://localhost:3000')
        .set('Cookie', [`${ADMIN_SESSION_COOKIE_NAME}=token-manager`])
        .expect(404);

      await request(httpServer)
        .post('/api/admin/notifications/push/subscriptions')
        .set('Origin', 'http://localhost:3000')
        .set('Cookie', [`${ADMIN_SESSION_COOKIE_NAME}=token-manager`])
        .send({
          endpoint: 'https://fcm.googleapis.com/fcm/send/admin-owned',
          keys: { p256dh: 'attacker-key', auth: 'attacker-auth' },
        })
        .expect(409);

      const regRes = await request(httpServer)
        .post('/api/admin/notifications/push/subscriptions')
        .set('Origin', 'http://localhost:3000')
        .set('Cookie', [`${ADMIN_SESSION_COOKIE_NAME}=token-admin`])
        .send({
          endpoint: 'https://fcm.googleapis.com/fcm/send/brand-new-device',
          keys: { p256dh: 'secret-p256dh-val', auth: 'secret-auth-val' },
          deviceLabel: 'Front Desk Chrome',
        })
        .expect(201);

      const body = regRes.body as Record<string, unknown>;
      expect(body.p256dh).toBeUndefined();
      expect(body.auth).toBeUndefined();
      expect(JSON.stringify(body)).not.toContain('secret-p256dh-val');
      expect(JSON.stringify(body)).not.toContain('secret-auth-val');
    });

    it('blocks SSRF targets, malformed inputs, unknown body fields, and CSRF origin violations over HTTP', async () => {
      for (const badEndpoint of [
        'https://127.0.0.1/push',
        'https://169.254.169.254/latest/meta-data',
        'https://10.0.0.1/hook',
        'https://[::1]/push',
        'https://localhost:3001/api',
        'https://user:pass@fcm.googleapis.com/fcm/send/1',
        'https://fcm.googleapis.com:8443/fcm/send/1',
        'https://evil.example.com/webhook',
      ]) {
        await request(httpServer)
          .post('/api/admin/notifications/push/subscriptions')
          .set('Origin', 'http://localhost:3000')
          .set('Cookie', [`${ADMIN_SESSION_COOKIE_NAME}=token-super`])
          .send({
            endpoint: badEndpoint,
            keys: { p256dh: 'k', auth: 'a' },
          })
          .expect(400);
      }
      expect(createPushSubMock).not.toHaveBeenCalled();

      await request(httpServer)
        .post('/api/admin/notifications/mark-all-read')
        .set('Cookie', [`${ADMIN_SESSION_COOKIE_NAME}=token-super`])
        .send({})
        .expect(403);

      await request(httpServer)
        .post('/api/admin/notifications/mark-all-read')
        .set('Origin', 'https://evil.example.com')
        .set('Cookie', [`${ADMIN_SESSION_COOKIE_NAME}=token-super`])
        .send({})
        .expect(403);

      await request(httpServer)
        .patch('/api/admin/notifications/not-a-uuid/read')
        .set('Origin', 'http://localhost:3000')
        .set('Cookie', [`${ADMIN_SESSION_COOKIE_NAME}=token-super`])
        .expect(400);

      await request(httpServer)
        .post('/api/admin/notifications/mark-all-read')
        .set('Origin', 'http://localhost:3000')
        .set('Cookie', [`${ADMIN_SESSION_COOKIE_NAME}=token-super`])
        .send({ adminUserId: adminUser.id })
        .expect(400);

      await request(httpServer)
        .get(`/api/admin/notifications?cursor=${'a'.repeat(513)}`)
        .set('Cookie', [`${ADMIN_SESSION_COOKIE_NAME}=token-super`])
        .expect(400);

      const nonUuidCursor = Buffer.from(
        JSON.stringify({
          createdAt: '2026-11-28T12:00:00.000Z',
          id: 'non-uuid-id',
        }),
      ).toString('base64url');
      await request(httpServer)
        .get(`/api/admin/notifications?cursor=${nonUuidCursor}`)
        .set('Cookie', [`${ADMIN_SESSION_COOKIE_NAME}=token-super`])
        .expect(400);

      const badJsonRes = await request(httpServer)
        .post('/api/admin/notifications/mark-all-read')
        .set('Origin', 'http://localhost:3000')
        .set('Cookie', [`${ADMIN_SESSION_COOKIE_NAME}=token-super`])
        .set('Content-Type', 'application/json')
        .send('{bad-json')
        .expect(400);
      expect(badJsonRes.text).not.toContain('at Function');
      expect(badJsonRes.text).not.toContain('node_modules');
    });

    it('enforces per-route @Throttle limits on replay endpoint (429 after 10 requests)', async () => {
      for (let i = 0; i < 10; i++) {
        await request(httpServer)
          .post(`/api/admin/notifications/outbox/${failedOutboxId}/replay`)
          .set('Origin', 'http://localhost:3000')
          .set('Cookie', [`${ADMIN_SESSION_COOKIE_NAME}=token-super`])
          .expect(200);
      }

      await request(httpServer)
        .post(`/api/admin/notifications/outbox/${failedOutboxId}/replay`)
        .set('Origin', 'http://localhost:3000')
        .set('Cookie', [`${ADMIN_SESSION_COOKIE_NAME}=token-super`])
        .expect(429);
    });
  });

  describe('G5 Customer PII Minimization & Zero-Secret Logging', () => {
    beforeEach(() => {
      jest.useFakeTimers();
      jest.setSystemTime(new Date('2026-10-14T10:00:00Z'));
    });

    afterEach(() => {
      jest.useRealTimers();
      jest.restoreAllMocks();
      process.env = originalEnv;
    });

    it('omits customerPhone, customerEmail, and notes from NotificationOutbox payload and all PII from Web Push payloads and logs', async () => {
      const logMessages: string[] = [];
      for (const method of ['log', 'warn', 'error', 'debug'] as const) {
        jest
          .spyOn(Logger.prototype, method)
          .mockImplementation((msg: unknown, ...rest: unknown[]) => {
            logMessages.push(JSON.stringify([msg, ...rest]));
          });
      }

      const enqueueMock = jest.fn().mockResolvedValue({
        enqueued: true,
        deduplicationKey: 'appt:created:appt-sec-1',
      });
      const mockOutbox = {
        enqueueInTransaction: enqueueMock,
      };

      const mockTx = {
        $executeRawUnsafe: jest.fn(),
        customer: {
          upsert: jest.fn().mockResolvedValue({
            id: 'cust-sec-1',
            email: 'secret-customer@example.com',
          }),
        },
        appointment: {
          findUnique: jest.fn().mockResolvedValue(null),
          findMany: jest.fn().mockResolvedValue([]),
          aggregate: jest.fn().mockResolvedValue({ _sum: { partySize: 0 } }),
          create: jest.fn().mockResolvedValue({
            id: 'appt-sec-1',
            customerName: 'Secret Customer Alice',
            customerPhone: '(704) 555-9876',
            startAt: new Date('2026-10-15T14:00:00.000Z'),
            endAt: new Date('2026-10-15T15:10:00.000Z'),
            partySize: 1,
            createdAt: new Date('2026-10-14T10:00:05.000Z'),
          }),
        },
        policyAgreement: {
          create: jest.fn().mockResolvedValue({ id: 'pa-sec-1' }),
        },
      };

      const mockPrisma = {
        service: {
          findMany: jest.fn().mockResolvedValue([
            {
              id: 'svc-1',
              name: 'Manicure',
              durationMinutes: 60,
              price: 50,
              isActive: true,
            },
          ]),
        },
        businessSettings: {
          findFirst: jest.fn().mockResolvedValue({
            id: 'settings-1',
            timezone: 'America/New_York',
            globalServiceBufferMinutes: 10,
            totalCapacity: 5,
            minAdvanceBookingMinutes: 120,
            maxAdvanceBookingDays: 30,
          }),
        },
        businessHour: {
          findUnique: jest.fn().mockResolvedValue({
            dayOfWeek: 'THURSDAY',
            isClosed: false,
            openTime: '09:00',
            closeTime: '17:00',
          }),
        },
        appointment: {
          findUnique: jest.fn().mockResolvedValue(null),
        },
        $transaction: jest.fn((cb: (tx: typeof mockTx) => Promise<unknown>) =>
          cb(mockTx),
        ),
      } as unknown as PrismaService;

      const appointmentsService = new AppointmentsService(
        mockPrisma,
        new PoliciesService(mockPrisma),
        mockOutbox as unknown as NotificationOutboxService,
        { publish: jest.fn(), subscribe: jest.fn(() => () => {}) },
      );

      const bookingDto: CreateAppointmentDto = {
        startAt: '2026-10-15T14:00:00Z',
        idempotencyKey: 'idem-sec-1',
        customerName: 'Secret Customer Alice',
        customerPhone: '(704) 555-9876',
        customerEmail: 'secret-customer@example.com',
        notes: 'VIP door code 4321',
        partySize: 1,
        guests: [{ guestIndex: 1, services: [{ serviceId: 'svc-1' }] }],
        acceptedTerms: true,
        clientPolicyVersion: CURRENT_TOS_VERSION,
      };

      await appointmentsService.createAppointment(bookingDto);

      expect(enqueueMock).toHaveBeenCalledTimes(1);
      const firstCall = enqueueMock.mock.calls[0] as [
        unknown,
        { payload: Record<string, unknown> },
      ];
      const outboxPayload = firstCall[1].payload;
      const outboxSerialized = JSON.stringify(outboxPayload);
      expect(outboxSerialized).not.toContain('555-9876');
      expect(outboxSerialized).not.toContain('7045559876');
      expect(outboxSerialized).not.toContain('secret-customer@example.com');
      expect(outboxSerialized).not.toContain('VIP door code 4321');
      expect(outboxPayload.customerPhone).toBeUndefined();
      expect(outboxPayload.customerEmail).toBeUndefined();

      const formatter = new NotificationContentFormatter();
      const storedContent = formatter.format(
        NOTIFICATION_EVENT_TYPES.APPOINTMENT_CREATED,
        {
          appointmentId: '11111111-1111-4000-8000-000000000099',
          customerName: 'Secret Customer Alice',
          customerPhone: '(704) 555-9876',
          customerEmail: 'secret-customer@example.com',
          notes: 'VIP door code 4321',
          startAt: '2026-10-15T14:00:00.000Z',
          partySize: 1,
          serviceCount: 1,
        },
      );

      expect(storedContent.body).not.toContain('Secret Customer Alice');
      expect(storedContent.body).not.toContain('555-9876');
      expect(storedContent.body).not.toContain('secret-customer@example.com');
      expect(storedContent.body).not.toContain('VIP door code 4321');
      expect(storedContent.entityId).toBe(
        '11111111-1111-4000-8000-000000000099',
      );
      expect(storedContent.metadata).toEqual({
        url: '/admin/appointments',
        appointmentId: '11111111-1111-4000-8000-000000000099',
      });

      const webPushSender = new WebPushSenderService();
      const pushPayload = webPushSender.buildWirePayload({
        id: '11111111-1111-4000-8000-000000000010',
        eventType: 'APPOINTMENT_CREATED',
        category: NotificationCategory.APPOINTMENT,
        title: storedContent.title,
        body: storedContent.body,
        entityType: storedContent.entityType,
        entityId: storedContent.entityId,
      });

      const pushSerialized = JSON.stringify(pushPayload);
      expect(pushPayload.body).toBe(
        'New appointment received. Open Admin to view details.',
      );
      expect(pushPayload.entityId).toBe('11111111-1111-4000-8000-000000000099');
      expect(pushPayload.url).toBe('/admin/appointments');
      expect(pushSerialized).not.toContain('Secret Customer Alice');
      expect(pushSerialized).not.toContain('555-9876');
      expect(pushSerialized).not.toContain('secret-customer@example.com');
      expect(pushSerialized).not.toContain('VIP door code 4321');

      const combinedLogs = logMessages.join('\n');
      expect(combinedLogs).not.toContain('Secret Customer Alice');
      expect(combinedLogs).not.toContain('555-9876');
      expect(combinedLogs).not.toContain('secret-customer@example.com');
      expect(combinedLogs).not.toContain('VIP door code 4321');
    });
  });
});
