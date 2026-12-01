import { NotificationCategory, OutboxStatus, Prisma } from '@prisma/client';
import { NotificationOutboxService } from './notification-outbox.service';
import { NOTIFICATION_EVENT_TYPES } from '../contracts/notification-events';

describe('NotificationOutboxService', () => {
  let service: NotificationOutboxService;

  beforeEach(() => {
    service = new NotificationOutboxService();
  });

  it('enqueues an event successfully when deduplicationKey is unique (count = 1)', async () => {
    const mockCreateMany = jest.fn().mockResolvedValue({ count: 1 });
    const mockTx = {
      notificationOutbox: {
        createMany: mockCreateMany,
      },
    } as unknown as Prisma.TransactionClient;

    const payload = {
      actorAdminId: null,
      occurredAt: new Date().toISOString(),
      appointmentId: 'appt-123',
    };

    const result = await service.enqueueInTransaction(mockTx, {
      eventType: NOTIFICATION_EVENT_TYPES.APPOINTMENT_CREATED,
      category: NotificationCategory.APPOINTMENT,
      deduplicationKey: 'appt:created:appt-123',
      payload,
    });

    expect(result).toEqual({
      enqueued: true,
      deduplicationKey: 'appt:created:appt-123',
    });

    expect(mockCreateMany).toHaveBeenCalledTimes(1);
    expect(mockCreateMany).toHaveBeenCalledWith({
      data: [
        expect.objectContaining({
          eventType: 'APPOINTMENT_CREATED',
          deduplicationKey: 'appt:created:appt-123',
          payload,
          status: OutboxStatus.PENDING,
          retryCount: 0,
          maxRetries: 3,
        }),
      ],
      skipDuplicates: true,
    });
  });

  it('safely handles deduplicationKey collision without throwing or aborting (count = 0)', async () => {
    const mockCreateMany = jest.fn().mockResolvedValue({ count: 0 });
    const mockTx = {
      notificationOutbox: {
        createMany: mockCreateMany,
      },
    } as unknown as Prisma.TransactionClient;

    const payload = {
      actorAdminId: null,
      occurredAt: new Date().toISOString(),
      appointmentId: 'appt-123',
    };

    const result = await service.enqueueInTransaction(mockTx, {
      eventType: NOTIFICATION_EVENT_TYPES.APPOINTMENT_CREATED,
      category: NotificationCategory.APPOINTMENT,
      deduplicationKey: 'appt:created:appt-123',
      payload,
    });

    expect(result).toEqual({
      enqueued: false,
      deduplicationKey: 'appt:created:appt-123',
    });
    expect(mockCreateMany).toHaveBeenCalledWith(
      expect.objectContaining({ skipDuplicates: true }),
    );
  });
});
