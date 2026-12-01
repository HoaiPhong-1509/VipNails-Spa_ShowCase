import {
  NotificationCategory,
  OutboxStatus,
  PushDeliveryStatus,
  NotificationOutbox,
} from '@prisma/client';
import { NotificationOutboxProcessorService } from './notification-outbox-processor.service';
import { NOTIFICATION_EVENT_TYPES } from '../contracts/notification-events';

describe('NotificationOutboxProcessorService', () => {
  let processor: NotificationOutboxProcessorService;
  let mockPrisma: any;
  let mockFormatter: any;
  let mockRecipientResolver: any;

  beforeEach(() => {
    mockPrisma = {
      $queryRaw: jest.fn(),
      $transaction: jest.fn((cb) => cb(mockTx)),
      notificationOutbox: {
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      adminUser: {
        findMany: jest.fn().mockResolvedValue([{ id: 'super-1' }]),
      },
      pushSubscription: {
        count: jest.fn().mockResolvedValue(0),
      },
    };

    mockTx = {
      notification: {
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({ id: 'notif-created-uuid' }),
      },
      notificationRecipient: {
        createMany: jest.fn().mockResolvedValue({ count: 2 }),
        createManyAndReturn: jest
          .fn()
          .mockImplementation(
            ({ data }: { data: Array<{ adminUserId: string }> }) =>
              Promise.resolve(
                data.map((row) => ({ adminUserId: row.adminUserId })),
              ),
          ),
      },
      pushDelivery: {
        createMany: jest.fn().mockResolvedValue({ count: 3 }),
      },
      notificationOutbox: {
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
    };

    mockFormatter = {
      format: jest.fn().mockReturnValue({
        title: 'New Appointment Booked',
        body: 'A customer booked an appointment.',
        category: NotificationCategory.APPOINTMENT,
        entityType: 'APPOINTMENT',
        entityId: 'appt-123',
        metadata: { appointmentId: 'appt-123' },
      }),
    };

    mockRecipientResolver = {
      resolveRecipients: jest.fn().mockResolvedValue({
        inAppRecipientAdminIds: ['admin-1', 'admin-2'],
        targetPushSubscriptionIds: ['sub-1', 'sub-2', 'sub-3'],
      }),
    };

    processor = new NotificationOutboxProcessorService(
      mockPrisma,
      mockFormatter,
      mockRecipientResolver,
    );
  });

  let mockTx: any;

  it('claims a batch using $queryRaw with batchSize and leaseMs', async () => {
    mockPrisma.$queryRaw.mockResolvedValue([
      { id: 'outbox-1', status: OutboxStatus.CLAIMED },
    ]);

    const result = await processor.claimBatch(10, 45000);
    expect(result).toHaveLength(1);
    expect(mockPrisma.$queryRaw).toHaveBeenCalledTimes(1);
  });

  it('processes an item successfully: creates Notification, Recipients, Deliveries, and updates Outbox to PROCESSED', async () => {
    const item: NotificationOutbox = {
      id: 'item-uuid-1',
      eventType: NOTIFICATION_EVENT_TYPES.APPOINTMENT_CREATED,
      deduplicationKey: 'appt:created:123',
      payload: { appointmentId: 'appt-123', actorAdminId: null },
      status: OutboxStatus.CLAIMED,
      retryCount: 0,
      maxRetries: 3,
      lastError: null,
      scheduledAt: new Date(),
      claimedAt: new Date(),
      claimExpiresAt: new Date(Date.now() + 60000),
      processedAt: null,
      failedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const success = await processor.processItem(item);
    expect(success).toBe(true);

    // Formatter called
    expect(mockFormatter.format).toHaveBeenCalledWith(
      item.eventType,
      item.payload,
    );

    // Resolver called
    expect(mockRecipientResolver.resolveRecipients).toHaveBeenCalledWith(
      mockTx,
      item.eventType,
      NotificationCategory.APPOINTMENT,
      null,
      null,
    );

    // Notification created
    expect(mockTx.notification.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          outboxId: 'item-uuid-1',
          eventType: NOTIFICATION_EVENT_TYPES.APPOINTMENT_CREATED,
          title: 'New Appointment Booked',
        }),
      }),
    );

    // Recipients created atomically with DB RETURNING
    expect(
      mockTx.notificationRecipient.createManyAndReturn,
    ).toHaveBeenCalledWith({
      data: [
        {
          notificationId: 'notif-created-uuid',
          adminUserId: 'admin-1',
          isRead: false,
        },
        {
          notificationId: 'notif-created-uuid',
          adminUserId: 'admin-2',
          isRead: false,
        },
      ],
      skipDuplicates: true,
      select: { adminUserId: true },
    });

    // Deliveries created
    expect(mockTx.pushDelivery.createMany).toHaveBeenCalledWith({
      data: [
        expect.objectContaining({
          notificationId: 'notif-created-uuid',
          pushSubscriptionId: 'sub-1',
          status: PushDeliveryStatus.PENDING,
        }),
        expect.objectContaining({
          notificationId: 'notif-created-uuid',
          pushSubscriptionId: 'sub-2',
        }),
        expect.objectContaining({
          notificationId: 'notif-created-uuid',
          pushSubscriptionId: 'sub-3',
        }),
      ],
      skipDuplicates: true,
    });

    // Outbox updated to PROCESSED using CLAIMED lease fence
    expect(mockTx.notificationOutbox.updateMany).toHaveBeenCalledWith({
      where: {
        id: 'item-uuid-1',
        status: OutboxStatus.CLAIMED,
        claimedAt: item.claimedAt,
      },
      data: expect.objectContaining({
        status: OutboxStatus.PROCESSED,
        processedAt: expect.any(Date),
        claimedAt: null,
        claimExpiresAt: null,
        lastError: null,
      }),
    });
  });

  it('extracts targetAdminUserId and adminUserId from direct security event payloads and forwards to resolver', async () => {
    mockFormatter.format.mockReturnValue({
      category: NotificationCategory.SECURITY,
      title: 'Role Changed',
      body: 'Role changed',
      entityType: 'ADMIN_USER',
      entityId: 'target-user-1',
      metadata: {},
    });
    mockRecipientResolver.resolveRecipients.mockResolvedValue({
      inAppRecipientAdminIds: ['super-1', 'target-user-1'],
      targetPushSubscriptionIds: ['sub-target-1'],
    });
    mockTx.notification.create.mockResolvedValue({
      id: 'notif-sec-role',
      eventType: NOTIFICATION_EVENT_TYPES.SECURITY_ADMIN_ROLE_CHANGED,
      category: NotificationCategory.SECURITY,
      createdAt: new Date(),
    });
    mockTx.notificationRecipient.createManyAndReturn.mockResolvedValue([
      { adminUserId: 'super-1' },
      { adminUserId: 'target-user-1' },
    ]);

    const roleItem: NotificationOutbox = {
      id: 'item-sec-role',
      eventType: NOTIFICATION_EVENT_TYPES.SECURITY_ADMIN_ROLE_CHANGED,
      deduplicationKey: 'sec:role:1',
      payload: {
        actorAdminId: 'super-1',
        targetAdminUserId: 'target-user-1',
        previousRole: 'MANAGER',
        newRole: 'ADMIN',
      },
      status: OutboxStatus.CLAIMED,
      retryCount: 0,
      maxRetries: 3,
      lastError: null,
      scheduledAt: new Date(),
      claimedAt: new Date(),
      claimExpiresAt: new Date(Date.now() + 60000),
      processedAt: null,
      failedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const okRole = await processor.processItem(roleItem);
    expect(okRole).toBe(true);
    expect(mockRecipientResolver.resolveRecipients).toHaveBeenCalledWith(
      mockTx,
      NOTIFICATION_EVENT_TYPES.SECURITY_ADMIN_ROLE_CHANGED,
      NotificationCategory.SECURITY,
      'super-1',
      'target-user-1',
    );

    mockRecipientResolver.resolveRecipients.mockClear();

    const lockItem: NotificationOutbox = {
      ...roleItem,
      id: 'item-sec-lock',
      eventType: NOTIFICATION_EVENT_TYPES.SECURITY_ACCOUNT_LOCKED,
      deduplicationKey: 'sec:lock:1',
      payload: {
        adminUserId: 'locked-mgr-1',
        adminEmail: 'mgr@example.com',
        failedAttempts: 5,
      },
    };

    const okLock = await processor.processItem(lockItem);
    expect(okLock).toBe(true);
    expect(mockRecipientResolver.resolveRecipients).toHaveBeenCalledWith(
      mockTx,
      NOTIFICATION_EVENT_TYPES.SECURITY_ACCOUNT_LOCKED,
      NotificationCategory.SECURITY,
      null,
      'locked-mgr-1',
    );
  });

  it('handles 0 recipients gracefully without getting stuck', async () => {
    mockRecipientResolver.resolveRecipients.mockResolvedValue({
      inAppRecipientAdminIds: [],
      targetPushSubscriptionIds: [],
    });

    const item: NotificationOutbox = {
      id: 'item-uuid-0-recipients',
      eventType: NOTIFICATION_EVENT_TYPES.APPOINTMENT_CREATED,
      deduplicationKey: 'appt:created:zero',
      payload: {},
      status: OutboxStatus.CLAIMED,
      retryCount: 0,
      maxRetries: 3,
      lastError: null,
      scheduledAt: new Date(),
      claimedAt: new Date(),
      claimExpiresAt: new Date(Date.now() + 60000),
      processedAt: null,
      failedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const success = await processor.processItem(item);
    expect(success).toBe(true);

    expect(
      mockTx.notificationRecipient.createManyAndReturn,
    ).not.toHaveBeenCalled();
    expect(mockTx.pushDelivery.createMany).not.toHaveBeenCalled();
    expect(mockTx.notificationOutbox.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: OutboxStatus.PROCESSED }),
      }),
    );
  });

  it('handles failure with retry backoff when retryCount < maxRetries', async () => {
    mockFormatter.format.mockImplementation(() => {
      throw new Error('Formatting runtime error');
    });

    const item: NotificationOutbox = {
      id: 'item-fail-retry',
      eventType: 'INVALID_EVENT',
      deduplicationKey: 'invalid:1',
      payload: {},
      status: OutboxStatus.CLAIMED,
      retryCount: 0,
      maxRetries: 3,
      lastError: null,
      scheduledAt: new Date(),
      claimedAt: new Date(),
      claimExpiresAt: new Date(Date.now() + 60000),
      processedAt: null,
      failedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const success = await processor.processItem(item);
    expect(success).toBe(false);

    expect(mockPrisma.notificationOutbox.updateMany).toHaveBeenCalledWith({
      where: {
        id: 'item-fail-retry',
        status: OutboxStatus.CLAIMED,
        claimedAt: item.claimedAt,
      },
      data: expect.objectContaining({
        status: OutboxStatus.PENDING,
        retryCount: 1,
        claimedAt: null,
        claimExpiresAt: null,
        lastError: 'Formatting runtime error',
        scheduledAt: expect.any(Date),
      }),
    });
  });

  it('transitions item to terminal FAILED when retryCount reaches maxRetries', async () => {
    mockFormatter.format.mockImplementation(() => {
      throw new Error('Fatal unrecoverable error');
    });

    const item: NotificationOutbox = {
      id: 'item-terminal-fail',
      eventType: 'INVALID_EVENT',
      deduplicationKey: 'invalid:2',
      payload: {},
      status: OutboxStatus.CLAIMED,
      retryCount: 2,
      maxRetries: 3,
      lastError: null,
      scheduledAt: new Date(),
      claimedAt: new Date(),
      claimExpiresAt: new Date(Date.now() + 60000),
      processedAt: null,
      failedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const success = await processor.processItem(item);
    expect(success).toBe(false);

    expect(mockPrisma.notificationOutbox.updateMany).toHaveBeenCalledWith({
      where: {
        id: 'item-terminal-fail',
        status: OutboxStatus.CLAIMED,
        claimedAt: item.claimedAt,
      },
      data: expect.objectContaining({
        status: OutboxStatus.FAILED,
        retryCount: 3,
        failedAt: expect.any(Date),
        claimedAt: null,
        claimExpiresAt: null,
        lastError: 'Fatal unrecoverable error',
      }),
    });
  });

  it('processBatch isolates item failures so one item failure does not stop the batch', async () => {
    const item1 = {
      id: 'batch-item-1',
      eventType: NOTIFICATION_EVENT_TYPES.APPOINTMENT_CREATED,
      payload: {},
      retryCount: 0,
      maxRetries: 3,
    } as NotificationOutbox;

    const item2 = {
      id: 'batch-item-2',
      eventType: 'INVALID_EVENT',
      payload: {},
      retryCount: 0,
      maxRetries: 3,
    } as NotificationOutbox;

    const item3 = {
      id: 'batch-item-3',
      eventType: NOTIFICATION_EVENT_TYPES.APPOINTMENT_CONFIRMED,
      payload: {},
      retryCount: 0,
      maxRetries: 3,
    } as NotificationOutbox;

    // item 2 will throw
    mockFormatter.format.mockImplementation((type: string) => {
      if (type === 'INVALID_EVENT') {
        throw new Error('Unsupported event');
      }
      return {
        title: 'Title',
        body: 'Body',
        category: NotificationCategory.APPOINTMENT,
        entityType: null,
        entityId: null,
        metadata: {},
      };
    });

    const batchResult = await processor.processBatch([item1, item2, item3]);
    expect(batchResult).toEqual({
      processed: 2,
      failed: 1,
    });
  });

  it('escalates SYSTEM_* alert immediately to email when Super Admin has no active push subscriptions (R2-a)', async () => {
    mockFormatter.format.mockReturnValue({
      title: 'Backup Failed',
      body: 'Fatal backup failure',
      category: NotificationCategory.SYSTEM,
      entityType: 'SystemBackup',
      entityId: null,
      metadata: {},
    });

    mockRecipientResolver.resolveRecipients.mockResolvedValue({
      inAppRecipientAdminIds: ['super-1'],
      targetPushSubscriptionIds: [], // 0 active push subscriptions
    });

    mockPrisma.adminUser.findMany.mockResolvedValue([{ id: 'super-1' }]);
    mockPrisma.pushSubscription.count.mockResolvedValue(0);

    const mockEscalation = {
      sendEscalationAlert: jest.fn().mockResolvedValue({ sent: true }),
    };
    (processor as any).escalationService = mockEscalation;

    const item: NotificationOutbox = {
      id: 'sys-outbox-1',
      eventType: NOTIFICATION_EVENT_TYPES.SYSTEM_BACKUP_FAILED,
      deduplicationKey: 'sys:backup_failed:run-1',
      payload: {},
      status: OutboxStatus.CLAIMED,
      retryCount: 0,
      maxRetries: 3,
      lastError: null,
      scheduledAt: new Date(),
      claimedAt: new Date(),
      claimExpiresAt: new Date(Date.now() + 60000),
      processedAt: null,
      failedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const success = await processor.processItem(item);
    expect(success).toBe(true);
    expect(mockEscalation.sendEscalationAlert).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: NOTIFICATION_EVENT_TYPES.SYSTEM_BACKUP_FAILED,
        title: 'Backup Failed',
        reason: expect.stringContaining('ACTIVE push subscriptions'),
      }),
    );
  });

  describe('Phase C.4 post-commit NOTIFICATION_UNREAD_CHANGED emission', () => {
    const buildItem = (id = 'c4-item-1'): NotificationOutbox =>
      ({
        id,
        eventType: NOTIFICATION_EVENT_TYPES.APPOINTMENT_CREATED,
        deduplicationKey: `appt:created:${id}`,
        payload: { appointmentId: 'appt-c4', actorAdminId: null },
        status: OutboxStatus.CLAIMED,
        retryCount: 0,
        maxRetries: 3,
        lastError: null,
        scheduledAt: new Date(),
        claimedAt: new Date(),
        claimExpiresAt: new Date(Date.now() + 60000),
        processedAt: null,
        failedAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      }) as NotificationOutbox;

    it('emits NOTIFICATION_UNREAD_CHANGED strictly after transaction commits for exact DB-returned recipients', async () => {
      const order: string[] = [];
      mockPrisma.$transaction = jest.fn(async (cb) => {
        const res = await cb(mockTx);
        order.push('tx-committed');
        return res;
      });
      const mockEventBus = {
        publish: jest.fn(() => {
          order.push('bus-published');
        }),
      };

      const procWithBus = new NotificationOutboxProcessorService(
        mockPrisma,
        mockFormatter,
        mockRecipientResolver,
        undefined,
        mockEventBus as any,
      );

      const ok = await procWithBus.processItem(buildItem());
      expect(ok).toBe(true);
      expect(order).toEqual(['tx-committed', 'bus-published']);
      expect(mockEventBus.publish).toHaveBeenCalledTimes(1);
      expect(mockEventBus.publish).toHaveBeenCalledWith(
        expect.objectContaining({
          eventId: 'notif:notif-created-uuid',
          eventType: 'NOTIFICATION_UNREAD_CHANGED',
          recipientAdminIds: ['admin-1', 'admin-2'],
        }),
      );
    });

    it('deduplicates duplicate input admin IDs before calling createManyAndReturn', async () => {
      mockRecipientResolver.resolveRecipients.mockResolvedValue({
        inAppRecipientAdminIds: ['admin-1', 'admin-2', 'admin-1', 'admin-2'],
        targetPushSubscriptionIds: [],
      });
      const mockEventBus = { publish: jest.fn() };
      const procWithBus = new NotificationOutboxProcessorService(
        mockPrisma,
        mockFormatter,
        mockRecipientResolver,
        undefined,
        mockEventBus as any,
      );

      const ok = await procWithBus.processItem(buildItem('c4-dedupe-input'));
      expect(ok).toBe(true);
      expect(
        mockTx.notificationRecipient.createManyAndReturn,
      ).toHaveBeenCalledWith({
        data: [
          {
            notificationId: 'notif-created-uuid',
            adminUserId: 'admin-1',
            isRead: false,
          },
          {
            notificationId: 'notif-created-uuid',
            adminUserId: 'admin-2',
            isRead: false,
          },
        ],
        skipDuplicates: true,
        select: { adminUserId: true },
      });
      expect(mockEventBus.publish).toHaveBeenCalledTimes(1);
      expect(mockEventBus.publish).toHaveBeenCalledWith(
        expect.objectContaining({
          recipientAdminIds: ['admin-1', 'admin-2'],
        }),
      );
    });

    it('does not emit when the transaction rolls back', async () => {
      mockTx.notificationRecipient.createManyAndReturn.mockRejectedValue(
        new Error('DB serialization error'),
      );
      const mockEventBus = { publish: jest.fn() };
      const procWithBus = new NotificationOutboxProcessorService(
        mockPrisma,
        mockFormatter,
        mockRecipientResolver,
        undefined,
        mockEventBus as any,
      );

      const ok = await procWithBus.processItem(buildItem('c4-rollback'));
      expect(ok).toBe(false);
      expect(mockEventBus.publish).not.toHaveBeenCalled();
    });

    it('does not emit when inAppRecipientAdminIds is empty', async () => {
      mockRecipientResolver.resolveRecipients.mockResolvedValue({
        inAppRecipientAdminIds: [],
        targetPushSubscriptionIds: ['sub-1'],
      });
      const mockEventBus = { publish: jest.fn() };
      const procWithBus = new NotificationOutboxProcessorService(
        mockPrisma,
        mockFormatter,
        mockRecipientResolver,
        undefined,
        mockEventBus as any,
      );

      const ok = await procWithBus.processItem(buildItem('c4-empty'));
      expect(ok).toBe(true);
      expect(
        mockTx.notificationRecipient.createManyAndReturn,
      ).not.toHaveBeenCalled();
      expect(mockEventBus.publish).not.toHaveBeenCalled();
    });

    it('does not emit on idempotent retry when all recipient rows already exist (createManyAndReturn returns [])', async () => {
      mockTx.notification.findUnique.mockResolvedValue({
        id: 'existing-notif-uuid',
        createdAt: new Date('2026-11-28T15:00:00.000Z'),
      });
      mockTx.notificationRecipient.createManyAndReturn.mockResolvedValue([]);

      const mockEventBus = { publish: jest.fn() };
      const procWithBus = new NotificationOutboxProcessorService(
        mockPrisma,
        mockFormatter,
        mockRecipientResolver,
        undefined,
        mockEventBus as any,
      );

      const ok = await procWithBus.processItem(buildItem('c4-idempotent'));
      expect(ok).toBe(true);
      expect(mockEventBus.publish).not.toHaveBeenCalled();
    });

    it('emits only the exact rows returned by createManyAndReturn when some recipient rows already exist', async () => {
      mockRecipientResolver.resolveRecipients.mockResolvedValue({
        inAppRecipientAdminIds: [
          'admin-already-1',
          'admin-new-2',
          'admin-already-3',
        ],
        targetPushSubscriptionIds: [],
      });
      mockTx.notification.findUnique.mockResolvedValue({
        id: 'existing-notif-partial',
        createdAt: new Date('2026-11-28T15:00:00.000Z'),
      });
      // Non-contiguous middle element returned directly by PostgreSQL RETURNING
      mockTx.notificationRecipient.createManyAndReturn.mockResolvedValue([
        { adminUserId: 'admin-new-2' },
      ]);

      const mockEventBus = { publish: jest.fn() };
      const procWithBus = new NotificationOutboxProcessorService(
        mockPrisma,
        mockFormatter,
        mockRecipientResolver,
        undefined,
        mockEventBus as any,
      );

      const ok = await procWithBus.processItem(buildItem('c4-partial-retry'));
      expect(ok).toBe(true);
      expect(mockEventBus.publish).toHaveBeenCalledTimes(1);
      expect(mockEventBus.publish).toHaveBeenCalledWith({
        eventId: 'notif:existing-notif-partial',
        eventType: 'NOTIFICATION_UNREAD_CHANGED',
        occurredAt: '2026-11-28T15:00:00.000Z',
        recipientAdminIds: ['admin-new-2'],
      });
    });

    it('does not fail processItem or trigger retry when operationalEventBus.publish throws', async () => {
      const mockEventBus = {
        publish: jest.fn(() => {
          throw new Error('Transient SSE bus error');
        }),
      };
      const procWithBus = new NotificationOutboxProcessorService(
        mockPrisma,
        mockFormatter,
        mockRecipientResolver,
        undefined,
        mockEventBus as any,
      );

      const ok = await procWithBus.processItem(buildItem('c4-bus-throw'));
      expect(ok).toBe(true);
      expect(mockEventBus.publish).toHaveBeenCalledTimes(1);
      expect(mockTx.notificationOutbox.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            id: 'c4-bus-throw',
            status: OutboxStatus.CLAIMED,
          }),
          data: expect.objectContaining({ status: OutboxStatus.PROCESSED }),
        }),
      );
      expect(mockPrisma.notificationOutbox.updateMany).not.toHaveBeenCalled();
    });

    it('fences stale lease on commit (count === 0), does not emit SSE, and skips handleItemFailure', async () => {
      mockTx.notificationOutbox.updateMany.mockResolvedValue({ count: 0 });
      const mockEventBus = { publish: jest.fn() };
      const procWithBus = new NotificationOutboxProcessorService(
        mockPrisma,
        mockFormatter,
        mockRecipientResolver,
        undefined,
        mockEventBus as any,
      );

      const ok = await procWithBus.processItem(buildItem('f2-stale-commit'));
      expect(ok).toBe(false);
      expect(mockEventBus.publish).not.toHaveBeenCalled();
      expect(mockPrisma.notificationOutbox.updateMany).not.toHaveBeenCalled();
    });

    it('fences stale lease on failure and survives secondary DB error during handleItemFailure', async () => {
      mockFormatter.format.mockImplementation(() => {
        throw new Error('DB timeout inside processing');
      });
      mockPrisma.notificationOutbox.updateMany.mockRejectedValueOnce(
        new Error('PostgreSQL connection dropped'),
      );

      const ok = await processor.processItem(buildItem('f5-double-db-fail'));
      expect(ok).toBe(false);
      expect(mockPrisma.notificationOutbox.updateMany).toHaveBeenCalledTimes(1);
    });
  });
});
