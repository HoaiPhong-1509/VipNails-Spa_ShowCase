import { Test, TestingModule } from '@nestjs/testing';
import { BusinessSettingsController } from './business-settings.controller';
import { BusinessSettingsService } from './business-settings.service';
import { AdminAuthGuard } from '../auth/guards/admin-auth.guard';

describe('BusinessSettingsController', () => {
  let controller: BusinessSettingsController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [BusinessSettingsController],
      providers: [
        {
          provide: BusinessSettingsService,
          useValue: {
            getBusinessSettings: jest.fn(),
            updateBusinessSettings: jest.fn(),
            getBusinessHours: jest.fn(),
            updateBusinessHours: jest.fn(),
          },
        },
      ],
    })
      .overrideGuard(AdminAuthGuard)
      .useValue({
        canActivate: () => true,
      })
      .compile();

    controller = module.get<BusinessSettingsController>(
      BusinessSettingsController,
    );
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });
});
