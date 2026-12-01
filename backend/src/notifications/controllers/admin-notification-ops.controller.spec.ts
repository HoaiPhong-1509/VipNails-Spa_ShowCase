import { INestApplication, ValidationPipe } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { ThrottlerModule } from '@nestjs/throttler';
import {
  OutboxStatus,
  PushDeliveryStatus,
  Role,
  SubscriptionStatus,
} from '@prisma/client';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AuthService } from '../../auth/auth.service';
import { ADMIN_SESSION_COOKIE_NAME } from '../../auth/constants/auth.constants';
import { AdminAuthGuard } from '../../auth/guards/admin-auth.guard';
import { RolesGuard } from '../../auth/guards/roles.guard';
import { AppThrottlerGuard } from '../../common/guards/app-throttler.guard';
import { CsrfGuard } from '../../common/guards/csrf.guard';
import { PrismaService } from '../../prisma/prisma.service';
import { AdminNotificationOpsController } from './admin-notification-ops.controller';
import { NOTIFICATION_EVENT_TYPES } from '../contracts/notification-events';
import { AdminNotificationOpsService } from '../services/admin-notification-ops.service';
import { NotificationAlertEvaluatorService } from '../services/notification-alert-evaluator.service';
import { NotificationOpsEventsService } from '../services/notification-ops-events.service';
import { NotificationOutboxWorker } from '../workers/notification-outbox.worker';
import { PushDeliveryWorker } from '../workers/push-delivery.worker';
import { NotificationRetentionWorker } from '../workers/notification-retention.worker';
import { WebPushSenderService } from '../services/web-push-sender.service';
import { PushDeliveryProcessorService } from '../services/push-delivery-processor.service';
import { SystemAlertEscalationService } from '../services/system-alert-escalation.service';

interface MockPrismaHttpOps {
  $transaction: jest.Mock;
  notificationOutbox: {
    findMany: jest.Mock;
    groupBy: jest.Mock;
    count: jest.Mock;
    findFirst: jest.Mock;
    update: jest.Mock;
    updateMany: jest.Mock;
  };
  pushDelivery: {
    findMany: jest.Mock;
    findUnique: jest.Mock;
    groupBy: jest.Mock;
    count: jest.Mock;
    findFirst: jest.Mock;
    update: jest.Mock;
    updateMany: jest.Mock;
  };
  notification: {
    findFirst: jest.Mock;
  };
  pushSubscription: {
    findFirst: jest.Mock;
    groupBy: jest.Mock;
  };
}

