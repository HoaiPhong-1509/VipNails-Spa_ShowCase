import { PushDeliveryWorker } from './push-delivery.worker';
import { PushDeliveryProcessorService } from '../services/push-delivery-processor.service';
import { WebPushSenderService } from '../services/web-push-sender.service';
import { NotificationOpsEventsService } from '../services/notification-ops-events.service';

describe('PushDeliveryWorker (Phase H2 Health & Observability)', () => {
  let worker: PushDeliveryWorker;
  let mockProcessor: any;
  let mockWebPushSender: any;
  let opsEvents: NotificationOpsEventsService;
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = { ...originalEnv };
    delete process.env.PUSH_WORKER_ENABLED;
    opsEvents = new NotificationOpsEventsService();
    mockProcessor = {
      claimBatch: jest.fn().mockResolvedValue([]),
      processBatch: jest.fn().mockResolvedValue({
        claimed: 0,
        accepted: 0,
        retried: 0,
        failed: 0,
        expired: 0,
        cancelled: 0,
      }),
    };
    mockWebPushSender = {
      isConfigured: jest.fn().mockReturnValue(true),
    };

    worker = new PushDeliveryWorker(
      mockProcessor as unknown as PushDeliveryProcessorService,
      mockWebPushSender as unknown as WebPushSenderService,
      undefined,
      undefined,
      opsEvents,
    );
  });

  afterEach(async () => {
    await worker.beforeApplicationShutdown();
    process.env = originalEnv;
  });

  it('does not start background polling automatically when NODE_ENV is test and reports DISABLED cleanly', () => {
    const loggerSpy = jest.spyOn((worker as any).logger, 'log');
    worker.onModuleInit();
    expect(loggerSpy).toHaveBeenCalledWith(expect.stringContaining('DISABLED'));
    const status = worker.getWorkerStatus();
    expect(status.workerName).toBe('push');
    expect(status.enabled).toBe(false);
    expect(status.status).toBe('DISABLED');
    expect(status.disabledReason).toBe('TEST_ENV');
  });

  it('does not start background polling if webPushSender is not configured and reports NOT_CONFIGURED', () => {
    (worker as any).isEnabled = true;
    mockWebPushSender.isConfigured.mockReturnValue(false);
    const loggerSpy = jest.spyOn((worker as any).logger, 'warn');

    worker.onModuleInit();
    expect(loggerSpy).toHaveBeenCalledWith(
      expect.stringContaining('VAPID credentials are not configured'),
    );

    const status = worker.getWorkerStatus();
    expect(status.enabled).toBe(false);
    expect(status.running).toBe(false);
    expect(status.status).toBe('NOT_CONFIGURED');
    expect(status.disabledReason).toBe('MISSING_VAPID_CONFIG');
    expect(status.lastErrorCategory).toBe('CONFIGURATION_ERROR');
  });

  it('pollOnce claims and processes full successful batch, returning claimed count and setting lastSuccessAt', async () => {
    mockProcessor.claimBatch.mockResolvedValue([
      { id: 'del-1' },
      { id: 'del-2' },
    ]);
    mockProcessor.processBatch.mockResolvedValue({
      claimed: 2,
      accepted: 2,
      retried: 0,
      failed: 0,
      expired: 0,
      cancelled: 0,
    });

    const claimedCount = await worker.pollOnce();

    expect(claimedCount).toBe(2);
    expect(mockProcessor.claimBatch).toHaveBeenCalledWith(20, 30000);
    expect(mockProcessor.processBatch).toHaveBeenCalledWith([
      { id: 'del-1' },
      { id: 'del-2' },
    ]);

    const status = worker.getWorkerStatus();
    expect(status.lastPollAt).not.toBeNull();
    expect(status.lastRunAt).not.toBeNull();
    expect(status.lastSuccessAt).not.toBeNull();
    expect(status.consecutiveFailures).toBe(0);
  });

  it('partially failed and fully failed delivery batches do NOT update lastSuccessAt and increment consecutiveFailures', async () => {
    process.env.PUSH_WORKER_ENABLED = 'true';
    const activeWorker = new PushDeliveryWorker(
      mockProcessor as unknown as PushDeliveryProcessorService,
      mockWebPushSender as unknown as WebPushSenderService,
      undefined,
      undefined,
      opsEvents,
    );
    (activeWorker as any).hasInitialized = true;
    (activeWorker as any).timer = setTimeout(() => {}, 60000);

    mockProcessor.claimBatch.mockResolvedValue([
      { id: 'del-1' },
      { id: 'del-2' },
    ]);
    mockProcessor.processBatch.mockResolvedValueOnce({
      claimed: 2,
      accepted: 1,
      retried: 0,
      failed: 1,
      expired: 0,
      cancelled: 0,
    });

    await activeWorker.pollOnce();
    let st = activeWorker.getWorkerStatus();
    expect(st.lastRunAt).not.toBeNull();
    expect(st.lastSuccessAt).toBeNull();
    expect(st.status).toBe('WARNING');
    expect(st.consecutiveFailures).toBe(1);
    expect(st.lastErrorCategory).toBe('PROVIDER_ERROR');

    mockProcessor.processBatch.mockResolvedValueOnce({
      claimed: 2,
      accepted: 0,
      retried: 0,
      failed: 2,
      expired: 0,
      cancelled: 0,
    });
    await activeWorker.pollOnce();
    st = activeWorker.getWorkerStatus();
    expect(st.status).toBe('DEGRADED');
    expect(st.consecutiveFailures).toBe(2);
    expect(st.lastSuccessAt).toBeNull();

    mockProcessor.processBatch.mockResolvedValueOnce({
      claimed: 2,
      accepted: 2,
      retried: 0,
      failed: 0,
      expired: 0,
      cancelled: 0,
    });
    await activeWorker.pollOnce();
    st = activeWorker.getWorkerStatus();
    expect(st.status).toBe('HEALTHY');
    expect(st.consecutiveFailures).toBe(0);
    expect(st.lastSuccessAt).not.toBeNull();

    await activeWorker.beforeApplicationShutdown();
  });

  it('triggers checkPendingSystemEscalations during poll cycle when escalationService is injected (R2-b)', async () => {
    const mockEscalation = {
      checkPendingSystemEscalations: jest.fn().mockResolvedValue(1),
    };
    (worker as any).escalationService = mockEscalation;
    (worker as any).prisma = {};

    await worker.pollOnce();
    expect(mockEscalation.checkPendingSystemEscalations).toHaveBeenCalledWith(
      expect.anything(),
    );
  });

  it('prevents overlapping ticks: returns 0 immediately if a tick is already running', async () => {
    (worker as any).isTickRunning = true;

    const result = await worker.pollOnce();
    expect(result).toBe(0);
    expect(mockProcessor.claimBatch).not.toHaveBeenCalled();
  });

  it('stops gracefully on beforeApplicationShutdown and detects unexpected STOPPED state', async () => {
    process.env.PUSH_WORKER_ENABLED = 'true';
    const activeWorker = new PushDeliveryWorker(
      mockProcessor as unknown as PushDeliveryProcessorService,
      mockWebPushSender as unknown as WebPushSenderService,
      undefined,
      undefined,
      opsEvents,
    );
    (activeWorker as any).hasInitialized = true;
    (activeWorker as any).startedAt = new Date();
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

  it('tracks sanitized DB failure and recovers without fabricating lastSuccessAt on empty poll', async () => {
    process.env.PUSH_WORKER_ENABLED = 'true';
    const activeWorker = new PushDeliveryWorker(
      mockProcessor as unknown as PushDeliveryProcessorService,
      mockWebPushSender as unknown as WebPushSenderService,
      undefined,
      undefined,
      opsEvents,
    );
    (activeWorker as any).hasInitialized = true;
    (activeWorker as any).timer = setTimeout(() => {}, 60000);

    mockProcessor.claimBatch
      .mockRejectedValueOnce(new Error('Connection terminated unexpectedly'))
      .mockResolvedValueOnce([]);

    expect(await activeWorker.pollOnce()).toBe(0);
    const errSt = activeWorker.getWorkerStatus();
    expect(errSt.status).toBe('DEGRADED');
    expect(errSt.lastErrorCategory).toBe('DATABASE_ERROR');
    expect(errSt.consecutiveFailures).toBe(1);
    expect(JSON.stringify(errSt)).not.toContain('Connection terminated');

    expect(await activeWorker.pollOnce()).toBe(0);
    const recSt = activeWorker.getWorkerStatus();
    expect(recSt.status).toBe('HEALTHY');
    expect(recSt.consecutiveFailures).toBe(0);
    expect(recSt.lastSuccessAt).toBeNull();
    expect(recSt.lastPollAt).not.toBeNull();

    await activeWorker.beforeApplicationShutdown();
  });

  it('waits for active push tick during beforeApplicationShutdown', async () => {
    let resolveTick: (val: number) => void = () => {};
    let shutdownDone = false;
    (worker as any).activeTickPromise = new Promise<number>((res) => {
      resolveTick = res;
    });

    const p = worker.beforeApplicationShutdown().then(() => {
      shutdownDone = true;
    });
    await Promise.resolve();
    expect(shutdownDone).toBe(false);

    resolveTick(2);
    await p;
    expect(shutdownDone).toBe(true);
  });

  it('preflight: empty poll after push batch failure does NOT clear error state or falsely report HEALTHY', async () => {
    process.env.PUSH_WORKER_ENABLED = 'true';
    const activeWorker = new PushDeliveryWorker(
      mockProcessor as unknown as PushDeliveryProcessorService,
      mockWebPushSender as unknown as WebPushSenderService,
      undefined,
      undefined,
      opsEvents,
    );
    (activeWorker as any).hasInitialized = true;
    (activeWorker as any).timer = setTimeout(() => {}, 60000);

    // 1. Full push batch failure
    mockProcessor.claimBatch.mockResolvedValueOnce([{ id: 'del-1' }]);
    mockProcessor.processBatch.mockResolvedValueOnce({
      claimed: 1,
      accepted: 0,
      retried: 0,
      failed: 1,
      expired: 0,
      cancelled: 0,
    });
    await activeWorker.pollOnce();
    expect(activeWorker.getWorkerStatus().status).toBe('DEGRADED');
    expect(activeWorker.getWorkerStatus().consecutiveFailures).toBe(1);

    // 2. Empty poll must keep DEGRADED and non-zero consecutiveFailures
    mockProcessor.claimBatch.mockResolvedValueOnce([]);
    await activeWorker.pollOnce();
    const afterEmpty = activeWorker.getWorkerStatus();
    expect(afterEmpty.status).toBe('DEGRADED');
    expect(afterEmpty.consecutiveFailures).toBe(1);
    expect(afterEmpty.lastErrorCategory).toBe('PROVIDER_ERROR');
    expect(afterEmpty.lastSuccessAt).toBeNull();

    // 3. Clean delivery batch restores HEALTHY
    mockProcessor.claimBatch.mockResolvedValueOnce([{ id: 'del-2' }]);
    mockProcessor.processBatch.mockResolvedValueOnce({
      claimed: 1,
      accepted: 1,
      retried: 0,
      failed: 0,
      expired: 0,
      cancelled: 0,
    });
    await activeWorker.pollOnce();
    const recovered = activeWorker.getWorkerStatus();
    expect(recovered.status).toBe('HEALTHY');
    expect(recovered.consecutiveFailures).toBe(0);
    expect(recovered.lastSuccessAt).not.toBeNull();

    await activeWorker.beforeApplicationShutdown();
  });
});
