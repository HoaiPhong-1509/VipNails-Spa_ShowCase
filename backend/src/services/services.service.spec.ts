import { Test, TestingModule } from '@nestjs/testing';
import { ServicesService } from './services.service';
import { PrismaService } from '../prisma/prisma.service';
import { NotFoundException } from '@nestjs/common';
import { PriceType, Prisma } from '@prisma/client';

describe('ServicesService', () => {
  let service: ServicesService;

  const mockPrisma = {
    serviceCategory: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
    service: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
      count: jest.fn(),
    },
    appointmentGuestService: {
      count: jest.fn(),
    },
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ServicesService,
        { provide: PrismaService, useValue: mockPrisma },
      ],
    }).compile();

    service = module.get<ServicesService>(ServicesService);
  });

  describe('Category Management', () => {
    it('should get categories ordered by orderIndex', async () => {
      const mockCategories = [
        { id: 'cat-1', name: 'Manicures', orderIndex: 0, isActive: true },
      ];
      mockPrisma.serviceCategory.findMany.mockResolvedValue(mockCategories);

      const result = await service.getCategories();
      expect(result).toEqual(mockCategories);
      expect(mockPrisma.serviceCategory.findMany).toHaveBeenCalledWith({
        orderBy: { orderIndex: 'asc' },
      });
    });

    it('should create a category', async () => {
      const dto = { name: 'Pedicures', isActive: true, orderIndex: 1 };
      mockPrisma.serviceCategory.create.mockResolvedValue({
        id: 'cat-2',
        ...dto,
      });

      const result = await service.createCategory(dto);
      expect(result).toEqual({ id: 'cat-2', ...dto });
      expect(mockPrisma.serviceCategory.create).toHaveBeenCalledWith({
        data: dto,
      });
    });

    it('should update a category', async () => {
      const dto = { name: 'Luxury Pedicures' };
      mockPrisma.serviceCategory.update.mockResolvedValue({
        id: 'cat-2',
        name: 'Luxury Pedicures',
        isActive: true,
        orderIndex: 1,
      });

      const result = await service.updateCategory('cat-2', dto);
      expect(result.name).toBe('Luxury Pedicures');
    });

    it('should throw NotFoundException when updating non-existent category', async () => {
      mockPrisma.serviceCategory.update.mockRejectedValue(
        new Error('Record to update not found'),
      );
      await expect(
        service.updateCategory('invalid-id', { name: 'New' }),
      ).rejects.toThrow(NotFoundException);
    });

    it('should activate and deactivate a category via updateCategory', async () => {
      mockPrisma.serviceCategory.update.mockResolvedValue({
        id: 'cat-1',
        name: 'Manicures',
        isActive: false,
      });
      const deactivated = await service.updateCategory('cat-1', {
        isActive: false,
      });
      expect(deactivated.isActive).toBe(false);

      mockPrisma.serviceCategory.update.mockResolvedValue({
        id: 'cat-1',
        name: 'Manicures',
        isActive: true,
      });
      const activated = await service.updateCategory('cat-1', {
        isActive: true,
      });
      expect(activated.isActive).toBe(true);
    });
  });

  describe('Service Management', () => {
    it('should get services ordered by category and orderIndex', async () => {
      const mockServices = [
        {
          id: 'svc-1',
          name: 'Classic Manicure',
          categoryId: 'cat-1',
          isActive: true,
        },
      ];
      mockPrisma.service.findMany.mockResolvedValue(mockServices);

      const result = await service.getServices();
      expect(result).toEqual(mockServices);
      expect(mockPrisma.service.findMany).toHaveBeenCalledWith({
        orderBy: [{ category: { orderIndex: 'asc' } }, { orderIndex: 'asc' }],
        include: { category: true },
      });
    });

    it('should create a service when category exists', async () => {
      mockPrisma.serviceCategory.findUnique.mockResolvedValue({
        id: 'cat-1',
        name: 'Manicures',
      });
      const dto = {
        categoryId: 'cat-1',
        name: 'Gel Manicure',
        price: 45,
        priceType: PriceType.FIXED,
        durationMinutes: 45,
        isActive: true,
      };
      mockPrisma.service.create.mockResolvedValue({
        id: 'svc-2',
        ...dto,
        price: new Prisma.Decimal(45),
      });

      const result = await service.createService(dto);
      expect(result.id).toBe('svc-2');
      expect(mockPrisma.service.create).toHaveBeenCalledWith({ data: dto });
    });

    it('should throw NotFoundException when creating a service in non-existent category', async () => {
      mockPrisma.serviceCategory.findUnique.mockResolvedValue(null);
      const dto = {
        categoryId: 'cat-invalid',
        name: 'Invalid Service',
        price: 20,
        durationMinutes: 30,
      };
      await expect(service.createService(dto)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('should update service details', async () => {
      mockPrisma.service.update.mockResolvedValue({
        id: 'svc-1',
        name: 'Updated Manicure',
        price: new Prisma.Decimal(55),
        durationMinutes: 50,
      });

      const result = await service.updateService('svc-1', {
        name: 'Updated Manicure',
        price: 55,
        durationMinutes: 50,
      });
      expect(result.name).toBe('Updated Manicure');
    });

    it('should activate and deactivate a service via updateService', async () => {
      mockPrisma.service.update.mockResolvedValue({
        id: 'svc-1',
        name: 'Classic Manicure',
        isActive: false,
      });
      const deactivated = await service.updateService('svc-1', {
        isActive: false,
      });
      expect(deactivated.isActive).toBe(false);

      mockPrisma.service.update.mockResolvedValue({
        id: 'svc-1',
        name: 'Classic Manicure',
        isActive: true,
      });
      const activated = await service.updateService('svc-1', {
        isActive: true,
      });
      expect(activated.isActive).toBe(true);
    });

    it('should throw NotFoundException when updating non-existent service', async () => {
      mockPrisma.service.update.mockRejectedValue(
        new Error('Record not found'),
      );
      await expect(
        service.updateService('svc-none', { name: 'Test' }),
      ).rejects.toThrow(NotFoundException);
    });
  });
});
