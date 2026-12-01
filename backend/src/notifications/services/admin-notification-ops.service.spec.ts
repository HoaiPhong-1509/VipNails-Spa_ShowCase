import {
  BadRequestException,
  ConflictException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  NotificationCategory,
  OutboxStatus,
  PushDeliveryStatus,
  Role,
  SubscriptionStatus,
} from '@prisma/client';
import { AdminNotificationOpsService } from './admin-notification-ops.service';
import { NotificationAlertEvaluatorService } from './notification-alert-evaluator.service';
import { NotificationOpsEventsService } from './notification-ops-events.service';
import { PrismaService } from '../../prisma/prisma.service';
import { NOTIFICATION_EVENT_TYPES } from '../contracts/notification-events';
import type { WorkerHealthSnapshot } from '../contracts/worker-health.contract';
import type { NotificationOutboxWorker } from '../workers/notification-outbox.worker';
import type { PushDeliveryWorker } from '../workers/push-delivery.worker';
import type { NotificationRetentionWorker } from '../workers/notification-retention.worker';
import type { WebPushSenderService } from './web-push-sender.service';
import type { PushDeliveryProcessorService } from './push-delivery-processor.service';
import type { SystemAlertEscalationService } from './system-alert-escalation.service';

function makeWorkerSnapshot(
  workerName: 'outbox' | 'push' | 'retention',
  overrides: Partial<WorkerHealthSnapshot> = {},
): WorkerHealthSnapshot {
  const nowIso = new Date().toISOString();
  return {
    workerName,
    enabled: workerName !== 'retention',
    running: workerName !== 'retention',
    status: workerName === 'retention' ? 'DISABLED' : 'HEALTHY',
    disabledReason: workerName === 'retention' ? 'ENV_FLAG' : null,
    lastPollAt: workerName === 'retention' ? null : nowIso,
    lastRunAt: null,
    lastSuccessAt: null,
    lastErrorAt: null,
    lastErrorCategory: null,
    lastErrorCode: null,
    consecutiveFailures: 0,
    lastDurationMs: 5,
    currentBacklog: null,
    startedAt: workerName === 'retention' ? null : nowIso,
    stoppedAt: null,
    updatedAt: nowIso,
    isRunning: false,
    isShuttingDown: false,
    pollIntervalMs:
      workerName === 'push' ? 3000 : workerName === 'outbox' ? 5000 : null,
    lastBatchCounts: null,
    retention:
      workerName === 'retention'
        ? {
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
          }
        : null,
    ...overrides,
  };
}

interface MockPrismaOps {
  $transaction: jest.Mock;
  notificationOutbox: {
    findMany: jest.Mock;
    groupBy: jest.Mock;
    count: jest.Mock;
    findFirst: jest.Mock;
  };
  pushDelivery: {
    findMany: jest.Mock;
    findUnique: jest.Mock;
    updateMany: jest.Mock;
    groupBy: jest.Mock;
    count: jest.Mock;
    findFirst: jest.Mock;
  };
  notification: {
    findFirst: jest.Mock;
  };
  pushSubscription: {
    findFirst: jest.Mock;
    groupBy: jest.Mock;
  };
}

