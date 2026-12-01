import { Logger } from '@nestjs/common';
import {
  NotificationOpsEventsService,
  OPS_EVENT_BUFFER_MAX_SIZE,
} from './notification-ops-events.service';

describe('NotificationOpsEventsService (Phase H2-F / H2-G)', () => {
  let service: NotificationOpsEventsService;

  beforeEach(() => {
    service = new NotificationOpsEventsService();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('enforces fixed 200-event capacity and evicts oldest events FIFO while returning newest-first', () => {
    expect(service.capacity).toBe(200);
    expect(OPS_EVENT_BUFFER_MAX_SIZE).toBe(200);

    for (let i = 1; i <= 250; i++) {
      service.recordEvent({
        event: 'worker.batch.completed',
        severity: 'INFO',
        workerName: 'outbox',
        claimedCount: i,
        succeededCount: i,
        failedCount: 0,
        details: { seq: i },
      });
    }

    const snapshot = service.getRecentEvents(300);
    expect(snapshot.capacity).toBe(200);
    expect(snapshot.currentCount).toBe(200);
    expect(snapshot.totalRecordedSinceBoot).toBe(250);
    expect(snapshot.persistence).toBe('IN_MEMORY_SINCE_BOOT');
    expect(snapshot.events).toHaveLength(200);

    // Newest event first (seq=250) down to oldest surviving event (seq=51)
    expect(snapshot.events[0].details.seq).toBe(250);
    expect(snapshot.events[199].details.seq).toBe(51);
  });

  it('never stores raw payloads, endpoints, keys, emails, or invalid non-UUID targetIds', () => {
    const logger = new Logger('TestWorker');
    const warnSpy = jest.spyOn(logger, 'warn').mockImplementation();

    const recorded = service.recordEvent({
      event: 'worker.batch.partial_failure',
      severity: 'WARN',
      workerName: 'push',
      targetId: 'https://not-a-uuid-endpoint',
      failedCount: 1,
      errorCategory: 'PROVIDER_ERROR',
      logger,
      details: {
        payload: { customerName: 'Jane', phone: '555-1234' },
        endpoint: 'https://fcm.googleapis.com/fcm/send/secret',
        p256dh: 'secret-p256',
        auth: 'secret-auth',
        customerEmail: 'jane@example.com',
        rawError: 'stack',
        safeNote:
          'Failed for admin@example.com at https://push.example.com/123',
      },
    });

    expect(recorded.targetId).toBeNull();
    expect(recorded.details.payload).toBeUndefined();
    expect(recorded.details.endpoint).toBeUndefined();
    expect(recorded.details.p256dh).toBeUndefined();
    expect(recorded.details.auth).toBeUndefined();
    expect(recorded.details.customerEmail).toBeUndefined();
    expect(recorded.details.rawError).toBeUndefined();
    expect(recorded.details.safeNote).toBe(
      'Failed for [redacted-email] at [redacted-url]',
    );

    const loggedStr = String(warnSpy.mock.calls[0][0]);
    expect(loggedStr).not.toContain('Jane');
    expect(loggedStr).not.toContain('555-1234');
    expect(loggedStr).not.toContain('secret-p256');
    expect(loggedStr).not.toContain('fcm.googleapis.com');
    expect(loggedStr).not.toContain('jane@example.com');
  });

  it('skips ring buffer insertion for noisy idle poll events when storeInRingBuffer=false while still logging debug', () => {
    const logger = new Logger('IdleWorker');
    const debugSpy = jest.spyOn(logger, 'debug').mockImplementation();

    service.recordEvent({
      event: 'worker.poll.completed',
      severity: 'DEBUG',
      workerName: 'outbox',
      claimedCount: 0,
      storeInRingBuffer: false,
      logger,
    });

    expect(debugSpy).toHaveBeenCalledTimes(1);
    expect(service.getRecentEvents().currentCount).toBe(0);
  });

  it('redacts sensitive URLs, emails, and secrets passed into message, errorCode, or correlationId', () => {
    const logger = new Logger('SanitizedEventLogger');
    const warnSpy = jest.spyOn(logger, 'warn').mockImplementation();

    const record = service.recordEvent({
      event: 'worker.poll.failed',
      severity: 'WARN',
      workerName: 'push',
      correlationId: 'https://secret.example.com/path/token123',
      errorCode: 'Bearer super_secret_token_value',
      message:
        'Failed emailing admin@example.com via https://fcm.googleapis.com/send/abc',
      logger,
    });

    expect(record.correlationId).toBe('[redacted-url]');
    expect(record.errorCode).toBe('Bearer [redacted-secret]');
    const logged = String(warnSpy.mock.calls[0][0]);
    expect(logged).not.toContain('secret.example.com');
    expect(logged).not.toContain('super_secret_token_value');
    expect(logged).not.toContain('admin@example.com');
    expect(logged).not.toContain('fcm.googleapis.com');
  });
});
