import { Test, TestingModule } from '@nestjs/testing';
import { ParseUUIDPipe } from '@nestjs/common';
import { validate } from 'class-validator';
import { plainToInstance } from 'class-transformer';
import { CustomersController } from './customers.controller';
import { CustomersService } from './customers.service';
import { AdminAuthGuard } from '../auth/guards/admin-auth.guard';
import { AuthService } from '../auth/auth.service';
import { GetCustomerHistoryQueryDto } from './dto/get-customer-history-query.dto';
import { GetCustomersQueryDto } from './dto/get-customers-query.dto';

describe('CustomersController', () => {
  let controller: CustomersController;

  const mockCustomersService = {
    getCustomers: jest.fn(),
    getCustomerById: jest.fn(),
    updateCustomer: jest.fn(),
  };

  const mockAuthService = {
    validateSession: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      controllers: [CustomersController],
      providers: [
        { provide: CustomersService, useValue: mockCustomersService },
        { provide: AuthService, useValue: mockAuthService },
        AdminAuthGuard,
      ],
    }).compile();

    controller = module.get<CustomersController>(CustomersController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  describe('getCustomers', () => {
    it('should delegate query parameters to service', async () => {
      const query = { page: 2, limit: 20, search: 'Alice' };
      const expectedResult = {
        data: [],
        meta: { total: 0, page: 2, limit: 20, totalPages: 1 },
      };
      mockCustomersService.getCustomers.mockResolvedValue(expectedResult);

      const result = await controller.getCustomers(query);
      expect(mockCustomersService.getCustomers).toHaveBeenCalledWith(query);
      expect(result).toBe(expectedResult);
    });
  });

  describe('getCustomerById', () => {
    it('should delegate customer id and query to service', async () => {
      const validUuid = 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11';
      const query = { page: 1, limit: 10, tab: 'bookings' as const };
      const mockResult = { customer: { id: validUuid, name: 'Alice' } };
      mockCustomersService.getCustomerById.mockResolvedValue(mockResult);

      const result = await controller.getCustomerById(validUuid, query);
      expect(mockCustomersService.getCustomerById).toHaveBeenCalledWith(
        validUuid,
        query,
      );
      expect(result).toBe(mockResult);
    });

    it('should reject invalid UUID before invoking service when using ParseUUIDPipe', async () => {
      const pipe = new ParseUUIDPipe();
      await expect(
        pipe.transform('invalid-uuid', { type: 'param' }),
      ).rejects.toThrow();

      const validUuid = 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11';
      await expect(pipe.transform(validUuid, { type: 'param' })).resolves.toBe(
        validUuid,
      );
    });
  });

  describe('updateCustomer', () => {
    it('should delegate id and update DTO to service', async () => {
      const dto = { name: 'Alice Smith', phone: '555-010-0199' };
      const mockUpdated = {
        id: 'cust-1',
        name: 'Alice Smith',
        phone: '(555) 010-0199',
      };
      mockCustomersService.updateCustomer.mockResolvedValue(mockUpdated);

      const result = await controller.updateCustomer('cust-1', dto);
      expect(mockCustomersService.updateCustomer).toHaveBeenCalledWith(
        'cust-1',
        dto,
      );
      expect(result).toBe(mockUpdated);
    });
  });

  describe('GetCustomerHistoryQueryDto validation', () => {
    it('should accept allowed page sizes 10, 20, and 50 and transform numeric strings', async () => {
      const dto10 = plainToInstance(GetCustomerHistoryQueryDto, { limit: 10 });
      const errors10 = await validate(dto10);
      expect(errors10).toHaveLength(0);

      const dto20 = plainToInstance(GetCustomerHistoryQueryDto, {
        limit: '20',
      });
      const errors20 = await validate(dto20);
      expect(errors20).toHaveLength(0);
      expect(dto20.limit).toBe(20);

      const dto50 = plainToInstance(GetCustomerHistoryQueryDto, { limit: 50 });
      const errors50 = await validate(dto50);
      expect(errors50).toHaveLength(0);
    });

    it('should accept allowed per-list page sizes 10, 20, 50 independently', async () => {
      const dto = plainToInstance(GetCustomerHistoryQueryDto, {
        bookingLimit: '10',
        checkInLimit: 20,
        claimsLimit: '50',
      });
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
      expect(dto.bookingLimit).toBe(10);
      expect(dto.checkInLimit).toBe(20);
      expect(dto.claimsLimit).toBe(50);
    });

    it('should reject invalid page sizes (1, 15, 49, 51, 0, negative, fractional)', async () => {
      // 1 is not allowed
      const dto1 = plainToInstance(GetCustomerHistoryQueryDto, { limit: 1 });
      const errors1 = await validate(dto1);
      expect(errors1.some((e) => e.property === 'limit')).toBe(true);

      // 15 is not allowed
      const dto15 = plainToInstance(GetCustomerHistoryQueryDto, { limit: 15 });
      const errors15 = await validate(dto15);
      expect(errors15.some((e) => e.property === 'limit')).toBe(true);

      // 49 is not allowed on bookingLimit
      const dto49 = plainToInstance(GetCustomerHistoryQueryDto, {
        bookingLimit: 49,
      });
      const errors49 = await validate(dto49);
      expect(errors49.some((e) => e.property === 'bookingLimit')).toBe(true);

      // 51 is not allowed on checkInLimit
      const dto51 = plainToInstance(GetCustomerHistoryQueryDto, {
        checkInLimit: 51,
      });
      const errors51 = await validate(dto51);
      expect(errors51.some((e) => e.property === 'checkInLimit')).toBe(true);

      // 0 is not allowed on claimsLimit
      const dto0 = plainToInstance(GetCustomerHistoryQueryDto, {
        claimsLimit: 0,
      });
      const errors0 = await validate(dto0);
      expect(errors0.some((e) => e.property === 'claimsLimit')).toBe(true);

      // Negative number is not allowed
      const dtoNeg = plainToInstance(GetCustomerHistoryQueryDto, {
        limit: -10,
      });
      const errorsNeg = await validate(dtoNeg);
      expect(errorsNeg.some((e) => e.property === 'limit')).toBe(true);

      // Fractional number is not allowed
      const dtoFrac = plainToInstance(GetCustomerHistoryQueryDto, {
        limit: 10.5,
      });
      const errorsFrac = await validate(dtoFrac);
      expect(errorsFrac.some((e) => e.property === 'limit')).toBe(true);
    });

    it('should preserve default values when pagination parameters are omitted', async () => {
      const dto = plainToInstance(GetCustomerHistoryQueryDto, {});
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
      expect(dto.page).toBe(1);
      expect(dto.limit).toBe(10);
      expect(dto.tab).toBe('all');
      expect(dto.bookingPage).toBeUndefined();
      expect(dto.bookingLimit).toBeUndefined();
      expect(dto.checkInPage).toBeUndefined();
      expect(dto.checkInLimit).toBeUndefined();
      expect(dto.claimsPage).toBeUndefined();
      expect(dto.claimsLimit).toBeUndefined();
    });

    it('should reject invalid page numbers (0, negative, fractional)', async () => {
      const dtoZero = plainToInstance(GetCustomerHistoryQueryDto, { page: 0 });
      const errorsZero = await validate(dtoZero);
      expect(errorsZero.some((e) => e.property === 'page')).toBe(true);

      const dtoNeg = plainToInstance(GetCustomerHistoryQueryDto, {
        bookingPage: -1,
      });
      const errorsNeg = await validate(dtoNeg);
      expect(errorsNeg.some((e) => e.property === 'bookingPage')).toBe(true);

      const dtoFrac = plainToInstance(GetCustomerHistoryQueryDto, {
        checkInPage: 2.5,
      });
      const errorsFrac = await validate(dtoFrac);
      expect(errorsFrac.some((e) => e.property === 'checkInPage')).toBe(true);
    });
  });

  describe('GetCustomersQueryDto validation', () => {
    it('should accept allowed page sizes 10, 20, and 50 and transform numeric strings', async () => {
      const dto10 = plainToInstance(GetCustomersQueryDto, { limit: 10 });
      const errors10 = await validate(dto10);
      expect(errors10).toHaveLength(0);

      const dto20 = plainToInstance(GetCustomersQueryDto, { limit: '20' });
      const errors20 = await validate(dto20);
      expect(errors20).toHaveLength(0);
      expect(dto20.limit).toBe(20);

      const dto50 = plainToInstance(GetCustomersQueryDto, { limit: 50 });
      const errors50 = await validate(dto50);
      expect(errors50).toHaveLength(0);
    });

    it('should reject invalid page sizes (1, 15, 49, 51, 0, negative, fractional)', async () => {
      const dto1 = plainToInstance(GetCustomersQueryDto, { limit: 1 });
      const errors1 = await validate(dto1);
      expect(errors1.some((e) => e.property === 'limit')).toBe(true);

      const dto15 = plainToInstance(GetCustomersQueryDto, { limit: 15 });
      const errors15 = await validate(dto15);
      expect(errors15.some((e) => e.property === 'limit')).toBe(true);

      const dto49 = plainToInstance(GetCustomersQueryDto, { limit: 49 });
      const errors49 = await validate(dto49);
      expect(errors49.some((e) => e.property === 'limit')).toBe(true);

      const dto51 = plainToInstance(GetCustomersQueryDto, { limit: 51 });
      const errors51 = await validate(dto51);
      expect(errors51.some((e) => e.property === 'limit')).toBe(true);

      const dto0 = plainToInstance(GetCustomersQueryDto, { limit: 0 });
      const errors0 = await validate(dto0);
      expect(errors0.some((e) => e.property === 'limit')).toBe(true);

      const dtoNeg = plainToInstance(GetCustomersQueryDto, { limit: -10 });
      const errorsNeg = await validate(dtoNeg);
      expect(errorsNeg.some((e) => e.property === 'limit')).toBe(true);

      const dtoFrac = plainToInstance(GetCustomersQueryDto, { limit: 10.5 });
      const errorsFrac = await validate(dtoFrac);
      expect(errorsFrac.some((e) => e.property === 'limit')).toBe(true);
    });

    it('should preserve default values when pagination parameters are omitted', async () => {
      const dto = plainToInstance(GetCustomersQueryDto, {});
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
      expect(dto.page).toBe(1);
      expect(dto.limit).toBe(10);
      expect(dto.search).toBeUndefined();
    });

    it('should reject invalid page numbers (0, negative, fractional)', async () => {
      const dtoZero = plainToInstance(GetCustomersQueryDto, { page: 0 });
      const errorsZero = await validate(dtoZero);
      expect(errorsZero.some((e) => e.property === 'page')).toBe(true);

      const dtoNeg = plainToInstance(GetCustomersQueryDto, { page: -1 });
      const errorsNeg = await validate(dtoNeg);
      expect(errorsNeg.some((e) => e.property === 'page')).toBe(true);

      const dtoFrac = plainToInstance(GetCustomersQueryDto, { page: 2.5 });
      const errorsFrac = await validate(dtoFrac);
      expect(errorsFrac.some((e) => e.property === 'page')).toBe(true);
    });
  });
});
