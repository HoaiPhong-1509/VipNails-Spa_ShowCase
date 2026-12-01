import { Test, TestingModule } from '@nestjs/testing';
import { MonitoringController } from './monitoring.controller';
import { MonitoringService } from './monitoring.service';
import { AdminAuthGuard } from '../auth/guards/admin-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';

describe('MonitoringController', () => {
  let controller: MonitoringController;
  type MockMonitoringService = {
    getHealth: jest.Mock;
    getResources: jest.Mock;
    getBackupStatus: jest.Mock;
  };
  let service: MockMonitoringService;

  beforeEach(async () => {
    service = {
      getHealth: jest.fn().mockResolvedValue({ status: 'up' }),
      getResources: jest.fn().mockResolvedValue({ memory: {} }),
      getBackupStatus: jest.fn().mockResolvedValue({ configured: true }),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [MonitoringController],
      providers: [
        {
          provide: MonitoringService,
          useValue: service,
        },
      ],
    })
      .overrideGuard(AdminAuthGuard)
      .useValue({ canActivate: () => true })
      .overrideGuard(RolesGuard)
      .useValue({ canActivate: () => true })
      .compile();

    controller = module.get<MonitoringController>(MonitoringController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('should return health status', async () => {
    const result = await controller.getHealth();
    expect(result.status).toBe('up');
    expect(service.getHealth).toHaveBeenCalled();
  });

  it('should return resources', async () => {
    const result = await controller.getResources();
    expect(result).toHaveProperty('memory');
    expect(service.getResources).toHaveBeenCalled();
  });

  it('should return backup status', async () => {
    const result = await controller.getBackupStatus();
    expect(result.configured).toBe(true);
    expect(service.getBackupStatus).toHaveBeenCalled();
  });
});
