import { Test, TestingModule } from '@nestjs/testing';
import { BusinessSettingsService } from './business-settings.service';
import { PrismaService } from '../prisma/prisma.service';
import { NotFoundException, BadRequestException } from '@nestjs/common';
import { DayOfWeek, Prisma } from '@prisma/client';
import { UpdateBusinessSettingsDto } from './dto/update-business-settings.dto';
import { UpdateBusinessHoursDto } from './dto/update-business-hours.dto';

describe('BusinessSettingsService', () => {
  let service: BusinessSettingsService;
  type MockPrismaService = {
    businessSettings: {
      findFirst: jest.Mock;
      create: jest.Mock;
      update: jest.Mock;
    };
    businessHour: {
      findMany: jest.Mock;
      deleteMany: jest.Mock;
      createMany: jest.Mock;
    };
    $transaction: jest.Mock;
  };
  let prisma: MockPrismaService;

  beforeEach(async () => {
    prisma = {
      businessSettings: {
        findFirst: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
      },
      businessHour: {
        findMany: jest.fn(),
        deleteMany: jest.fn(),
        createMany: jest.fn(),
      },
      $transaction: jest.fn(<T>(cb: (tx: PrismaService) => Promise<T>) =>
        cb(prisma as unknown as PrismaService),
      ),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        BusinessSettingsService,
        {
          provide: PrismaService,
          useValue: prisma,
        },
      ],
    }).compile();

    service = module.get<BusinessSettingsService>(BusinessSettingsService);
    prisma = module.get<MockPrismaService>(PrismaService);
  });

  describe('getBusinessSettings', () => {
    it('should throw NotFoundException if not initialized', async () => {
      prisma.businessSettings.findFirst.mockResolvedValue(null);
      await expect(service.getBusinessSettings()).rejects.toThrow(
        NotFoundException,
      );
    });

    it('should return settings', async () => {
      const mockSettings = { id: '1', businessName: 'VIP Nails' };
      prisma.businessSettings.findFirst.mockResolvedValue(mockSettings);
      expect(await service.getBusinessSettings()).toEqual(mockSettings);
    });
  });

  describe('updateBusinessSettings', () => {
    it('should handle P2002 race condition (last concurrent initialization wins)', async () => {
      prisma.businessSettings.findFirst
        .mockResolvedValueOnce(null) // First check: null
        .mockResolvedValueOnce({ id: '1', businessName: 'Existing VIP' }); // Fallback check: returns newly created row

      const dto = { businessName: 'VIP New', timezone: 'UTC' };

      const p2002Error = new Prisma.PrismaClientKnownRequestError(
        'Unique constraint failed',
        {
          code: 'P2002',
          clientVersion: '6.19.3',
        },
      );

      prisma.businessSettings.create.mockRejectedValue(p2002Error);
      prisma.businessSettings.update.mockResolvedValue({
        id: '1',
        ...dto,
      });

      const result = await service.updateBusinessSettings(
        dto as unknown as UpdateBusinessSettingsDto,
      );
      expect(result).toEqual({ id: '1', ...dto });
      expect(prisma.businessSettings.update).toHaveBeenCalledWith({
        where: { id: '1' },
        data: { ...dto },
      });
    });
    it('should throw BadRequestException if creating without required fields', async () => {
      prisma.businessSettings.findFirst.mockResolvedValue(null);
      await expect(
        service.updateBusinessSettings(
          {} as unknown as UpdateBusinessSettingsDto,
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('should create settings if not exists', async () => {
      prisma.businessSettings.findFirst.mockResolvedValue(null);
      const dto = { businessName: 'VIP', timezone: 'UTC' };
      prisma.businessSettings.create.mockResolvedValue(dto);
      expect(
        await service.updateBusinessSettings(
          dto as unknown as UpdateBusinessSettingsDto,
        ),
      ).toEqual(dto);
      expect(prisma.businessSettings.create).toHaveBeenCalled();
    });

    it('should update existing settings', async () => {
      prisma.businessSettings.findFirst.mockResolvedValue({
        id: '1',
      });
      const dto = { businessName: 'VIP New' };
      prisma.businessSettings.update.mockResolvedValue({
        id: '1',
        ...dto,
      });
      expect(
        await service.updateBusinessSettings(
          dto as unknown as UpdateBusinessSettingsDto,
        ),
      ).toEqual({
        id: '1',
        ...dto,
      });
      expect(prisma.businessSettings.update).toHaveBeenCalled();
    });
  });

  describe('updateBusinessHours', () => {
    it('should throw BadRequestException if settings not initialized', async () => {
      prisma.businessSettings.findFirst.mockResolvedValue(null);
      await expect(service.updateBusinessHours({ hours: [] })).rejects.toThrow(
        BadRequestException,
      );
    });

    it('should reject duplicate days', async () => {
      prisma.businessSettings.findFirst.mockResolvedValue({
        id: '1',
      });
      const dto = {
        hours: [
          { dayOfWeek: DayOfWeek.MONDAY, isClosed: true },
          { dayOfWeek: DayOfWeek.MONDAY, isClosed: true },
        ],
      };
      await expect(
        service.updateBusinessHours(dto as unknown as UpdateBusinessHoursDto),
      ).rejects.toThrow('Duplicate day provided: MONDAY');
    });

    it('should reject open days missing openTime/closeTime', async () => {
      prisma.businessSettings.findFirst.mockResolvedValue({
        id: '1',
      });
      const dto = { hours: [{ dayOfWeek: DayOfWeek.MONDAY, isClosed: false }] };
      await expect(
        service.updateBusinessHours(dto as unknown as UpdateBusinessHoursDto),
      ).rejects.toThrow(BadRequestException);
    });

    it('should reject closeTime <= openTime', async () => {
      prisma.businessSettings.findFirst.mockResolvedValue({
        id: '1',
      });
      const dto = {
        hours: [
          {
            dayOfWeek: DayOfWeek.MONDAY,
            isClosed: false,
            openTime: '10:00',
            closeTime: '09:00',
          },
        ],
      };
      await expect(
        service.updateBusinessHours(dto as unknown as UpdateBusinessHoursDto),
      ).rejects.toThrow('closeTime must be strictly after openTime (MONDAY)');
    });

    it('should reject if not exactly 7 days provided', async () => {
      prisma.businessSettings.findFirst.mockResolvedValue({
        id: '1',
      });
      const dto = {
        hours: [
          {
            dayOfWeek: DayOfWeek.MONDAY,
            isClosed: true,
            openTime: null,
            closeTime: null,
          },
        ],
      };
      await expect(
        service.updateBusinessHours(dto as unknown as UpdateBusinessHoursDto),
      ).rejects.toThrow('Exactly 7 days of the week must be provided.');
    });

    it('should update valid hours', async () => {
      prisma.businessSettings.findFirst.mockResolvedValue({
        id: '1',
      });
      const hours = Object.values(DayOfWeek).map((d) => ({
        dayOfWeek: d,
        isClosed: true,
        openTime: null,
        closeTime: null,
      }));
      const dto = { hours };
      prisma.businessHour.findMany.mockResolvedValue(hours);
      expect(
        await service.updateBusinessHours(
          dto as unknown as UpdateBusinessHoursDto,
        ),
      ).toEqual(hours);
      expect(prisma.businessHour.deleteMany).toHaveBeenCalled();
      expect(prisma.businessHour.createMany).toHaveBeenCalled();
    });
  });
});
