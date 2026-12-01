import {
  AlertEvaluationInput,
  NotificationAlertEvaluatorService,
} from './notification-alert-evaluator.service';
import type { WorkerHealthSnapshot } from '../contracts/worker-health.contract';

function makeWorker(
  workerName: 'outbox' | 'push' | 'retention',
  overrides: Partial<WorkerHealthSnapshot> = {},
): WorkerHealthSnapshot {
  const nowIso = new Date().toISOString();
  return {
    workerName,
    enabled: true,
    running: true,
    status: 'HEALTHY',
    disabledReason: null,
    lastPollAt: nowIso,
    lastRunAt: null,
    lastSuccessAt: null,
    lastErrorAt: null,
    lastErrorCategory: null,
    lastErrorCode: null,
    consecutiveFailures: 0,
    lastDurationMs: 5,
    currentBacklog: null,
    startedAt: nowIso,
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
            lastScheduledRunAt: nowIso,
            lastScheduledBusinessDate: '2026-11-28',
            lastStartedAt: nowIso,
            lastCompletedAt: nowIso,
            lastExecutionStatus: 'EXECUTED',
            lastDeletedCounts: {
              outbox: 0,
              deliveries: 0,
              notifications: 0,
              subscriptions: 0,
            },
            lastBatchCount: 1,
            batchLimitReached: false,
            consecutiveBatchLimitHits: 0,
            remainingBacklog: false,
            timezone: 'America/New_York',
            scheduleTime: '04:30',
            nextRunAtUtc: nowIso,
          }
        : null,
    ...overrides,
  };
}

