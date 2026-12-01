import { NotificationHealthController } from './notification-health.controller';
import { AdminNotificationsService } from '../services/admin-notifications.service';

describe('NotificationHealthController', () => {
  let controller: NotificationHealthController;
  let mockService: any;

  beforeEach(() => {
    mockService = {
      getPublicNotificationHealth: jest.fn().mockResolvedValue({
        status: 'ok',
        timestamp: new Date().toISOString(),
      }),
    };
    controller = new NotificationHealthController(
      mockService as unknown as AdminNotificationsService,
    );
  });

  it('delegates public health check to AdminNotificationsService and returns 200 with empty body', async () => {
    const mockRes = {
      status: jest.fn().mockReturnThis(),
      end: jest.fn(),
    } as any;
    await controller.checkHealth(mockRes);
    expect(mockRes.status).toHaveBeenCalledWith(200);
    expect(mockRes.end).toHaveBeenCalled();
    expect(mockService.getPublicNotificationHealth).toHaveBeenCalledTimes(1);
  });

  it('returns 503 with empty body when notification system is degraded', async () => {
    mockService.getPublicNotificationHealth.mockRejectedValue(
      new Error('Degraded pipeline'),
    );
    const mockRes = {
      status: jest.fn().mockReturnThis(),
      end: jest.fn(),
    } as any;
    await controller.checkHealth(mockRes);
    expect(mockRes.status).toHaveBeenCalledWith(503);
    expect(mockRes.end).toHaveBeenCalled();
  });
});
