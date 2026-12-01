import { NotificationOutboxWorker } from './notification-outbox.worker';
import { NotificationOutboxProcessorService } from '../services/notification-outbox-processor.service';
import { NotificationOpsEventsService } from '../services/notification-ops-events.service';

describe('NotificationOutboxWorker (Phase H2 Health & Observability)', () => {
  let worker: NotificationOutboxWorker;
  let mockProcessor: any;
  let opsEvents: NotificationOpsEventsService;
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = { ...originalEnv };
    delete process.env.NOTIFICATION_WORKER_ENABLED;
    opsEvents = new NotificationOpsEventsService();
    mockProcessor = {
      claimBatch: jest.fn().mockResolvedValue([]),
      processBatch: jest.fn().mockResolvedValue({ processed: 0, failed: 0 }),
    };
    worker = new NotificationOutboxWorker(
      mockProcessor as unknown as NotificationOutboxProcessorService,
      opsEvents,
    );
  });

  afterEach(async () => {
    await worker.beforeApplicationShutdown();
    process.env = originalEnv;
  });

  it('initializes health snapshot accurately before module init and when disabled in test/env', () => {
    const preInit = worker.getWorkerStatus();
    expect(preInit.workerName).toBe('outbox');
    expect(preInit.enabled).toBe(false);
    expect(preInit.running).toBe(false);
    expect(preInit.status).toBe('DISABLED');
    expect(preInit.disabledReason).toBe('TEST_ENV');
    expect(preInit.lastPollAt).toBeNull();
    expect(preInit.lastRunAt).toBeNull();
    expect(preInit.lastSuccessAt).toBeNull();
    expect(preInit.lastDurationMs).toBeNull();
    expect(preInit.currentBacklog).toBeNull();
    expect(preInit.consecutiveFailures).toBe(0);

    process.env.NOTIFICATION_WORKER_ENABLED = 'false';
    const envDisabledWorker = new NotificationOutboxWorker(
      mockProcessor as unknown as NotificationOutboxProcessorService,
      opsEvents,
    );
    expect(envDisabledWorker.getWorkerStatus().disabledReason).toBe('ENV_FLAG');
  });

  it('distinguishes pre-init UNKNOWN status when enabled=true before onModuleInit', async () => {
    process.env.NOTIFICATION_WORKER_ENABLED = 'true';
    const enabledWorker = new NotificationOutboxWorker(
      mockProcessor as unknown as NotificationOutboxProcessorService,
      opsEvents,
    );
    const beforeInit = enabledWorker.getWorkerStatus();
    expect(beforeInit.enabled).toBe(true);
    expect(beforeInit.running).toBe(false);
    expect(beforeInit.status).toBe('UNKNOWN');
    expect(beforeInit.disabledReason).toBeNull();
    await enabledWorker.beforeApplicationShutdown();
  });

  it('does not start background polling automatically when NODE_ENV is test', () => {
    const loggerSpy = jest.spyOn((worker as any).logger, 'log');
    worker.onModuleInit();
    expect(loggerSpy).toHaveBeenCalledWith(expect.stringContaining('DISABLED'));
    expect(worker.getWorkerStatus().status).toBe('DISABLED');
  });

  it('empty poll updates lastPollAt and duration without advancing lastRunAt or lastSuccessAt', async () => {
    mockProcessor.claimBatch.mockResolvedValue([]);

    const claimedCount = await worker.pollOnce();
    expect(claimedCount).toBe(0);

    const status = worker.getWorkerStatus();
    expect(status.lastPollAt).not.toBeNull();
    expect(status.lastDurationMs).toEqual(expect.any(Number));
    expect(status.lastRunAt).toBeNull();
    expect(status.lastSuccessAt).toBeNull();
    expect(status.consecutiveFailures).toBe(0);
    // Idle empty polls do not flood the 200-event ring buffer
    expect(opsEvents.getRecentEvents().currentCount).toBe(0);
  });

  it('pollOnce claims and processes full successful batch, updating lastRunAt and lastSuccessAt', async () => {
    mockProcessor.claimBatch.mockResolvedValue([
      { id: 'item-1' },
      { id: 'item-2' },
    ]);
    mockProcessor.processBatch.mockResolvedValue({ processed: 2, failed: 0 });

    const claimedCount = await worker.pollOnce();

    expect(claimedCount).toBe(2);
    expect(mockProcessor.claimBatch).toHaveBeenCalledWith(20, 60000);
    expect(mockProcessor.processBatch).toHaveBeenCalledWith([
      { id: 'item-1' },
      { id: 'item-2' },
    ]);

    const status = worker.getWorkerStatus();
    expect(status.lastPollAt).not.toBeNull();
    expect(status.lastRunAt).not.toBeNull();
    expect(status.lastSuccessAt).not.toBeNull();
    expect(status.consecutiveFailures).toBe(0);
    expect(status.lastDurationMs).toEqual(expect.any(Number));
    expect(status.lastBatchCounts).toEqual({
      claimed: 2,
      succeeded: 2,
      failed: 0,
    });
  });

  it('partial batch failure does NOT update lastSuccessAt and marks status WARNING then DEGRADED at >=3', async () => {
    process.env.NOTIFICATION_WORKER_ENABLED = 'true';
    const activeWorker = new NotificationOutboxWorker(
      mockProcessor as unknown as NotificationOutboxProcessorService,
      opsEvents,
    );
    // Do not call onModuleInit timer; simulate initialized state cleanly
    (activeWorker as any).hasInitialized = true;
    (activeWorker as any).timer = setTimeout(() => {}, 60000);

    mockProcessor.claimBatch.mockResolvedValue([{ id: '1' }, { id: '2' }]);
    mockProcessor.processBatch.mockResolvedValue({ processed: 1, failed: 1 });

    await activeWorker.pollOnce();
    let st = activeWorker.getWorkerStatus();
    expect(st.lastRunAt).not.toBeNull();
    expect(st.lastSuccessAt).toBeNull();
    expect(st.consecutiveFailures).toBe(1);
    expect(st.status).toBe('WARNING');
    expect(st.lastErrorCategory).toBe('WORKER_ERROR');

    await activeWorker.pollOnce();
    await activeWorker.pollOnce();
    st = activeWorker.getWorkerStatus();
    expect(st.consecutiveFailures).toBe(3);
    expect(st.status).toBe('DEGRADED');

    // Recovery on fully successful batch resets consecutiveFailures and restores HEALTHY
    mockProcessor.processBatch.mockResolvedValue({ processed: 2, failed: 0 });
    await activeWorker.pollOnce();
    st = activeWorker.getWorkerStatus();
    expect(st.consecutiveFailures).toBe(0);
    expect(st.lastSuccessAt).not.toBeNull();
    expect(st.status).toBe('HEALTHY');

    await activeWorker.beforeApplicationShutdown();
  });

  it('full batch failure sets DEGRADED and leaves prior lastSuccessAt unchanged', async () => {
    process.env.NOTIFICATION_WORKER_ENABLED = 'true';
    const activeWorker = new NotificationOutboxWorker(
      mockProcessor as unknown as NotificationOutboxProcessorService,
      opsEvents,
    );
    (activeWorker as any).hasInitialized = true;
    (activeWorker as any).timer = setTimeout(() => {}, 60000);

    mockProcessor.claimBatch.mockResolvedValue([{ id: '1' }]);
    mockProcessor.processBatch.mockResolvedValueOnce({
      processed: 1,
      failed: 0,
    });
    await activeWorker.pollOnce();
    const firstSuccessAt = activeWorker.getWorkerStatus().lastSuccessAt;
    expect(firstSuccessAt).not.toBeNull();

    mockProcessor.processBatch.mockResolvedValueOnce({
      processed: 0,
      failed: 1,
    });
    await activeWorker.pollOnce();
    const afterFullFail = activeWorker.getWorkerStatus();
    expect(afterFullFail.status).toBe('DEGRADED');
    expect(afterFullFail.consecutiveFailures).toBe(1);
    expect(afterFullFail.lastSuccessAt).toBe(firstSuccessAt);

    await activeWorker.beforeApplicationShutdown();
  });

  it('tracks sanitized poll/DB failure without leaking raw exception message and recovers on healthy poll', async () => {
    process.env.NOTIFICATION_WORKER_ENABLED = 'true';
    const activeWorker = new NotificationOutboxWorker(
      mockProcessor as unknown as NotificationOutboxProcessorService,
      opsEvents,
    );
    (activeWorker as any).hasInitialized = true;
    (activeWorker as any).timer = setTimeout(() => {}, 60000);

    mockProcessor.claimBatch
      .mockRejectedValueOnce(
        Object.assign(
          new Error('P1001: Can not reach database server postgres://secret'),
          { code: 'P1001' },
        ),
      )
      .mockResolvedValueOnce([]);

    expect(await activeWorker.pollOnce()).toBe(0);
    const errStatus = activeWorker.getWorkerStatus();
    expect(errStatus.status).toBe('DEGRADED');
    expect(errStatus.lastErrorCategory).toBe('DATABASE_ERROR');
    expect(errStatus.lastErrorCode).toBe('PRISMA_P1001');
    expect(errStatus.consecutiveFailures).toBe(1);
    expect(errStatus.lastSuccessAt).toBeNull();
    expect(JSON.stringify(errStatus)).not.toContain('postgres://secret');

    // Empty poll confirms DB poll recovered without inventing a lastSuccessAt timestamp
    expect(await activeWorker.pollOnce()).toBe(0);
    const recoveredStatus = activeWorker.getWorkerStatus();
    expect(recoveredStatus.status).toBe('HEALTHY');
    expect(recoveredStatus.consecutiveFailures).toBe(0);
    expect(recoveredStatus.lastSuccessAt).toBeNull();
    expect(recoveredStatus.lastPollAt).not.toBeNull();

    await activeWorker.beforeApplicationShutdown();
  });

  it('prevents overlapping ticks: returns 0 immediately if a tick is already running', async () => {
    (worker as any).isTickRunning = true;

    const result = await worker.pollOnce();
    expect(result).toBe(0);
    expect(mockProcessor.claimBatch).not.toHaveBeenCalled();
  });

  it('detects graceful shutdown and unexpected stopped state accurately', async () => {
    process.env.NOTIFICATION_WORKER_ENABLED = 'true';
    const activeWorker = new NotificationOutboxWorker(
      mockProcessor as unknown as NotificationOutboxProcessorService,
      opsEvents,
    );
    (activeWorker as any).hasInitialized = true;
    (activeWorker as any).startedAt = new Date();
    // Unexpected stop: initialized, enabled, not shutting down, not ticking, timer === null
    expect(activeWorker.getWorkerStatus().status).toBe('STOPPED');
    expect(activeWorker.getWorkerStatus().running).toBe(false);

    const loggerSpy = jest.spyOn((worker as any).logger, 'log');
    await worker.beforeApplicationShutdown();
    expect((worker as any).isShuttingDown).toBe(true);
    expect(loggerSpy).toHaveBeenCalledWith(
      expect.stringContaining('stopped successfully'),
    );
    await activeWorker.beforeApplicationShutdown();
  });

  it('waits for active poll tick before completing beforeApplicationShutdown', async () => {
    let resolveTick: (val: number) => void = () => {};
    let finished = false;
    (worker as any).activeTickPromise = new Promise<number>((res) => {
      resolveTick = res;
    });

    const shutdownPromise = worker.beforeApplicationShutdown().then(() => {
      finished = true;
    });
    await Promise.resolve();
    expect(finished).toBe(false);

    resolveTick(1);
    await shutdownPromise;
    expect(finished).toBe(true);
  });

  it('preflight: empty poll after batch failure does NOT clear error state or falsely report HEALTHY', async () => {
    process.env.NOTIFICATION_WORKER_ENABLED = 'true';
    const activeWorker = new NotificationOutboxWorker(
      mockProcessor as unknown as NotificationOutboxProcessorService,
      opsEvents,
    );
    (activeWorker as any).hasInitialized = true;
    (activeWorker as any).timer = setTimeout(() => {}, 60000);

    // 1. Batch partial failure
    mockProcessor.claimBatch.mockResolvedValueOnce([{ id: '1' }, { id: '2' }]);
    mockProcessor.processBatch.mockResolvedValueOnce({
      processed: 1,
      failed: 1,
    });
    await activeWorker.pollOnce();
    expect(activeWorker.getWorkerStatus().status).toBe('WARNING');
    expect(activeWorker.getWorkerStatus().consecutiveFailures).toBe(1);

    // 2. Subsequent empty poll must NOT clear batch failure state
    mockProcessor.claimBatch.mockResolvedValueOnce([]);
    await activeWorker.pollOnce();
    const afterEmpty = activeWorker.getWorkerStatus();
    expect(afterEmpty.status).toBe('WARNING');
    expect(afterEmpty.consecutiveFailures).toBe(1);
    expect(afterEmpty.lastErrorCategory).toBe('WORKER_ERROR');
    expect(afterEmpty.lastSuccessAt).toBeNull();
    expect(
      opsEvents
        .getRecentEvents()
        .events.some((e) => e.event === 'worker.health.recovered'),
    ).toBe(false);

    // 3. Subsequent clean non-empty batch recovers cleanly to HEALTHY
    mockProcessor.claimBatch.mockResolvedValueOnce([{ id: '3' }]);
    mockProcessor.processBatch.mockResolvedValueOnce({
      processed: 1,
      failed: 0,
    });
    await activeWorker.pollOnce();
    const recovered = activeWorker.getWorkerStatus();
    expect(recovered.status).toBe('HEALTHY');
    expect(recovered.consecutiveFailures).toBe(0);
    expect(recovered.lastSuccessAt).not.toBeNull();

    await activeWorker.beforeApplicationShutdown();
  });
});
