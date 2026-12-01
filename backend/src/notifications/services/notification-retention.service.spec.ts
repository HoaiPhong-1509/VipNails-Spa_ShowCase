import { Logger } from '@nestjs/common';
import { NotificationRetentionService } from './notification-retention.service';
import { PrismaService } from '../../prisma/prisma.service';

interface RetentionLogPayload {
  event: string;
  reason?: string;
  cutoffsDays?: Record<string, number>;
  batchesExecuted?: number;
  deletedCounts?: Record<string, number>;
}

describe('NotificationRetentionService', () => {
  let service: NotificationRetentionService;
  let prismaMock: {
    $transaction: jest.Mock;
  };
  let txMock: {
    $queryRaw: jest.Mock;
    $executeRaw: jest.Mock;
  };
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = { ...originalEnv };
    delete process.env.RETENTION_NOTIFICATION_DAYS;
    delete process.env.RETENTION_OUTBOX_PROCESSED_DAYS;
    delete process.env.RETENTION_OUTBOX_FAILED_DAYS;
    delete process.env.RETENTION_DELIVERY_DAYS;
    delete process.env.RETENTION_SUBSCRIPTION_DAYS;

    txMock = {
      $queryRaw: jest.fn(),
      $executeRaw: jest.fn(),
    };
    prismaMock = {
      $transaction: jest.fn(
        async (cb: (tx: typeof txMock) => Promise<unknown>) => cb(txMock),
      ),
    };

    service = new NotificationRetentionService(
      prismaMock as unknown as PrismaService,
    );
  });

  afterEach(() => {
    process.env = originalEnv;
    jest.restoreAllMocks();
  });

  it('should skip retention run if PostgreSQL advisory lock cannot be acquired (is held by another process)', async () => {
    txMock.$queryRaw.mockResolvedValueOnce([{ locked: false }]);

    const res = await service.cleanExpiredRecords();

    expect(res.executed).toBe(false);
    expect(res.reason).toBe('LOCKED');
    expect(res.deletedCounts).toEqual({
      outbox: 0,
      deliveries: 0,
      notifications: 0,
      subscriptions: 0,
    });
    expect(txMock.$executeRaw).not.toHaveBeenCalled();
  });

  it('should execute cleanup with structured started/completed logs when advisory lock is acquired', async () => {
    const logSpy = jest.spyOn(Logger.prototype, 'log').mockImplementation();
    txMock.$queryRaw.mockResolvedValueOnce([{ locked: true }]);
    txMock.$executeRaw
      .mockResolvedValueOnce(5) // outbox
      .mockResolvedValueOnce(12) // deliveries
      .mockResolvedValueOnce(3) // notifications
      .mockResolvedValueOnce(2); // subscriptions

    const res = await service.cleanExpiredRecords();

    expect(res.executed).toBe(true);
    expect(res.deletedCounts).toEqual({
      outbox: 5,
      deliveries: 12,
      notifications: 3,
      subscriptions: 2,
    });
    expect(txMock.$executeRaw).toHaveBeenCalledTimes(4);

    const logPayloads = logSpy.mock.calls.map(
      (c) => JSON.parse(String(c[0])) as RetentionLogPayload,
    );
    expect(logPayloads[0]).toMatchObject({
      event: 'retention.cleanup.started',
      cutoffsDays: {
        notification: 180,
        outboxProcessed: 30,
        outboxFailed: 90,
        delivery: 30,
        subscription: 60,
      },
    });
    expect(logPayloads[1]).toMatchObject({
      event: 'retention.cleanup.completed',
      batchesExecuted: 1,
      deletedCounts: {
        outbox: 5,
        deliveries: 12,
        notifications: 3,
        subscriptions: 2,
      },
    });
  });

  it('should fallback safely to owner-approved defaults when env values are invalid or non-positive', async () => {
    const logSpy = jest.spyOn(Logger.prototype, 'log').mockImplementation();
    process.env.RETENTION_OUTBOX_PROCESSED_DAYS = 'invalid';
    process.env.RETENTION_OUTBOX_FAILED_DAYS = '0';
    process.env.RETENTION_NOTIFICATION_DAYS = '-5';
    process.env.RETENTION_DELIVERY_DAYS = '';
    process.env.RETENTION_SUBSCRIPTION_DAYS = 'NaN';

    txMock.$queryRaw.mockResolvedValueOnce([{ locked: true }]);
    txMock.$executeRaw.mockResolvedValue(0);

    const res = await service.cleanExpiredRecords();
    expect(res.executed).toBe(true);

    const started = JSON.parse(
      String(logSpy.mock.calls[0][0]),
    ) as RetentionLogPayload;
    expect(started.cutoffsDays).toEqual({
      notification: 180,
      outboxProcessed: 30,
      outboxFailed: 90,
      delivery: 30,
      subscription: 60,
    });
  });

  it('should run multiple batches and stop cleanly with LOCKED_MID_RUN if another process takes the lock between batches', async () => {
    const warnSpy = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    txMock.$queryRaw
      .mockResolvedValueOnce([{ locked: true }]) // batch 0
      .mockResolvedValueOnce([{ locked: false }]); // batch 1 preempted

    // batch 0 deletes full batchLimit=2 for outbox
    txMock.$executeRaw
      .mockResolvedValueOnce(2)
      .mockResolvedValueOnce(1)
      .mockResolvedValueOnce(0)
      .mockResolvedValueOnce(0);

    const res = await service.cleanExpiredRecords({ batchLimit: 2 });

    expect(res.executed).toBe(true);
    expect(res.reason).toBe('LOCKED_MID_RUN');
    expect(res.deletedCounts).toEqual({
      outbox: 2,
      deliveries: 1,
      notifications: 0,
      subscriptions: 0,
    });
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining('"reason":"LOCKED_MID_RUN"'),
    );
  });

  it('should stop at maxBatches with BATCH_LIMIT_REACHED when backlog exceeds safety ceiling', async () => {
    txMock.$queryRaw
      .mockResolvedValueOnce([{ locked: true }])
      .mockResolvedValueOnce([{ locked: true }]);

    txMock.$executeRaw.mockResolvedValue(2);

    const res = await service.cleanExpiredRecords({
      batchLimit: 2,
      maxBatches: 2,
    });

    expect(res.executed).toBe(true);
    expect(res.reason).toBe('BATCH_LIMIT_REACHED');
    expect(res.deletedCounts).toEqual({
      outbox: 4,
      deliveries: 4,
      notifications: 4,
      subscriptions: 4,
    });
  });

  it('should log sanitized structured error without raw credentials and rethrow when database transaction fails', async () => {
    const errSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation();
    prismaMock.$transaction.mockRejectedValueOnce(
      new Error('DB connection lost to postgres://user:secret@host:5432/db'),
    );

    await expect(service.cleanExpiredRecords()).rejects.toThrow(
      'DB connection lost',
    );
    const logged = String(errSpy.mock.calls[0][0]);
    expect(logged).toContain('"event":"retention.cleanup.failed"');
    expect(logged).toContain('"errorCategory":"DATABASE_ERROR"');
    expect(logged).not.toContain('postgres://');
    expect(logged).not.toContain('secret');
  });
});