describe('AdminNotificationOpsController HTTP RBAC, Validation & Sanitization (Phase H3)', () => {
  let app: INestApplication;
  let httpServer: App;
  let mockPrisma: MockPrismaHttpOps;
  let retentionServiceCleanMock: jest.Mock;
  const originalEnv = process.env;

  beforeEach(async () => {
    process.env = {
      ...originalEnv,
      NODE_ENV: 'development',
      APP_ORIGIN: 'http://localhost:3000',
    };

    const mockAuthService = {
      validateSessionWithId: jest.fn((token: string) => {
        if (token === 'token-super') {
          return Promise.resolve({
            sessionId: 'sess-super',
            user: {
              id: '11111111-1111-4000-8000-000000000001',
              email: 'super@example.com',
              role: Role.SUPER_ADMIN,
            },
          });
        }
        if (token === 'token-admin') {
          return Promise.resolve({
            sessionId: 'sess-admin',
            user: {
              id: '11111111-1111-4000-8000-000000000002',
              email: 'admin@example.com',
              role: Role.ADMIN,
            },
          });
        }
        if (token === 'token-manager') {
          return Promise.resolve({
            sessionId: 'sess-manager',
            user: {
              id: '11111111-1111-4000-8000-000000000003',
              email: 'manager@example.com',
              role: Role.MANAGER,
            },
          });
        }
        return Promise.resolve(null);
      }),
    };

    const now = new Date();
    mockPrisma = {
      $transaction: jest.fn(
        async (cb: (tx: MockPrismaHttpOps) => Promise<unknown>) =>
          cb(mockPrisma),
      ),
      notificationOutbox: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: '44444444-4444-4000-8000-000000000001',
            eventType: NOTIFICATION_EVENT_TYPES.APPOINTMENT_CREATED,
            status: OutboxStatus.FAILED,
            retryCount: 3,
            maxRetries: 3,
            lastError:
              'Error calling https://secret.example.com for customer@pii.com',
            scheduledAt: now,
            claimedAt: null,
            claimExpiresAt: null,
            processedAt: null,
            failedAt: now,
            createdAt: now,
            updatedAt: now,
          },
        ]),
        groupBy: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
        findFirst: jest.fn().mockResolvedValue(null),
        update: jest.fn(),
        updateMany: jest.fn(),
      },
      pushDelivery: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: '55555555-5555-4000-8000-000000000001',
            notificationId: '66666666-6666-4000-8000-000000000001',
            status: PushDeliveryStatus.FAILED,
            attemptCount: 1,
            maxAttempts: 3,
            responseStatusCode: 502,
            lastError:
              '[AMBIGUOUS_DELIVERY] Bad gateway for https://fcm.googleapis.com/fcm/send/secretEndpointToken',
            lastAttemptAt: now,
            nextAttemptAt: null,
            acceptedAt: null,
            finalizedAt: now,
            claimedAt: null,
            claimExpiresAt: null,
            createdAt: now,
            updatedAt: now,
            notification: {
              eventType: NOTIFICATION_EVENT_TYPES.SYSTEM_BACKUP_FAILED,
              category: 'SYSTEM',
            },
            pushSubscription: {
              status: SubscriptionStatus.ACTIVE,
              deviceLabel: 'Super Admin Phone',
              endpoint:
                'https://fcm.googleapis.com/fcm/send/secretEndpointToken',
              adminUser: { role: Role.SUPER_ADMIN },
            },
          },
        ]),
        findUnique: jest.fn().mockResolvedValue(null),
        groupBy: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
        findFirst: jest.fn().mockResolvedValue(null),
        update: jest.fn(),
        updateMany: jest.fn(),
      },
      notification: {
        findFirst: jest.fn().mockResolvedValue(null),
      },
      pushSubscription: {
        findFirst: jest.fn().mockResolvedValue(null),
        groupBy: jest.fn().mockResolvedValue([]),
      },
    };

    retentionServiceCleanMock = jest.fn();

    const opsEvents = new NotificationOpsEventsService();
    opsEvents.recordEvent({
      event: 'worker.started',
      severity: 'INFO',
      workerName: 'outbox',
      details: {
        pollIntervalMs: 5000,
        endpoint: 'https://must-strip.example.com/secret',
      },
    });

    const moduleRef = await Test.createTestingModule({
      imports: [ThrottlerModule.forRoot([{ ttl: 60000, limit: 100 }])],
      controllers: [AdminNotificationOpsController],
      providers: [
        AdminAuthGuard,
        RolesGuard,
        NotificationAlertEvaluatorService,
        AdminNotificationOpsService,
        { provide: NotificationOpsEventsService, useValue: opsEvents },
        {
          provide: NotificationOutboxWorker,
          useValue: {
            getWorkerStatus: () => ({
              workerName: 'outbox',
              enabled: true,
              running: true,
              status: 'HEALTHY',
              disabledReason: null,
              lastPollAt: now.toISOString(),
              lastRunAt: null,
              lastSuccessAt: null,
              lastErrorAt: null,
              lastErrorCategory: null,
              lastErrorCode: null,
              consecutiveFailures: 0,
              lastDurationMs: 4,
              currentBacklog: null,
              startedAt: now.toISOString(),
              stoppedAt: null,
              updatedAt: now.toISOString(),
              isRunning: false,
              isShuttingDown: false,
              pollIntervalMs: 5000,
              lastBatchCounts: null,
              retention: null,
            }),
          },
        },
        {
          provide: PushDeliveryWorker,
          useValue: {
            getWorkerStatus: () => ({
              workerName: 'push',
              enabled: true,
              running: true,
              status: 'HEALTHY',
              disabledReason: null,
              lastPollAt: now.toISOString(),
              lastRunAt: null,
              lastSuccessAt: null,
              lastErrorAt: null,
              lastErrorCategory: null,
              lastErrorCode: null,
              consecutiveFailures: 0,
              lastDurationMs: 4,
              currentBacklog: null,
              startedAt: now.toISOString(),
              stoppedAt: null,
              updatedAt: now.toISOString(),
              isRunning: false,
              isShuttingDown: false,
              pollIntervalMs: 3000,
              lastBatchCounts: null,
              retention: null,
            }),
          },
        },
        {
          provide: NotificationRetentionWorker,
          useValue: {
            cleanExpiredRecords: retentionServiceCleanMock,
            getWorkerStatus: () => ({
              workerName: 'retention',
              enabled: false,
              running: false,
              status: 'DISABLED',
              disabledReason: 'ENV_FLAG',
              lastPollAt: null,
              lastRunAt: null,
              lastSuccessAt: null,
              lastErrorAt: null,
              lastErrorCategory: null,
              lastErrorCode: null,
              consecutiveFailures: 0,
              lastDurationMs: null,
              currentBacklog: null,
              startedAt: null,
              stoppedAt: null,
              updatedAt: now.toISOString(),
              isRunning: false,
              isShuttingDown: false,
              pollIntervalMs: null,
              lastBatchCounts: null,
              retention: {
                lastScheduledRunAt: null,
                lastScheduledBusinessDate: null,
                lastStartedAt: null,
                lastCompletedAt: null,
                lastExecutionStatus: 'NEVER_RUN',
                lastDeletedCounts: null,
                lastBatchCount: null,
                batchLimitReached: null,
                consecutiveBatchLimitHits: 0,
                remainingBacklog: null,
                timezone: 'America/New_York',
                scheduleTime: '04:30',
                nextRunAtUtc: '2026-11-29T09:30:00.000Z',
              },
            }),
          },
        },
        {
          provide: WebPushSenderService,
          useValue: {
            isConfigured: () => true,
            getPublicKey: () => 'pub-only',
          },
        },
        {
          provide: PushDeliveryProcessorService,
          useValue: { getConsecutiveVapidAuthErrors: () => 0 },
        },
        {
          provide: SystemAlertEscalationService,
          useValue: { isSmtpConfigured: () => true },
        },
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

  const opsPaths = [
    '/api/admin/notifications/ops/summary',
    '/api/admin/notifications/ops/workers',
    '/api/admin/notifications/ops/outbox',
    '/api/admin/notifications/ops/deliveries',
    '/api/admin/notifications/ops/events',
    '/api/admin/notifications/ops/retention',
  ];

  it('rejects unauthenticated requests (401) and ADMIN / MANAGER roles (403) across ALL operational endpoints', async () => {
    for (const path of opsPaths) {
      await request(httpServer).get(path).expect(401);

      await request(httpServer)
        .get(path)
        .set('Cookie', [`${ADMIN_SESSION_COOKIE_NAME}=token-admin`])
        .expect(403);

      await request(httpServer)
        .get(path)
        .set('Cookie', [`${ADMIN_SESSION_COOKIE_NAME}=token-manager`])
        .expect(403);
    }
  });

  it('allows SUPER_ADMIN (200) on ALL operational endpoints with zero sensitive data leaks and zero mutations', async () => {
    for (const path of opsPaths) {
      const res = await request(httpServer)
        .get(path)
        .set('Cookie', [`${ADMIN_SESSION_COOKIE_NAME}=token-super`])
        .expect(200);

      const serialized = JSON.stringify(res.body);
      expect(serialized).not.toContain('secret.example.com');
      expect(serialized).not.toContain('customer@pii.com');
      expect(serialized).not.toContain('https://fcm.googleapis.com');
      expect(serialized).not.toContain('secretEndpointToken');
      expect(serialized).not.toContain('must-strip.example.com');
    }

    // Verify monitoring endpoints remained 100% read-only
    expect(mockPrisma.notificationOutbox.update).not.toHaveBeenCalled();
    expect(mockPrisma.notificationOutbox.updateMany).not.toHaveBeenCalled();
    expect(mockPrisma.pushDelivery.update).not.toHaveBeenCalled();
    expect(mockPrisma.pushDelivery.updateMany).not.toHaveBeenCalled();
    expect(retentionServiceCleanMock).not.toHaveBeenCalled();
  });

  it('validates DTO query bounds and rejects malformed filters, cursors, or unknown params with 400', async () => {
    await request(httpServer)
      .get('/api/admin/notifications/ops/outbox?limit=101')
      .set('Cookie', [`${ADMIN_SESSION_COOKIE_NAME}=token-super`])
      .expect(400);

    await request(httpServer)
      .get('/api/admin/notifications/ops/deliveries?cursor=not-valid-cursor')
      .set('Cookie', [`${ADMIN_SESSION_COOKIE_NAME}=token-super`])
      .expect(400);

    await request(httpServer)
      .get('/api/admin/notifications/ops/events?limit=201')
      .set('Cookie', [`${ADMIN_SESSION_COOKIE_NAME}=token-super`])
      .expect(400);

    await request(httpServer)
      .get('/api/admin/notifications/ops/outbox?unexpectedParam=1')
      .set('Cookie', [`${ADMIN_SESSION_COOKIE_NAME}=token-super`])
      .expect(400);
  });

  it('H4 POST acknowledge: enforces SUPER_ADMIN-only RBAC, reason length, atomic 409 idempotency, and sanitized response', async () => {
    const delId = '55555555-5555-4000-8000-000000000001';
    const ackPath = `/api/admin/notifications/ops/deliveries/${delId}/acknowledge`;

    // Auth & RBAC
    await request(httpServer)
      .post(ackPath)
      .set('Origin', 'http://localhost:3000')
      .send({ reason: 'Operator reviewed logs' })
      .expect(401);

    for (const cookie of ['token-admin', 'token-manager']) {
      await request(httpServer)
        .post(ackPath)
        .set('Origin', 'http://localhost:3000')
        .set('Cookie', [`${ADMIN_SESSION_COOKIE_NAME}=${cookie}`])
        .send({ reason: 'Operator reviewed logs' })
        .expect(403);
    }

    // DTO Validation (empty, trimmed < 5, > 300, invalid UUID)
    for (const badReason of ['', '   ', 'abcd', 'a'.repeat(301)]) {
      await request(httpServer)
        .post(ackPath)
        .set('Origin', 'http://localhost:3000')
        .set('Cookie', [`${ADMIN_SESSION_COOKIE_NAME}=token-super`])
        .send({ reason: badReason })
        .expect(400);
    }

    await request(httpServer)
      .post('/api/admin/notifications/ops/deliveries/not-a-uuid/acknowledge')
      .set('Origin', 'http://localhost:3000')
      .set('Cookie', [`${ADMIN_SESSION_COOKIE_NAME}=token-super`])
      .send({ reason: 'Operator reviewed logs' })
      .expect(400);

    // Stateful ambiguous record in DB
    let currentLastError =
      '[AMBIGUOUS_DELIVERY] Post-write timeout against https://fcm.googleapis.com/fcm/send/secretEndpointToken';
    mockPrisma.pushDelivery.findUnique.mockImplementation(() =>
      Promise.resolve({
        id: delId,
        notificationId: '66666666-6666-4000-8000-000000000001',
        status: PushDeliveryStatus.FAILED,
        lastError: currentLastError,
        attemptCount: 1,
        responseStatusCode: null,
        finalizedAt: new Date(),
      }),
    );
    mockPrisma.pushDelivery.updateMany.mockImplementation(
      (args: { data: { lastError: string } }) => {
        if (currentLastError.startsWith('[AMBIGUOUS_DELIVERY][ACKNOWLEDGED]')) {
          return Promise.resolve({ count: 0 });
        }
        currentLastError = args.data.lastError;
        return Promise.resolve({ count: 1 });
      },
    );

    // 1st SUPER_ADMIN POST -> 200 OK preserving FAILED and withholding secrets/raw endpoint
    const res1 = await request(httpServer)
      .post(ackPath)
      .set('Origin', 'http://localhost:3000')
      .set('Cookie', [`${ADMIN_SESSION_COOKIE_NAME}=token-super`])
      .send({ reason: '  Verified manual delivery status cleanly  ' })
      .expect(200);

    const ackBody = res1.body as {
      status: string;
      isAmbiguous: boolean;
      isAcknowledged: boolean;
      outcome: string;
    };
    expect(ackBody.status).toBe(PushDeliveryStatus.FAILED);
    expect(ackBody.isAmbiguous).toBe(true);
    expect(ackBody.isAcknowledged).toBe(true);
    expect(ackBody.outcome).toBe('ACKNOWLEDGED_NO_RESEND');
    expect(JSON.stringify(res1.body)).not.toContain('secretEndpointToken');
    expect(JSON.stringify(res1.body)).not.toContain(
      'https://fcm.googleapis.com',
    );

    // 2nd POST -> 409 Conflict
    await request(httpServer)
      .post(ackPath)
      .set('Origin', 'http://localhost:3000')
      .set('Cookie', [`${ADMIN_SESSION_COOKIE_NAME}=token-super`])
      .send({ reason: 'Duplicate click' })
      .expect(409);
  });
});
