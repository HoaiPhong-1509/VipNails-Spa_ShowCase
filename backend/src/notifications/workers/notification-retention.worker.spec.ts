import {
  NotificationRetentionWorker,
  getNextRetentionRunAt,
} from './notification-retention.worker';
import { NotificationRetentionService } from '../services/notification-retention.service';
import { NotificationOpsEventsService } from '../services/notification-ops-events.service';

describe('NotificationRetentionWorker (Phase H2 Health & Visibility)', () => {
  let worker: NotificationRetentionWorker;
  let retentionServiceMock: {
    cleanExpiredRecords: jest.Mock;
  };
  let opsEvents: NotificationOpsEventsService;
  const originalEnv = process.env;

  beforeEach(() => {
    jest.useFakeTimers();
    process.env = { ...originalEnv };
    delete process.env.NOTIFICATION_RETENTION_ENABLED;
    opsEvents = new NotificationOpsEventsService();

    retentionServiceMock = {
      cleanExpiredRecords: jest.fn().mockResolvedValue({
        executed: true,
        deletedCounts: {
          outbox: 0,
          deliveries: 0,
          notifications: 0,
          subscriptions: 0,
        },
        batchesExecuted: 1,
        batchLimitReached: false,
        durationMs: 10,
      }),
    };

    worker = new NotificationRetentionWorker(
      retentionServiceMock as unknown as NotificationRetentionService,
      opsEvents,
    );
  });

  afterEach(() => {
    worker.onModuleDestroy();
    jest.useRealTimers();
    process.env = originalEnv;
    jest.restoreAllMocks();
  });

  describe('getNextRetentionRunAt (America/New_York 04:30 & DST)', () => {
    it('schedules same day 04:30 America/New_York if not yet reached', () => {
      // 2026-06-15 08:00:00Z = 04:00 EDT (-04:00)
      const now = new Date('2026-06-15T08:00:00.000Z');
      const { nextRunUtc, businessDate } = getNextRetentionRunAt(now);

      expect(businessDate).toBe('2026-06-15');
      expect(nextRunUtc.toISOString()).toBe('2026-06-15T08:30:00.000Z');
    });

    it('advances to next day 04:30 America/New_York after 04:30 has passed', () => {
      // 2026-06-15 09:00:00Z = 05:00 EDT (-04:00)
      const now = new Date('2026-06-15T09:00:00.000Z');
      const { nextRunUtc, businessDate } = getNextRetentionRunAt(now);

      expect(businessDate).toBe('2026-06-16');
      expect(nextRunUtc.toISOString()).toBe('2026-06-16T08:30:00.000Z');
    });

    it('prevents duplicate same-day run when timer fires milliseconds early', () => {
      // 2026-06-15 08:29:59.995Z = 04:29:59.995 EDT
      const now = new Date('2026-06-15T08:29:59.995Z');
      const { nextRunUtc, businessDate } = getNextRetentionRunAt(
        now,
        '2026-06-15',
      );

      expect(businessDate).toBe('2026-06-16');
      expect(nextRunUtc.toISOString()).toBe('2026-06-16T08:30:00.000Z');
    });

    it('handles US DST Spring Forward (2026-03-08 02:00 EST -> 03:00 EDT)', () => {
      // After Mar 7 04:30 EST -> next run is Mar 8 04:30 EDT (= 08:30Z, 23h interval)
      const now = new Date('2026-03-07T10:00:00.000Z');
      const { nextRunUtc, businessDate } = getNextRetentionRunAt(now);

      expect(businessDate).toBe('2026-03-08');
      expect(nextRunUtc.toISOString()).toBe('2026-03-08T08:30:00.000Z');
    });

    it('handles US DST Fall Back (2026-11-01 02:00 EDT -> 01:00 EST)', () => {
      // After Oct 31 04:30 EDT -> next run is Nov 1 04:30 EST (= 09:30Z, 25h interval)
      const now = new Date('2026-10-31T10:00:00.000Z');
      const { nextRunUtc, businessDate } = getNextRetentionRunAt(now);

      expect(businessDate).toBe('2026-11-01');
      expect(nextRunUtc.toISOString()).toBe('2026-11-01T09:30:00.000Z');
    });
  });

  it('should remain DISABLED by default when NOTIFICATION_RETENTION_ENABLED is not set', () => {
    worker.onModuleInit();

    jest.advanceTimersByTime(48 * 60 * 60 * 1000);

    expect(retentionServiceMock.cleanExpiredRecords).not.toHaveBeenCalled();
  });

  it('should remain DISABLED if NOTIFICATION_RETENTION_ENABLED is set to "false" or anything other than "true"', () => {
    process.env.NOTIFICATION_RETENTION_ENABLED = 'false';
    worker.onModuleInit();

    jest.advanceTimersByTime(48 * 60 * 60 * 1000);

    expect(retentionServiceMock.cleanExpiredRecords).not.toHaveBeenCalled();
  });

  it('should schedule and execute daily at 04:30 America/New_York when NOTIFICATION_RETENTION_ENABLED="true"', async () => {
    process.env.NOTIFICATION_RETENTION_ENABLED = 'true';
    // 2026-06-15 08:00:00Z = 04:00 EDT -> 30 minutes until 04:30 EDT
    jest.setSystemTime(new Date('2026-06-15T08:00:00.000Z'));

    worker.onModuleInit();

    // Advance 29 minutes: not yet 04:30
    jest.advanceTimersByTime(29 * 60 * 1000);
    await Promise.resolve();
    expect(retentionServiceMock.cleanExpiredRecords).not.toHaveBeenCalled();

    // Advance 1 more minute -> triggers 2026-06-15 04:30 EDT
    await jest.advanceTimersByTimeAsync(60 * 1000);
    expect(retentionServiceMock.cleanExpiredRecords).toHaveBeenCalledTimes(1);

    // Advance 24 hours -> triggers 2026-06-16 04:30 EDT
    await jest.advanceTimersByTimeAsync(24 * 60 * 60 * 1000);
    expect(retentionServiceMock.cleanExpiredRecords).toHaveBeenCalledTimes(2);
  });

  it('should recover and keep daily schedule if a retention cycle rejects', async () => {
    process.env.NOTIFICATION_RETENTION_ENABLED = 'true';
    jest.setSystemTime(new Date('2026-06-15T08:29:00.000Z'));
    retentionServiceMock.cleanExpiredRecords
      .mockRejectedValueOnce(new Error('Temporary DB outage'))
      .mockResolvedValueOnce({
        executed: true,
        deletedCounts: {
          outbox: 0,
          deliveries: 0,
          notifications: 0,
          subscriptions: 0,
        },
        durationMs: 5,
      });

    worker.onModuleInit();

    await jest.advanceTimersByTimeAsync(60 * 1000);
    expect(retentionServiceMock.cleanExpiredRecords).toHaveBeenCalledTimes(1);

    await jest.advanceTimersByTimeAsync(24 * 60 * 60 * 1000);
    expect(retentionServiceMock.cleanExpiredRecords).toHaveBeenCalledTimes(2);
  });

  it('should prevent overlapping executions if a cycle is already running', async () => {
    let resolveFirstRun: (val: any) => void = () => {};
    retentionServiceMock.cleanExpiredRecords.mockImplementationOnce(
      () =>
        new Promise((res) => {
          resolveFirstRun = res;
        }),
    );

    const firstPromise = worker.executeRetentionCycle('2026-06-15');
    await worker.executeRetentionCycle('2026-06-15');

    expect(retentionServiceMock.cleanExpiredRecords).toHaveBeenCalledTimes(1);

    resolveFirstRun({
      executed: true,
      deletedCounts: {
        outbox: 0,
        deliveries: 0,
        notifications: 0,
        subscriptions: 0,
      },
      batchesExecuted: 1,
      batchLimitReached: false,
      durationMs: 1,
    });
    await firstPromise;
  });

  it('captures RetentionCleanResult deletedCounts, batchCount, durationMs, and BATCH_LIMIT_REACHED cleanly', async () => {
    process.env.NOTIFICATION_RETENTION_ENABLED = 'true';
    jest.setSystemTime(new Date('2026-06-15T08:30:00.000Z'));

    // First cycle hits BATCH_LIMIT_REACHED
    retentionServiceMock.cleanExpiredRecords.mockResolvedValueOnce({
      executed: true,
      reason: 'BATCH_LIMIT_REACHED',
      deletedCounts: {
        outbox: 50000,
        deliveries: 10000,
        notifications: 0,
        subscriptions: 0,
      },
      batchesExecuted: 50,
      batchLimitReached: true,
      durationMs: 420,
    });

    await worker.executeRetentionCycle(
      '2026-06-15',
      new Date('2026-06-15T08:30:00.000Z'),
    );

    const warnStatus = worker.getWorkerStatus();
    expect(warnStatus.workerName).toBe('retention');
    expect(warnStatus.status).toBe('WARNING');
    expect(warnStatus.lastDurationMs).toBe(420);
    expect(warnStatus.retention).toMatchObject({
      lastScheduledBusinessDate: '2026-06-15',
      lastExecutionStatus: 'BATCH_LIMIT_REACHED',
      lastBatchCount: 50,
      batchLimitReached: true,
      remainingBacklog: true,
      lastDeletedCounts: {
        outbox: 50000,
        deliveries: 10000,
        notifications: 0,
        subscriptions: 0,
      },
    });
    expect(
      opsEvents
        .getRecentEvents()
        .events.some((e) => e.event === 'retention.batch_limit_reached'),
    ).toBe(true);

    // Subsequent full clean run recovers status -> HEALTHY and populates lastSuccessAt
    retentionServiceMock.cleanExpiredRecords.mockResolvedValueOnce({
      executed: true,
      deletedCounts: {
        outbox: 2,
        deliveries: 4,
        notifications: 1,
        subscriptions: 0,
      },
      batchesExecuted: 1,
      batchLimitReached: false,
      durationMs: 35,
    });
    // Ensure scheduler timer exists so running check passes
    (worker as any).hasInitialized = true;
    (worker as any).scheduleTimer = setTimeout(() => {}, 1000);

    await worker.executeRetentionCycle(
      '2026-06-16',
      new Date('2026-06-16T08:30:00.000Z'),
    );

    const healthyStatus = worker.getWorkerStatus();
    expect(healthyStatus.status).toBe('HEALTHY');
    expect(healthyStatus.lastSuccessAt).not.toBeNull();
    expect(healthyStatus.retention).toMatchObject({
      lastExecutionStatus: 'EXECUTED',
      lastBatchCount: 1,
      batchLimitReached: false,
      remainingBacklog: null,
    });
  });

  it('tracks retention cycle failure with sanitized error category and recovers cleanly', async () => {
    process.env.NOTIFICATION_RETENTION_ENABLED = 'true';
    (worker as any).hasInitialized = true;
    (worker as any).scheduleTimer = setTimeout(() => {}, 1000);

    retentionServiceMock.cleanExpiredRecords.mockRejectedValueOnce(
      new Error('P1001: Database timeout on host postgres://internal'),
    );

    await worker.executeRetentionCycle('2026-06-15');
    const failedStatus = worker.getWorkerStatus();
    expect(failedStatus.status).toBe('DEGRADED');
    expect(failedStatus.lastErrorCategory).toBe('DATABASE_ERROR');
    expect(failedStatus.consecutiveFailures).toBe(1);
    expect(failedStatus.retention?.lastExecutionStatus).toBe('FAILED');
    expect(JSON.stringify(failedStatus)).not.toContain('postgres://internal');
  });

  it('distinguishes intentionally disabled retention clearly in getWorkerStatus', () => {
    delete process.env.NOTIFICATION_RETENTION_ENABLED;
    worker.onModuleInit();

    const status = worker.getWorkerStatus();
    expect(status.enabled).toBe(false);
    expect(status.running).toBe(false);
    expect(status.status).toBe('DISABLED');
    expect(status.disabledReason).toBe('ENV_FLAG');
    expect(status.retention?.lastExecutionStatus).toBe('NEVER_RUN');
  });
});
