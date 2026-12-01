import { SystemAlertEscalationService } from './system-alert-escalation.service';

describe('SystemAlertEscalationService', () => {
  let service: SystemAlertEscalationService;
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = { ...originalEnv };
    service = new SystemAlertEscalationService();
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it('onModuleInit logs error when SMTP_HOST is not configured', () => {
    delete process.env.SMTP_HOST;
    const errorSpy = jest.spyOn((service as any).logger, 'error');
    service.onModuleInit();
    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining('SMTP_HOST is not configured'),
    );
  });

  it('escalates un-SENT SYSTEM notification after threshold exactly once via checkPendingSystemEscalations (R2-b)', async () => {
    const mockPrisma = {
      notification: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'notif-sys-1',
            eventType: 'SYSTEM_BACKUP_FAILED',
            title: 'Backup failed',
            body: 'Disk error',
            pushDeliveries: [{ status: 'PENDING' }],
          },
        ]),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
    };

    jest
      .spyOn(service, 'sendEscalationAlert')
      .mockResolvedValue({ sent: true });

    const escalatedCount =
      await service.checkPendingSystemEscalations(mockPrisma);
    expect(escalatedCount).toBe(1);
    expect(mockPrisma.notification.updateMany).toHaveBeenCalledWith({
      where: { id: 'notif-sys-1', escalatedAt: null },
      data: { escalatedAt: expect.any(Date) },
    });
    expect(service.sendEscalationAlert).toHaveBeenCalledWith(
      expect.objectContaining({
        notificationId: 'notif-sys-1',
        eventType: 'SYSTEM_BACKUP_FAILED',
      }),
    );
  });

  it('does NOT escalate if notification already has an ACCEPTED push delivery', async () => {
    const mockPrisma = {
      notification: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'notif-sys-sent',
            eventType: 'SYSTEM_BACKUP_FAILED',
            title: 'Backup failed',
            body: 'Disk error',
            pushDeliveries: [{ status: 'ACCEPTED' }],
          },
        ]),
        updateMany: jest.fn(),
      },
    };

    const spy = jest
      .spyOn(service, 'sendEscalationAlert')
      .mockResolvedValue({ sent: true });

    const escalatedCount =
      await service.checkPendingSystemEscalations(mockPrisma);
    expect(escalatedCount).toBe(0);
    expect(mockPrisma.notification.updateMany).not.toHaveBeenCalled();
    expect(spy).not.toHaveBeenCalled();
  });
});