function makeHealthyInput(
  now: Date = new Date('2026-11-28T12:00:00.000Z'),
  overrides: Partial<AlertEvaluationInput> = {},
): AlertEvaluationInput {
  return {
    now,
    outboxPendingCount: 0,
    oldestPendingOutboxAgeSeconds: 0,
    pushRetryCount: 0,
    pushFailed1hCount: 0,
    vapidAuth401_403Count1h: 0,
    consecutiveVapidAuthErrors: 0,
    outboxWorker: makeWorker('outbox', {
      lastPollAt: new Date(now.getTime() - 2000).toISOString(),
      startedAt: new Date(now.getTime() - 120_000).toISOString(),
    }),
    pushWorker: makeWorker('push', {
      lastPollAt: new Date(now.getTime() - 2000).toISOString(),
      startedAt: new Date(now.getTime() - 120_000).toISOString(),
    }),
    retentionWorker: makeWorker('retention', {
      enabled: false,
      running: false,
      status: 'DISABLED',
      disabledReason: 'ENV_FLAG',
      lastPollAt: null,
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
    retentionRemainingBacklogAny: null,
    ...overrides,
  };
}

describe('NotificationAlertEvaluatorService (Phase H3 H-D5 Rules)', () => {
  let evaluator: NotificationAlertEvaluatorService;

  beforeEach(() => {
    evaluator = new NotificationAlertEvaluatorService();
  });

  const findRule = (
    res: ReturnType<NotificationAlertEvaluatorService['evaluate']>,
    code: string,
  ) => res.alerts.find((a) => a.code === code)!;

  it('returns HEALTHY overall when queues are clear, active workers poll cleanly, and disabled retention suppresses false alerts', () => {
    const res = evaluator.evaluate(makeHealthyInput());
    expect(res.overallStatus).toBe('HEALTHY');
    expect(res.alerts).toHaveLength(8);
    expect(findRule(res, 'RETENTION_BATCH_LIMIT').status).toBe('DISABLED');
    expect(findRule(res, 'WORKER_OUTBOX_HEALTH').status).toBe('HEALTHY');
    expect(findRule(res, 'WORKER_PUSH_HEALTH').status).toBe('HEALTHY');
  });

  it('evaluates Outbox PENDING boundaries strictly (19 HEALTHY, 20 WARNING, 99 WARNING, 100 CRITICAL)', () => {
    expect(
      findRule(
        evaluator.evaluate(
          makeHealthyInput(undefined, {
            outboxPendingCount: 19,
            oldestPendingOutboxAgeSeconds: 10,
          }),
        ),
        'OUTBOX_PENDING_BACKLOG',
      ).status,
    ).toBe('HEALTHY');
    expect(
      findRule(
        evaluator.evaluate(
          makeHealthyInput(undefined, {
            outboxPendingCount: 20,
            oldestPendingOutboxAgeSeconds: 10,
          }),
        ),
        'OUTBOX_PENDING_BACKLOG',
      ).status,
    ).toBe('WARNING');
    expect(
      findRule(
        evaluator.evaluate(
          makeHealthyInput(undefined, {
            outboxPendingCount: 99,
            oldestPendingOutboxAgeSeconds: 10,
          }),
        ),
        'OUTBOX_PENDING_BACKLOG',
      ).status,
    ).toBe('WARNING');
    const crit = evaluator.evaluate(
      makeHealthyInput(undefined, {
        outboxPendingCount: 100,
        oldestPendingOutboxAgeSeconds: 10,
      }),
    );
    expect(findRule(crit, 'OUTBOX_PENDING_BACKLOG').status).toBe('CRITICAL');
    expect(crit.overallStatus).toBe('CRITICAL');
  });

  it('evaluates Oldest Pending Outbox Age boundaries (59s HEALTHY, 60s WARNING, 299s WARNING, 300s CRITICAL)', () => {
    expect(
      findRule(
        evaluator.evaluate(
          makeHealthyInput(undefined, {
            outboxPendingCount: 1,
            oldestPendingOutboxAgeSeconds: 59,
          }),
        ),
        'OUTBOX_OLDEST_PENDING_AGE',
      ).status,
    ).toBe('HEALTHY');
    expect(
      findRule(
        evaluator.evaluate(
          makeHealthyInput(undefined, {
            outboxPendingCount: 1,
            oldestPendingOutboxAgeSeconds: 60,
          }),
        ),
        'OUTBOX_OLDEST_PENDING_AGE',
      ).status,
    ).toBe('WARNING');
    expect(
      findRule(
        evaluator.evaluate(
          makeHealthyInput(undefined, {
            outboxPendingCount: 1,
            oldestPendingOutboxAgeSeconds: 299,
          }),
        ),
        'OUTBOX_OLDEST_PENDING_AGE',
      ).status,
    ).toBe('WARNING');
    expect(
      findRule(
        evaluator.evaluate(
          makeHealthyInput(undefined, {
            outboxPendingCount: 1,
            oldestPendingOutboxAgeSeconds: 300,
          }),
        ),
        'OUTBOX_OLDEST_PENDING_AGE',
      ).status,
    ).toBe('CRITICAL');
  });

  it('evaluates Push RETRY boundaries (14 HEALTHY, 15 WARNING, 49 WARNING, 50 CRITICAL)', () => {
    expect(
      findRule(
        evaluator.evaluate(makeHealthyInput(undefined, { pushRetryCount: 14 })),
        'PUSH_RETRY_BACKLOG',
      ).status,
    ).toBe('HEALTHY');
    expect(
      findRule(
        evaluator.evaluate(makeHealthyInput(undefined, { pushRetryCount: 15 })),
        'PUSH_RETRY_BACKLOG',
      ).status,
    ).toBe('WARNING');
    expect(
      findRule(
        evaluator.evaluate(makeHealthyInput(undefined, { pushRetryCount: 49 })),
        'PUSH_RETRY_BACKLOG',
      ).status,
    ).toBe('WARNING');
    expect(
      findRule(
        evaluator.evaluate(makeHealthyInput(undefined, { pushRetryCount: 50 })),
        'PUSH_RETRY_BACKLOG',
      ).status,
    ).toBe('CRITICAL');
  });

  it('evaluates Push FAILED 1h boundaries (4 HEALTHY, 5 WARNING, 14 WARNING, 15 CRITICAL)', () => {
    expect(
      findRule(
        evaluator.evaluate(
          makeHealthyInput(undefined, { pushFailed1hCount: 4 }),
        ),
        'PUSH_FAILED_1H_SPIKE',
      ).status,
    ).toBe('HEALTHY');
    expect(
      findRule(
        evaluator.evaluate(
          makeHealthyInput(undefined, { pushFailed1hCount: 5 }),
        ),
        'PUSH_FAILED_1H_SPIKE',
      ).status,
    ).toBe('WARNING');
    expect(
      findRule(
        evaluator.evaluate(
          makeHealthyInput(undefined, { pushFailed1hCount: 14 }),
        ),
        'PUSH_FAILED_1H_SPIKE',
      ).status,
    ).toBe('WARNING');
    expect(
      findRule(
        evaluator.evaluate(
          makeHealthyInput(undefined, { pushFailed1hCount: 15 }),
        ),
        'PUSH_FAILED_1H_SPIKE',
      ).status,
    ).toBe('CRITICAL');
  });

  it('evaluates VAPID 401/403 strictly from verified metrics/counters (>=1 CRITICAL)', () => {
    expect(
      findRule(
        evaluator.evaluate(
          makeHealthyInput(undefined, {
            vapidAuth401_403Count1h: 0,
            consecutiveVapidAuthErrors: 0,
          }),
        ),
        'VAPID_AUTH_ERROR',
      ).status,
    ).toBe('HEALTHY');
    expect(
      findRule(
        evaluator.evaluate(
          makeHealthyInput(undefined, {
            vapidAuth401_403Count1h: 1,
            consecutiveVapidAuthErrors: 0,
          }),
        ),
        'VAPID_AUTH_ERROR',
      ).status,
    ).toBe('CRITICAL');
    expect(
      findRule(
        evaluator.evaluate(
          makeHealthyInput(undefined, {
            vapidAuth401_403Count1h: 0,
            consecutiveVapidAuthErrors: 1,
          }),
        ),
        'VAPID_AUTH_ERROR',
      ).status,
    ).toBe('CRITICAL');
  });

  it('distinguishes idle healthy workers from stalled workers using pollIntervalMs and lastPollAt, and suppresses disabled/not-configured workers', () => {
    const now = new Date('2026-11-28T12:05:00.000Z');

    // Idle outbox worker with lastRunAt=null, pollIntervalMs=25s -> stall threshold = max(60s, 75s) = 75s
    const nonStalledCustom = evaluator.evaluate(
      makeHealthyInput(now, {
        outboxWorker: makeWorker('outbox', {
          pollIntervalMs: 25_000,
          lastRunAt: null,
          lastSuccessAt: null,
          lastPollAt: new Date(now.getTime() - 74_000).toISOString(),
        }),
      }),
    );
    expect(findRule(nonStalledCustom, 'WORKER_OUTBOX_HEALTH').status).toBe(
      'HEALTHY',
    );

    // Crosses 75s stall threshold -> WARNING
    const stalledCustom = evaluator.evaluate(
      makeHealthyInput(now, {
        outboxWorker: makeWorker('outbox', {
          pollIntervalMs: 25_000,
          lastPollAt: new Date(now.getTime() - 75_000).toISOString(),
        }),
      }),
    );
    expect(findRule(stalledCustom, 'WORKER_OUTBOX_HEALTH').status).toBe(
      'WARNING',
    );

    // >=3 consecutive failures or STOPPED -> CRITICAL
    const critFailures = evaluator.evaluate(
      makeHealthyInput(now, {
        pushWorker: makeWorker('push', {
          status: 'DEGRADED',
          consecutiveFailures: 3,
          lastPollAt: new Date(now.getTime() - 2000).toISOString(),
        }),
      }),
    );
    expect(findRule(critFailures, 'WORKER_PUSH_HEALTH').status).toBe(
      'CRITICAL',
    );

    // DISABLED or NOT_CONFIGURED never trigger stall/failure alert
    const disabledPush = evaluator.evaluate(
      makeHealthyInput(now, {
        pushWorker: makeWorker('push', {
          enabled: false,
          running: false,
          status: 'NOT_CONFIGURED',
          disabledReason: 'MISSING_VAPID_CONFIG',
          lastPollAt: null,
          startedAt: null,
        }),
      }),
    );
    expect(findRule(disabledPush, 'WORKER_PUSH_HEALTH').status).toBe(
      'NOT_CONFIGURED',
    );
    expect(findRule(disabledPush, 'WORKER_PUSH_HEALTH').active).toBe(false);
    expect(findRule(disabledPush, 'VAPID_AUTH_ERROR').status).toBe(
      'NOT_CONFIGURED',
    );
  });

  it('evaluates retention BATCH_LIMIT_REACHED: 1st hit WARNING, repeated or lingering backlog CRITICAL', () => {
    const now = new Date('2026-11-28T12:00:00.000Z');

    const singleHit = evaluator.evaluate(
      makeHealthyInput(now, {
        retentionWorker: makeWorker('retention', {
          status: 'WARNING',
          retention: {
            lastScheduledRunAt: now.toISOString(),
            lastScheduledBusinessDate: '2026-11-28',
            lastStartedAt: now.toISOString(),
            lastCompletedAt: now.toISOString(),
            lastExecutionStatus: 'BATCH_LIMIT_REACHED',
            lastDeletedCounts: {
              outbox: 50000,
              deliveries: 0,
              notifications: 0,
              subscriptions: 0,
            },
            lastBatchCount: 50,
            batchLimitReached: true,
            consecutiveBatchLimitHits: 1,
            remainingBacklog: false,
            timezone: 'America/New_York',
            scheduleTime: '04:30',
            nextRunAtUtc: '2026-11-29T09:30:00.000Z',
          },
        }),
        retentionRemainingBacklogAny: false,
      }),
    );
    expect(findRule(singleHit, 'RETENTION_BATCH_LIMIT').status).toBe('WARNING');

    const repeatedHit = evaluator.evaluate(
      makeHealthyInput(now, {
        retentionWorker: makeWorker('retention', {
          status: 'WARNING',
          retention: {
            lastScheduledRunAt: now.toISOString(),
            lastScheduledBusinessDate: '2026-11-28',
            lastStartedAt: now.toISOString(),
            lastCompletedAt: now.toISOString(),
            lastExecutionStatus: 'BATCH_LIMIT_REACHED',
            lastDeletedCounts: {
              outbox: 50000,
              deliveries: 0,
              notifications: 0,
              subscriptions: 0,
            },
            lastBatchCount: 50,
            batchLimitReached: true,
            consecutiveBatchLimitHits: 2,
            remainingBacklog: true,
            timezone: 'America/New_York',
            scheduleTime: '04:30',
            nextRunAtUtc: '2026-11-29T09:30:00.000Z',
          },
        }),
        retentionRemainingBacklogAny: true,
      }),
    );
    expect(findRule(repeatedHit, 'RETENTION_BATCH_LIMIT').status).toBe(
      'CRITICAL',
    );
  });

  it('returns UNKNOWN (never HEALTHY or fake zero) when metrics are null or workers uninitialized', () => {
    const res = evaluator.evaluate({
      outboxPendingCount: null,
      oldestPendingOutboxAgeSeconds: null,
      pushRetryCount: null,
      pushFailed1hCount: null,
      vapidAuth401_403Count1h: null,
      consecutiveVapidAuthErrors: null,
      outboxWorker: null,
      pushWorker: makeWorker('push', {
        status: 'UNKNOWN',
        lastPollAt: null,
        startedAt: null,
      }),
      retentionWorker: null,
      retentionRemainingBacklogAny: null,
    });

    expect(res.overallStatus).toBe('UNKNOWN');
    for (const alert of res.alerts) {
      expect(alert.status).toBe('UNKNOWN');
      expect(alert.active).toBe(false);
    }
  });

  it('avoids duplicate alerts for identical condition and preserves triggeredAt until recovery', () => {
    const t1 = new Date('2026-11-28T12:00:00.000Z');
    const t2 = new Date('2026-11-28T12:01:00.000Z');
    const t3 = new Date('2026-11-28T12:02:00.000Z');

    const res1 = evaluator.evaluate(
      makeHealthyInput(t1, { pushRetryCount: 20 }),
    );
    const res2 = evaluator.evaluate(
      makeHealthyInput(t2, { pushRetryCount: 55 }),
    );
    const alert1 = findRule(res1, 'PUSH_RETRY_BACKLOG');
    const alert2 = findRule(res2, 'PUSH_RETRY_BACKLOG');

    expect(
      res2.alerts.filter((a) => a.code === 'PUSH_RETRY_BACKLOG'),
    ).toHaveLength(1);
    expect(alert1.status).toBe('WARNING');
    expect(alert2.status).toBe('CRITICAL');
    expect(alert2.triggeredAt).toBe(t1.toISOString());

    // Recovery resets triggeredAt
    const res3 = evaluator.evaluate(
      makeHealthyInput(t3, { pushRetryCount: 0 }),
    );
    const alert3 = findRule(res3, 'PUSH_RETRY_BACKLOG');
    expect(alert3.status).toBe('HEALTHY');
    expect(alert3.triggeredAt).toBeNull();

    // Re-trigger after recovery must assign a NEW activation timestamp (t4)
    const t4 = new Date('2026-11-28T12:05:00.000Z');
    const res4 = evaluator.evaluate(
      makeHealthyInput(t4, { pushRetryCount: 25 }),
    );
    const alert4 = findRule(res4, 'PUSH_RETRY_BACKLOG');
    expect(alert4.status).toBe('WARNING');
    expect(alert4.triggeredAt).toBe(t4.toISOString());
    expect(alert4.triggeredAt).not.toBe(t1.toISOString());
  });
});
