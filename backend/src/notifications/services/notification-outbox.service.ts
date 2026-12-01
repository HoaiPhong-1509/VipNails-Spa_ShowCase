import { Injectable, Logger } from '@nestjs/common';
import { Prisma, OutboxStatus, NotificationCategory } from '@prisma/client';
import {
  NotificationEventType,
  BaseEventPayload,
} from '../contracts/notification-events';

export interface EnqueueNotificationInput<
  TPayload extends BaseEventPayload = BaseEventPayload,
> {
  eventType: NotificationEventType;
  category: NotificationCategory;
  deduplicationKey: string;
  payload: TPayload;
  scheduledAt?: Date;
}

export interface EnqueueResult {
  enqueued: boolean;
  deduplicationKey: string;
}

@Injectable()
export class NotificationOutboxService {
  private readonly logger = new Logger(NotificationOutboxService.name);

  /**
   * Enqueues an event into NotificationOutbox within an existing Prisma transaction.
   * Uses INSERT ... ON CONFLICT DO NOTHING (via Prisma createMany + skipDuplicates)
   * to guarantee that unique deduplication key collisions do NOT abort the parent transaction.
   */
  async enqueueInTransaction<TPayload extends BaseEventPayload>(
    tx: Prisma.TransactionClient,
    input: EnqueueNotificationInput<TPayload>,
  ): Promise<EnqueueResult> {
    const { eventType, deduplicationKey, payload, scheduledAt } = input;

    const result = await tx.notificationOutbox.createMany({
      data: [
        {
          eventType,
          deduplicationKey,
          payload: payload as unknown as Prisma.InputJsonValue,
          status: OutboxStatus.PENDING,
          retryCount: 0,
          maxRetries: 3,
          scheduledAt: scheduledAt ?? new Date(),
        },
      ],
      skipDuplicates: true,
    });

    const enqueued = result.count > 0;

    if (!enqueued) {
      this.logger.debug(
        `Outbox event with deduplicationKey "${deduplicationKey}" already exists. Skipped duplicate safely without aborting transaction.`,
      );
    }

    return {
      enqueued,
      deduplicationKey,
    };
  }
}