describe('AdminNotificationOpsService (Phase H3 Operational Queries & Probes)', () => {
  let service: AdminNotificationOpsService;
  let prismaMock: MockPrismaOps;
  let opsEvents: NotificationOpsEventsService;
  let evaluator: NotificationAlertEvaluatorService;
  let outboxWorkerMock: { getWorkerStatus: jest.Mock };
  let pushWorkerMock: { getWorkerStatus: jest.Mock };
  let retentionWorkerMock: { getWorkerStatus: jest.Mock };
  let webPushSenderMock: { isConfigured: jest.Mock; getPublicKey: jest.Mock };
  let pushProcessorMock: { getConsecutiveVapidAuthErrors: jest.Mock };
  let escalationMock: { isSmtpConfigured: jest.Mock };

  beforeEach(() => {
    const basePushDelivery = {
      findMany: jest.fn().mockResolvedValue([]),
      findUnique: jest.fn().mockResolvedValue(null),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      groupBy: jest.fn().mockResolvedValue([]),
      count: jest.fn().mockResolvedValue(0),
      findFirst: jest.fn().mockResolvedValue(null),
    };
    prismaMock = {
      $transaction: jest.fn(
        async (cb: (tx: MockPrismaOps) => Promise<unknown>) => cb(prismaMock),
      ),
      notificationOutbox: {
        findMany: jest.fn().mockResolvedValue([]),
        groupBy: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
        findFirst: jest.fn().mockResolvedValue(null),
      },
      pushDelivery: basePushDelivery,
      notification: {
        findFirst: jest.fn().mockResolvedValue(null),
      },
      pushSubscription: {
        findFirst: jest.fn().mockResolvedValue(null),
        groupBy: jest.fn().mockResolvedValue([]),
      },
    };

    opsEvents = new NotificationOpsEventsService();
    evaluator = new NotificationAlertEvaluatorService();
    outboxWorkerMock = {
      getWorkerStatus: jest.fn(() => makeWorkerSnapshot('outbox')),
    };
    pushWorkerMock = {
      getWorkerStatus: jest.fn(() => makeWorkerSnapshot('push')),
    };
    retentionWorkerMock = {
      getWorkerStatus: jest.fn(() => makeWorkerSnapshot('retention')),
    };
    webPushSenderMock = {
      isConfigured: jest.fn().mockReturnValue(true),
      getPublicKey: jest.fn().mockReturnValue('public-key-only'),
    };
    pushProcessorMock = {
      getConsecutiveVapidAuthErrors: jest.fn().mockReturnValue(0),
    };
    escalationMock = {
      isSmtpConfigured: jest.fn().mockReturnValue(true),
    };

    service = new AdminNotificationOpsService(
      prismaMock as unknown as PrismaService,
      evaluator,
      opsEvents,
      outboxWorkerMock as unknown as NotificationOutboxWorker,
      pushWorkerMock as unknown as PushDeliveryWorker,
      retentionWorkerMock as unknown as NotificationRetentionWorker,
      webPushSenderMock as unknown as WebPushSenderService,
      pushProcessorMock as unknown as PushDeliveryProcessorService,
      escalationMock as unknown as SystemAlertEscalationService,
    );
  });

  it('lists Outbox with pagination, filters, summary, oldest age, and zero raw payload/PII leaks', async () => {
    const t1 = new Date('2026-11-28T11:55:00.000Z');
    const t2 = new Date('2026-11-28T11:50:00.000Z');
    prismaMock.notificationOutbox.findMany.mockResolvedValue([
      {
        id: '11111111-1111-4000-8000-000000000001',
        eventType: NOTIFICATION_EVENT_TYPES.APPOINTMENT_CREATED,
        status: OutboxStatus.FAILED,
        retryCount: 3,
        maxRetries: 3,
        lastError:
          'Failed reaching https://internal-host.local/hook for customer jane@example.com\n    at Line1',
        scheduledAt: t1,
        claimedAt: null,
        claimExpiresAt: null,
        processedAt: null,
        failedAt: t1,
        createdAt: t1,
        updatedAt: t1,
      },
      {
        id: '11111111-1111-4000-8000-000000000002',
        eventType: NOTIFICATION_EVENT_TYPES.SYSTEM_BACKUP_FAILED,
        status: OutboxStatus.CLAIMED,
        retryCount: 1,
        maxRetries: 3,
        lastError: null,
        scheduledAt: t2,
        claimedAt: t2,
        claimExpiresAt: new Date(Date.now() - 10_000),
        processedAt: null,
        failedAt: null,
        createdAt: t2,
        updatedAt: t2,
      },
    ]);
    prismaMock.notificationOutbox.groupBy.mockResolvedValue([
      { status: OutboxStatus.PENDING, _count: { id: 4 } },
      { status: OutboxStatus.FAILED, _count: { id: 1 } },
    ]);
    prismaMock.notificationOutbox.count
      .mockResolvedValueOnce(2) // retryingPending
      .mockResolvedValueOnce(1); // expiredClaimedLeases
    prismaMock.notificationOutbox.findFirst.mockResolvedValue({
      createdAt: new Date(Date.now() - 95_000),
    });

    const res = await service.listOutbox({
      limit: 1,
      sortOrder: 'asc',
      status: OutboxStatus.FAILED,
    });

    // Ensures Prisma query explicitly omits payload & deduplicationKey
    const firstCallArgs = prismaMock.notificationOutbox.findMany.mock
      .calls[0] as [
      { select: Record<string, unknown>; take: number; orderBy: unknown[] },
    ];
    const findManyCall = firstCallArgs[0];
    expect(findManyCall.select.payload).toBeUndefined();
    expect(findManyCall.select.deduplicationKey).toBeUndefined();
    expect(findManyCall.take).toBe(2);
    expect(findManyCall.orderBy).toEqual([{ createdAt: 'asc' }, { id: 'asc' }]);

    expect(res.items).toHaveLength(1);
    expect(res.pagination.hasMore).toBe(true);
    expect(res.pagination.nextCursor).toEqual(expect.any(String));
    expect(res.items[0].category).toBe(NotificationCategory.APPOINTMENT);
    expect(res.items[0].sanitizedError).not.toContain('internal-host.local');
    expect(res.items[0].sanitizedError).not.toContain('jane@example.com');
    expect(res.items[0].sanitizedError).not.toContain('at Line1');
    expect(
      (res.items[0] as unknown as Record<string, unknown>).payload,
    ).toBeUndefined();

    expect(res.summary.counts.PENDING).toBe(4);
    expect(res.summary.counts.FAILED).toBe(1);
    expect(res.summary.counts.retryingPending).toBe(2);
    expect(res.summary.counts.expiredClaimedLeases).toBe(1);
    expect(res.summary.oldestPendingAgeSeconds).toBeGreaterThanOrEqual(90);
  });

  it('throws ServiceUnavailableException on outbox DB error and BadRequestException on invalid date range', async () => {
    await expect(
      service.listOutbox({
        limit: 20,
        sortOrder: 'desc',
        from: '2026-11-29T00:00:00.000Z',
        to: '2026-11-28T00:00:00.000Z',
      }),
    ).rejects.toThrow(BadRequestException);

    prismaMock.notificationOutbox.findMany.mockRejectedValueOnce(
      new Error('postgres://secret-db-password connection error'),
    );
    await expect(
      service.listOutbox({ limit: 20, sortOrder: 'desc' }),
    ).rejects.toThrow(ServiceUnavailableException);
  });

  it('distinguishes standard FAILED vs AMBIGUOUS_DELIVERY and strips subscription secrets/endpoints', async () => {
    const now = new Date();
    prismaMock.pushDelivery.findMany.mockResolvedValue([
      {
        id: '22222222-2222-4000-8000-000000000001',
        notificationId: '33333333-3333-4000-8000-000000000001',
        status: PushDeliveryStatus.FAILED,
        attemptCount: 2,
        maxAttempts: 3,
        responseStatusCode: 504,
        lastError:
          '[AMBIGUOUS_DELIVERY] Gateway timeout against https://fcm.googleapis.com/fcm/send/secretTokenABC123',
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
          category: NotificationCategory.SYSTEM,
        },
        pushSubscription: {
          status: SubscriptionStatus.ACTIVE,
          deviceLabel: 'Owner Chrome',
          endpoint: 'https://fcm.googleapis.com/fcm/send/secretTokenABC123',
          adminUser: { role: Role.SUPER_ADMIN },
        },
      },
      {
        id: '22222222-2222-4000-8000-000000000002',
        notificationId: '33333333-3333-4000-8000-000000000002',
        status: PushDeliveryStatus.FAILED,
        attemptCount: 1,
        maxAttempts: 3,
        responseStatusCode: 400,
        lastError: 'Bad request with p256dh=secretkeyvalue123',
        lastAttemptAt: now,
        nextAttemptAt: null,
        acceptedAt: null,
        finalizedAt: now,
        claimedAt: null,
        claimExpiresAt: null,
        createdAt: now,
        updatedAt: now,
        notification: {
          eventType: NOTIFICATION_EVENT_TYPES.APPOINTMENT_CREATED,
          category: NotificationCategory.APPOINTMENT,
        },
        pushSubscription: {
          status: SubscriptionStatus.ACTIVE,
          deviceLabel: 'Frontdesk iPad',
          endpoint: 'https://web.push.apple.com/sub/xyz987654',
          adminUser: { role: Role.ADMIN },
        },
      },
    ]);
    prismaMock.pushDelivery.groupBy.mockResolvedValue([
      { status: PushDeliveryStatus.FAILED, _count: { id: 5 } },
      { status: PushDeliveryStatus.RETRY, _count: { id: 2 } },
    ]);
    prismaMock.pushDelivery.count
      .mockResolvedValueOnce(2) // ambiguousFailed
      .mockResolvedValueOnce(1) // ambiguousUnacknowledged
      .mockResolvedValueOnce(4) // failedLast1h
      .mockResolvedValueOnce(1); // expiredClaimedLeases

    const res = await service.listDeliveries({
      limit: 20,
      sortOrder: 'desc',
    });

    const deliveryCallArgs = prismaMock.pushDelivery.findMany.mock.calls[0] as [
      {
        select: {
          pushSubscription: {
            select: {
              p256dh?: unknown;
              auth?: unknown;
              adminUser: { select: { email?: unknown } };
            };
          };
        };
      },
    ];
    const selectArg = deliveryCallArgs[0].select;
    expect(selectArg.pushSubscription.select.p256dh).toBeUndefined();
    expect(selectArg.pushSubscription.select.auth).toBeUndefined();
    expect(
      selectArg.pushSubscription.select.adminUser.select.email,
    ).toBeUndefined();

    expect(res.items[0].isAmbiguous).toBe(true);
    expect(res.items[0].isAcknowledged).toBe(false);
    expect(res.items[0].failureClassification).toBe('AMBIGUOUS_DELIVERY');
    expect(res.items[0].errorCategory).toBe('AMBIGUOUS_DELIVERY');
    expect(res.items[0].endpointHost).toBe('fcm.googleapis.com');
    expect(res.items[0].endpointSuffix).toBe('...ABC123');
    expect(res.items[0].sanitizedError).not.toContain('secretTokenABC123');

    expect(res.items[1].isAmbiguous).toBe(false);
    expect(res.items[1].failureClassification).toBe('FAILED');
    expect(res.items[1].sanitizedError).not.toContain('secretkeyvalue123');

    const serialized = JSON.stringify(res);
    expect(serialized).not.toContain('https://fcm.googleapis.com');
    expect(serialized).not.toContain('https://web.push.apple.com');

    expect(res.summary.counts.FAILED).toBe(5);
    expect(res.summary.counts.ambiguousFailed).toBe(2);
    expect(res.summary.counts.standardFailed).toBe(3);
    expect(res.summary.counts.ambiguousUnacknowledged).toBe(1);
    expect(res.summary.counts.failedLast1h).toBe(4);
    expect(res.summary.counts.expiredClaimedLeases).toBe(1);
  });

  it('returns retention DISABLED status clearly and preserves tri-state boolean | null backlog probes', async () => {
    // Outbox eligible exists, deliveries none, notifications probe throws (null), subscriptions none
    prismaMock.notificationOutbox.findFirst.mockResolvedValueOnce({
      id: 'old-1',
    });
    prismaMock.notification.findFirst.mockRejectedValueOnce(
      new Error('timeout'),
    );

    const res1 = await service.getRetentionStatus();
    expect(res1.enabled).toBe(false);
    expect(res1.state).toBe('DISABLED');
    expect(res1.remainingBacklog).toEqual({
      outbox: true,
      deliveries: false,
      notifications: null,
      subscriptions: false,
      anyEligibleBacklog: true,
      probeStatus: 'PARTIAL_UNAVAILABLE',
      backlogStatus: 'BACKLOG_PRESENT',
    });

    // When no probe is true and one probe fails, anyEligibleBacklog MUST be null (never false)
    prismaMock.notificationOutbox.findFirst.mockResolvedValue(null);
    prismaMock.pushDelivery.findFirst.mockRejectedValueOnce(
      new Error('db fail'),
    );
    const res2 = await service.getRetentionStatus();
    expect(res2.remainingBacklog.deliveries).toBeNull();
    expect(res2.remainingBacklog.anyEligibleBacklog).toBeNull();
    expect(res2.remainingBacklog.backlogStatus).toBe('UNKNOWN');
    expect(res2.remainingBacklog.probeStatus).toBe('PARTIAL_UNAVAILABLE');
  });

  it('returns operational events newest-first within 200 capacity and applies filters safely', () => {
    for (let i = 1; i <= 5; i++) {
      opsEvents.recordEvent({
        event: 'worker.batch.completed',
        severity: i % 2 === 0 ? 'WARN' : 'INFO',
        workerName: i % 2 === 0 ? 'push' : 'outbox',
        details: { seq: i },
      });
    }

    const res = service.getRecentEvents({
      limit: 2,
      workerName: 'push',
    });

    expect(res.capacity).toBe(200);
    expect(res.persistence).toBe('IN_MEMORY_SINCE_BOOT');
    expect(res.events).toHaveLength(2);
    expect(res.events[0].details.seq).toBe(4);
    expect(res.events[1].details.seq).toBe(2);
  });

  it('marks ops/summary UNKNOWN (never HEALTHY) when database telemetry queries reject', async () => {
    prismaMock.notificationOutbox.groupBy.mockRejectedValue(
      new Error('DB unreachable'),
    );
    prismaMock.notificationOutbox.findFirst.mockRejectedValue(
      new Error('DB unreachable'),
    );
    prismaMock.pushDelivery.groupBy.mockRejectedValue(
      new Error('DB unreachable'),
    );
    prismaMock.pushDelivery.count.mockRejectedValue(
      new Error('DB unreachable'),
    );

    const res = await service.getOpsSummary();
    expect(res.overallStatus).toBe('UNKNOWN');
    expect(res.telemetryStatus).toBe('PARTIAL_UNAVAILABLE');
    expect(res.queues.outbox.counts).toBeNull();
    expect(res.queues.deliveries.counts).toBeNull();
    expect(
      res.alerts.find((a) => a.code === 'OUTBOX_PENDING_BACKLOG')?.status,
    ).toBe('UNKNOWN');
  });

  it('clears active VAPID 401/403 alert once a newer ACCEPTED delivery proves recovery', async () => {
    const oldFail = new Date(Date.now() - 20 * 60 * 1000);
    const newerAccepted = new Date(Date.now() - 2 * 60 * 1000);

    prismaMock.pushDelivery.count
      .mockResolvedValueOnce(0) // expired leases
      .mockResolvedValueOnce(0) // ambiguous unack
      .mockResolvedValueOnce(1) // failed 1h
      .mockResolvedValueOnce(1); // vapid 401/403 1h count
    prismaMock.pushDelivery.findFirst
      .mockResolvedValueOnce({ finalizedAt: oldFail }) // latest 401/403
      .mockResolvedValueOnce({ acceptedAt: newerAccepted }); // newer ACCEPTED

    const summary = await service.getOpsSummary();
    const vapidAlert = summary.alerts.find(
      (a) => a.code === 'VAPID_AUTH_ERROR',
    );
    expect(vapidAlert?.status).toBe('HEALTHY');
    expect(summary.vapid.recentAuthFailureActive).toBe(false);
  });

  it('does NOT allow an older ACCEPTED delivery to clear a newer VAPID 401/403 failure', async () => {
    const olderAccepted = new Date(Date.now() - 25 * 60 * 1000);
    const newerFail = new Date(Date.now() - 2 * 60 * 1000);

    prismaMock.pushDelivery.count
      .mockResolvedValueOnce(0) // expired leases
      .mockResolvedValueOnce(0) // ambiguous unack
      .mockResolvedValueOnce(1) // failed 1h
      .mockResolvedValueOnce(1); // vapid 401/403 1h count
    prismaMock.pushDelivery.findFirst
      .mockResolvedValueOnce({ finalizedAt: newerFail }) // latest 401/403
      .mockResolvedValueOnce({ acceptedAt: olderAccepted }); // older ACCEPTED

    const summary = await service.getOpsSummary();
    const vapidAlert = summary.alerts.find(
      (a) => a.code === 'VAPID_AUTH_ERROR',
    );
    expect(vapidAlert?.status).toBe('CRITICAL');
    expect(summary.vapid.recentAuthFailureActive).toBe(true);
  });

  it('H4 acknowledgeAmbiguousDelivery: validates 404/409, preserves FAILED status, enforces concurrency fencing, and logs post-tx event cleanly', async () => {
    const delId = '77777777-7777-4000-8000-000000000001';
    const actorId = '11111111-1111-4000-8000-000000000001';
    const notifId = '88888888-8888-4000-8000-000000000001';

    // 1. Missing record -> 404 NotFoundException
    prismaMock.pushDelivery.findUnique.mockResolvedValueOnce(null);
    await expect(
      service.acknowledgeAmbiguousDelivery(delId, actorId, 'Verified manually'),
    ).rejects.toThrow(NotFoundException);

    // 2. Non-FAILED or non-ambiguous record -> 409 ConflictException
    prismaMock.pushDelivery.findUnique.mockResolvedValueOnce({
      id: delId,
      notificationId: notifId,
      status: PushDeliveryStatus.RETRY,
      lastError: null,
      attemptCount: 1,
      responseStatusCode: 503,
      finalizedAt: null,
    });
    await expect(
      service.acknowledgeAmbiguousDelivery(delId, actorId, 'Verified manually'),
    ).rejects.toThrow(ConflictException);

    prismaMock.pushDelivery.findUnique.mockResolvedValueOnce({
      id: delId,
      notificationId: notifId,
      status: PushDeliveryStatus.FAILED,
      lastError: 'Standard 400 payload error',
      attemptCount: 1,
      responseStatusCode: 400,
      finalizedAt: new Date(),
    });
    await expect(
      service.acknowledgeAmbiguousDelivery(delId, actorId, 'Verified manually'),
    ).rejects.toThrow(ConflictException);

    // 3. Concurrent two-operator acknowledgement simulation backed by stateful row
    let storedError =
      '[AMBIGUOUS_DELIVERY] Post-write timeout against https://fcm.googleapis.com/send/secretTokenABC';
    const finalizedAt = new Date('2026-11-28T10:00:00.000Z');
    prismaMock.pushDelivery.findUnique.mockImplementation(() =>
      Promise.resolve({
        id: delId,
        notificationId: notifId,
        status: PushDeliveryStatus.FAILED,
        lastError: storedError,
        attemptCount: 1,
        responseStatusCode: null,
        finalizedAt,
      }),
    );
    prismaMock.pushDelivery.updateMany.mockImplementation(
      (args: { data: { lastError: string } }) => {
        if (storedError.startsWith('[AMBIGUOUS_DELIVERY][ACKNOWLEDGED]')) {
          return Promise.resolve({ count: 0 });
        }
        storedError = args.data.lastError;
        return Promise.resolve({ count: 1 });
      },
    );

    const [firstAttempt, secondAttempt] = await Promise.allSettled([
      service.acknowledgeAmbiguousDelivery(
        delId,
        actorId,
        'Checked FCM quota and customer@example.com manually',
      ),
      service.acknowledgeAmbiguousDelivery(
        delId,
        actorId,
        'Second concurrent operator click',
      ),
    ]);

    const fulfilled = [firstAttempt, secondAttempt].filter(
      (r) => r.status === 'fulfilled',
    );
    const rejected = [firstAttempt, secondAttempt].filter(
      (r) => r.status === 'rejected',
    );
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0].reason).toBeInstanceOf(ConflictException);

    const ackResult = fulfilled[0].value;
    expect(ackResult.status).toBe(PushDeliveryStatus.FAILED);
    expect(ackResult.isAmbiguous).toBe(true);
    expect(ackResult.isAcknowledged).toBe(true);
    expect(ackResult.outcome).toBe('ACKNOWLEDGED_NO_RESEND');
    expect(ackResult.attemptCount).toBe(1);
    expect(JSON.stringify(ackResult)).not.toContain('secretTokenABC');
    expect(JSON.stringify(ackResult)).not.toContain('customer@example.com');

    // Update kept FAILED and did NOT mutate attemptCount, nextAttemptAt, or claim tokens
    const updateData = (
      prismaMock.pushDelivery.updateMany.mock.calls[0] as [
        { data: Record<string, unknown> },
      ]
    )[0].data;
    expect(updateData.status).toBeUndefined();
    expect(updateData.nextAttemptAt).toBeUndefined();

    // Structured ops event emitted strictly once for winner, sanitized
    const ackEvents = opsEvents
      .getRecentEvents()
      .events.filter((e) => e.event === 'ops.manual.ambiguous_acknowledged');
    expect(ackEvents).toHaveLength(1);
    expect(ackEvents[0].details.actorAdminId).toBe(actorId);
    expect(ackEvents[0].details.outcome).toBe('ACKNOWLEDGED_NO_RESEND');
    expect(String(ackEvents[0].details.reason)).not.toContain(
      'customer@example.com',
    );
  });
});
