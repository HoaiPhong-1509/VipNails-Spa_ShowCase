import { InternalSystemEventsController } from './internal-system-events.controller';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationOutboxService } from '../services/notification-outbox.service';
import { NOTIFICATION_EVENT_TYPES } from '../contracts/notification-events';

describe('InternalSystemEventsController', () => {
  let controller: InternalSystemEventsController;
  let prismaMock: { $transaction: jest.Mock };
  let outboxServiceMock: { enqueueInTransaction: jest.Mock };

  beforeEach(() => {
    outboxServiceMock = {
      enqueueInTransaction: jest.fn(),
    };
    prismaMock = {
      $transaction: jest.fn(async (cb: (tx: any) => Promise<any>) => {
        return cb({});
      }),
    };

    controller = new InternalSystemEventsController(
      prismaMock as unknown as PrismaService,
      outboxServiceMock as unknown as NotificationOutboxService,
    );
  });

  it('should accept and enqueue SYSTEM_BACKUP_FAILED event', async () => {
    outboxServiceMock.enqueueInTransaction.mockResolvedValue({
      enqueued: true,
      deduplicationKey: 'sys:backup_failed:backup-run-001',
    });

    const res = await controller.handleSystemEvent({
      eventType: NOTIFICATION_EVENT_TYPES.SYSTEM_BACKUP_FAILED,
      runId: 'backup-run-001',
      reason: 'pg_dump connection timeout',
      occurredAt: '2026-11-24T12:00:00.000Z',
      details: { exitCode: 1 },
    });

    expect(res).toEqual({
      accepted: true,
      enqueued: true,
      deduplicationKey: 'sys:backup_failed:backup-run-001',
    });
    expect(outboxServiceMock.enqueueInTransaction).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        eventType: NOTIFICATION_EVENT_TYPES.SYSTEM_BACKUP_FAILED,
        deduplicationKey: 'sys:backup_failed:backup-run-001',
        payload: expect.objectContaining({
          actorAdminId: null,
          backupRunId: 'backup-run-001',
          reason: 'pg_dump connection timeout',
        }),
      }),
    );
  });

  it('should accept and enqueue SYSTEM_BACKUP_VERIFY_FAILED event', async () => {
    outboxServiceMock.enqueueInTransaction.mockResolvedValue({
      enqueued: true,
      deduplicationKey: 'sys:backup_verify_failed:verify-run-002',
    });

    const res = await controller.handleSystemEvent({
      eventType: NOTIFICATION_EVENT_TYPES.SYSTEM_BACKUP_VERIFY_FAILED,
      runId: 'verify-run-002',
      reason: 'SHA-256 checksum mismatch',
    });

    expect(res).toEqual({
      accepted: true,
      enqueued: true,
      deduplicationKey: 'sys:backup_verify_failed:verify-run-002',
    });
    expect(outboxServiceMock.enqueueInTransaction).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        eventType: NOTIFICATION_EVENT_TYPES.SYSTEM_BACKUP_VERIFY_FAILED,
        deduplicationKey: 'sys:backup_verify_failed:verify-run-002',
        payload: expect.objectContaining({
          actorAdminId: null,
          verifyRunId: 'verify-run-002',
          reason: 'SHA-256 checksum mismatch',
        }),
      }),
    );
  });

  it('should handle duplicate events idempotently (enqueued = false)', async () => {
    outboxServiceMock.enqueueInTransaction.mockResolvedValue({
      enqueued: false,
      deduplicationKey: 'sys:backup_failed:backup-run-001',
    });

    const res = await controller.handleSystemEvent({
      eventType: NOTIFICATION_EVENT_TYPES.SYSTEM_BACKUP_FAILED,
      runId: 'backup-run-001',
      reason: 'pg_dump connection timeout',
    });

    expect(res).toEqual({
      accepted: true,
      enqueued: false,
      deduplicationKey: 'sys:backup_failed:backup-run-001',
    });
  });
});
