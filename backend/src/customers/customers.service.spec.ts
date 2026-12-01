import { Test, TestingModule } from '@nestjs/testing';
import { CustomersService, formatPhoneNumber } from './customers.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  NotFoundException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';

describe('CustomersService', () => {
  let service: CustomersService;

  const mockPrisma = {
    customer: {
      count: jest.fn<Promise<number>, [Prisma.CustomerCountArgs?]>(),
      findMany: jest.fn<Promise<unknown>, [Prisma.CustomerFindManyArgs?]>(),
      findUnique: jest.fn<Promise<unknown>, [Prisma.CustomerFindUniqueArgs]>(),
      update: jest.fn<Promise<unknown>, [Prisma.CustomerUpdateArgs]>(),
    },
    appointment: {
      count: jest.fn<Promise<number>, [Prisma.AppointmentCountArgs?]>(),
      findFirst: jest.fn<
        Promise<unknown>,
        [Prisma.AppointmentFindFirstArgs?]
      >(),
      findMany: jest.fn<Promise<unknown>, [Prisma.AppointmentFindManyArgs?]>(),
      groupBy: jest.fn<Promise<unknown>, [Prisma.AppointmentGroupByArgs]>(),
    },
    appointmentGuest: {
      aggregate: jest.fn<
        Promise<unknown>,
        [Prisma.AppointmentGuestAggregateArgs]
      >(),
    },
    checkinRewardClaim: {
      count: jest.fn<Promise<number>, [Prisma.CheckinRewardClaimCountArgs?]>(),
      findMany: jest.fn<
        Promise<unknown>,
        [Prisma.CheckinRewardClaimFindManyArgs?]
      >(),
    },
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CustomersService,
        { provide: PrismaService, useValue: mockPrisma },
      ],
    }).compile();

    service = module.get<CustomersService>(CustomersService);
  });

  describe('formatPhoneNumber', () => {
    it('should format 10 digit phones to (XXX) XXX-XXXX', () => {
      expect(formatPhoneNumber('5550100199')).toBe('(555) 010-0199');
    });

    it('should format 11 digit phones starting with 1 to (XXX) XXX-XXXX', () => {
      expect(formatPhoneNumber('+15550100199')).toBe('(555) 010-0199');
      expect(formatPhoneNumber('15550100199')).toBe('(555) 010-0199');
    });

    it('should return empty string or original if unformattable', () => {
      expect(formatPhoneNumber('')).toBe('');
      expect(formatPhoneNumber('+44123456789')).toBe('+44123456789');
    });
  });

  describe('getCustomers', () => {
    it('should return paginated customers with completed visit and latest booking stats', async () => {
      const mockCustomerData = [
        {
          id: 'cust-1',
          firstName: 'Alice',
          lastName: 'Smith',
          normalizedPhone: '+15550100199',
          email: 'alice@example.com',
          createdAt: new Date('2026-01-01T10:00:00Z'),
          _count: { appointments: 2 },
          appointments: [
            {
              id: 'appt-1',
              startAt: new Date('2026-03-01T14:00:00Z'),
              endAt: new Date('2026-03-01T15:00:00Z'),
              status: 'COMPLETED',
              source: 'ONLINE',
              partySize: 1,
              checkedInAt: new Date('2026-03-01T13:55:00Z'),
              guests: [
                {
                  guestIndex: 1,
                  totalPrice: new Prisma.Decimal(50),
                  services: [{ serviceNameSnapshot: 'Gel Manicure' }],
                },
              ],
            },
            {
              id: 'appt-2',
              startAt: new Date('2026-02-01T14:00:00Z'),
              endAt: new Date('2026-02-01T15:00:00Z'),
              status: 'CHECKED_IN',
              source: 'WALK_IN',
              partySize: 1,
              checkedInAt: new Date('2026-02-01T13:58:00Z'),
              guests: [
                {
                  guestIndex: 1,
                  totalPrice: new Prisma.Decimal(35),
                  services: [{ serviceNameSnapshot: 'Classic Pedicure' }],
                },
              ],
            },
          ],
        },
      ];

      mockPrisma.customer.count.mockResolvedValue(1);
      mockPrisma.appointment.groupBy.mockResolvedValue([
        { customerId: 'cust-1', _count: { id: 2 } },
      ]);
      mockPrisma.customer.findMany.mockResolvedValue(mockCustomerData);
      mockPrisma.appointment.findMany
        .mockResolvedValueOnce([mockCustomerData[0].appointments[0]])
        .mockResolvedValueOnce([mockCustomerData[0].appointments[0]]);

      const result = await service.getCustomers({ page: 1, limit: 10 });

      expect(mockPrisma.customer.count).toHaveBeenCalled();
      expect(mockPrisma.customer.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          skip: 0,
          take: 10,
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        }),
      );

      expect(result.meta.total).toBe(1);
      expect(result.meta.totalPages).toBe(1);
      expect(result.summary.totalCustomers).toBe(1);
      expect(result.summary.returningCount).toBe(1);
      expect(result.summary.newCount).toBe(0);
      expect(result.data).toHaveLength(1);

      const customer = result.data[0];
      expect(customer.id).toBe('cust-1');
      expect(customer.name).toBe('Alice Smith');
      expect(customer.phone).toBe('(555) 010-0199');
      expect(customer.totalCompletedVisits).toBe(2);
      expect(customer.lastCompletedVisit).not.toBeNull();
      expect(customer.lastCompletedVisit?.services).toBe('Gel Manicure');
      expect(customer.latestBooking).not.toBeNull();
      expect(customer.latestBooking?.status).toBe('COMPLETED');
    });

    it('should compute directory summary metrics for mixed returning and new customers', async () => {
      mockPrisma.customer.count.mockResolvedValue(5);
      mockPrisma.appointment.groupBy.mockResolvedValue([
        { customerId: 'cust-1', _count: { id: 3 } },
        { customerId: 'cust-2', _count: { id: 2 } },
      ]);
      mockPrisma.customer.findMany.mockResolvedValue([]);

      const result = await service.getCustomers({ page: 2, limit: 20 });

      expect(result.summary.totalCustomers).toBe(5);
      expect(result.summary.returningCount).toBe(2);
      expect(result.summary.newCount).toBe(3);
      expect(result.meta.total).toBe(5);
    });

    it('should compute zero counts when no customers exist', async () => {
      mockPrisma.customer.count.mockResolvedValue(0);
      mockPrisma.appointment.groupBy.mockResolvedValue([]);
      mockPrisma.customer.findMany.mockResolvedValue([]);

      const result = await service.getCustomers({ page: 1, limit: 10 });

      expect(result.summary.totalCustomers).toBe(0);
      expect(result.summary.returningCount).toBe(0);
      expect(result.summary.newCount).toBe(0);
      expect(result.data).toEqual([]);
    });

    it('should construct search query matching name or digits in phone and scope summary', async () => {
      mockPrisma.customer.count.mockResolvedValue(0);
      mockPrisma.appointment.groupBy.mockResolvedValue([]);
      mockPrisma.customer.findMany.mockResolvedValue([]);

      await service.getCustomers({ page: 1, limit: 10, search: 'Alice 704' });

      expect(mockPrisma.customer.findMany).toHaveBeenCalledTimes(1);
      const calls = mockPrisma.customer.findMany.mock.calls as unknown[][];
      const callArg = calls[0]?.[0] as
        | { where?: { OR?: Array<Record<string, unknown>> } }
        | undefined;
      expect(callArg?.where?.OR).toBeDefined();
      const stringifiedOr = JSON.stringify(callArg?.where?.OR);
      expect(stringifiedOr).toContain('Alice 704');
      expect(stringifiedOr).toContain('704');

      // Verify groupBy received the search where clause on customer
      const groupByCalls = mockPrisma.appointment.groupBy.mock
        .calls as unknown[][];
      const groupByArg = groupByCalls[0]?.[0] as
        | Prisma.AppointmentGroupByArgs
        | undefined;
      expect(groupByArg?.where?.customer).toBeDefined();
      const stringifiedGroupCustomer = JSON.stringify(
        groupByArg?.where?.customer,
      );
      expect(stringifiedGroupCustomer).toContain('Alice 704');
    });
  });

  describe('getCustomerById', () => {
    const customerId = 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11';
    const mockCustomerRecord = {
      id: customerId,
      firstName: 'Jane',
      lastName: 'Doe',
      normalizedPhone: '+15550100199',
      email: 'jane@example.com',
      createdAt: new Date('2026-01-01T10:00:00Z'),
      updatedAt: new Date('2026-01-02T10:00:00Z'),
    };

    const mockApptFuture = {
      id: 'appt-future',
      startAt: new Date('2026-12-01T14:00:00Z'),
      endAt: new Date('2026-12-01T15:00:00Z'),
      status: 'CONFIRMED',
      source: 'ONLINE',
      partySize: 1,
      notes: 'Allergy note',
      checkedInAt: null,
      checkInBusinessDate: null,
      createdAt: new Date('2026-11-20T10:00:00Z'),
      guests: [
        {
          guestIndex: 1,
          totalPrice: new Prisma.Decimal(60),
          services: [{ serviceNameSnapshot: 'VIP Spa Pedicure' }],
        },
      ],
    };

    const mockApptPast = {
      id: 'appt-past-completed',
      startAt: new Date('2026-02-01T14:00:00Z'),
      endAt: new Date('2026-02-01T15:00:00Z'),
      status: 'COMPLETED',
      source: 'ONLINE',
      partySize: 1,
      notes: null,
      checkedInAt: new Date('2026-02-01T13:50:00Z'),
      checkInBusinessDate: '2026-02-01',
      createdAt: new Date('2026-01-25T10:00:00Z'),
      guests: [
        {
          guestIndex: 1,
          totalPrice: new Prisma.Decimal(45),
          services: [{ serviceNameSnapshot: 'Deluxe Manicure' }],
        },
      ],
    };

    const mockClaimRecord = {
      id: 'claim-1',
      eventId: 'event-1',
      claimCode: 'VIP-9999',
      rewardSummary: '$10 OFF Next Service',
      visitsCompleted: 5,
      isRedeemed: false,
      redeemedAt: null,
      createdAt: new Date('2026-02-01T15:05:00Z'),
      event: { id: 'event-1', name: 'Stamp Card Loyalty' },
    };

    const setupMocks = () => {
      mockPrisma.customer.findUnique.mockResolvedValue(mockCustomerRecord);
      // appointment.count calls: 1: totalAppointments (2), 2: totalCompletedVisits (1), 3: upcoming (1), 4: checkIns (1)
      mockPrisma.appointment.count
        .mockResolvedValueOnce(2) // totalAppointments
        .mockResolvedValueOnce(1) // totalCompletedVisits
        .mockResolvedValueOnce(1) // upcomingAppointmentsCount
        .mockResolvedValueOnce(1); // totalCheckIns

      // appointment.findFirst calls: 1: firstVisit, 2: lastCompleted, 3: latestBooking
      mockPrisma.appointment.findFirst
        .mockResolvedValueOnce({
          startAt: mockApptPast.startAt,
          checkedInAt: mockApptPast.checkedInAt,
        })
        .mockResolvedValueOnce({
          startAt: mockApptPast.startAt,
          checkedInAt: mockApptPast.checkedInAt,
        })
        .mockResolvedValueOnce(mockApptFuture);

      mockPrisma.appointmentGuest.aggregate.mockResolvedValue({
        _sum: { totalPrice: new Prisma.Decimal(45) },
      });

      // appointment.findMany calls: 1: bookingRecords, 2: checkInRecords
      mockPrisma.appointment.findMany
        .mockResolvedValueOnce([mockApptFuture, mockApptPast])
        .mockResolvedValueOnce([mockApptPast]);

      mockPrisma.checkinRewardClaim.count.mockResolvedValue(1);
      mockPrisma.checkinRewardClaim.findMany.mockResolvedValue([
        mockClaimRecord,
      ]);
    };

    it('1. should throw NotFoundException if customer does not exist', async () => {
      mockPrisma.customer.findUnique.mockResolvedValue(null);

      await expect(service.getCustomerById(customerId)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('2. should return complete customer profile, activity summary, and paginated lists with default values', async () => {
      setupMocks();

      const result = await service.getCustomerById(customerId);

      expect(result.customer.id).toBe(customerId);
      expect(result.customer.name).toBe('Jane Doe');
      expect(result.customer.phone).toBe('(555) 010-0199');
      expect(result.activitySummary.totalCompletedVisits).toBe(1);
      expect(result.activitySummary.totalAppointments).toBe(2);
      expect(result.activitySummary.upcomingAppointmentsCount).toBe(1);
      expect(result.activitySummary.totalSpend).toBe('45.00');

      // Booking history pagination
      expect(result.bookingHistory.meta.page).toBe(1);
      expect(result.bookingHistory.meta.limit).toBe(10);
      expect(result.bookingHistory.meta.total).toBe(2);
      expect(result.bookingHistory.meta.totalPages).toBe(1);
      expect(result.bookingHistory.data).toHaveLength(2);

      // Check-in history pagination
      expect(result.checkInHistory.meta.page).toBe(1);
      expect(result.checkInHistory.meta.limit).toBe(10);
      expect(result.checkInHistory.meta.total).toBe(1);
      expect(result.checkInHistory.meta.totalPages).toBe(1);
      expect(result.checkInHistory.data).toHaveLength(1);
      expect(result.checkInHistory.data[0].id).toBe('appt-past-completed');

      // Reward claims pagination
      expect(result.rewardClaims.meta.page).toBe(1);
      expect(result.rewardClaims.meta.limit).toBe(10);
      expect(result.rewardClaims.meta.total).toBe(1);
      expect(result.rewardClaims.meta.totalPages).toBe(1);
      expect(result.rewardClaims.data).toHaveLength(1);
      expect(result.rewardClaims.data[0].claimCode).toBe('VIP-9999');
      expect(result.rewardClaims.data[0].eventName).toBe('Stamp Card Loyalty');
    });

    it('3. should support custom per-list pagination and calculate skip/take correctly', async () => {
      setupMocks();

      await service.getCustomerById(customerId, {
        bookingPage: 2,
        bookingLimit: 20,
        checkInPage: 3,
        checkInLimit: 50,
        claimsPage: 4,
        claimsLimit: 10,
      });

      // Verify booking query skip & take
      const bookingCall = mockPrisma.appointment.findMany.mock
        .calls[0][0] as Prisma.AppointmentFindManyArgs;
      expect(bookingCall.skip).toBe(20);
      expect(bookingCall.take).toBe(20);

      // Verify checkin query skip & take
      const checkInCall = mockPrisma.appointment.findMany.mock
        .calls[1][0] as Prisma.AppointmentFindManyArgs;
      expect(checkInCall.skip).toBe(100);
      expect(checkInCall.take).toBe(50);

      // Verify claims query skip & take
      const claimsCall = mockPrisma.checkinRewardClaim.findMany.mock
        .calls[0][0] as Prisma.CheckinRewardClaimFindManyArgs;
      expect(claimsCall.skip).toBe(30);
      expect(claimsCall.take).toBe(10);
    });

    it('4. should isolate pagination state when tab is specified', async () => {
      setupMocks();

      // Only check-ins page is updated; bookings and claims remain at page 1
      await service.getCustomerById(customerId, {
        tab: 'checkins',
        page: 3,
        limit: 20,
      });

      const bookingCall = mockPrisma.appointment.findMany.mock
        .calls[0][0] as Prisma.AppointmentFindManyArgs;
      expect(bookingCall.skip).toBe(0);
      expect(bookingCall.take).toBe(10);

      const checkInCall = mockPrisma.appointment.findMany.mock
        .calls[1][0] as Prisma.AppointmentFindManyArgs;
      expect(checkInCall.skip).toBe(40);
      expect(checkInCall.take).toBe(20);

      const claimsCall = mockPrisma.checkinRewardClaim.findMany.mock
        .calls[0][0] as Prisma.CheckinRewardClaimFindManyArgs;
      expect(claimsCall.skip).toBe(0);
      expect(claimsCall.take).toBe(10);
    });

    it('5. should enforce database-level filtering for booking history (ONLINE only) and check-in history (checkedInAt not null)', async () => {
      setupMocks();

      await service.getCustomerById(customerId);

      const bookingCountCall = mockPrisma.appointment.count.mock
        .calls[0][0] as Prisma.AppointmentCountArgs;
      expect(bookingCountCall.where).toEqual({
        customerId,
        source: 'ONLINE',
      });

      const bookingFindCall = mockPrisma.appointment.findMany.mock
        .calls[0][0] as Prisma.AppointmentFindManyArgs;
      expect(bookingFindCall.where).toEqual({
        customerId,
        source: 'ONLINE',
      });

      const checkInCountCall = mockPrisma.appointment.count.mock
        .calls[3][0] as Prisma.AppointmentCountArgs;
      expect(checkInCountCall.where).toEqual({
        customerId,
        checkedInAt: { not: null },
      });

      const checkInFindCall = mockPrisma.appointment.findMany.mock
        .calls[1][0] as Prisma.AppointmentFindManyArgs;
      expect(checkInFindCall.where).toEqual({
        customerId,
        checkedInAt: { not: null },
      });
    });

    it('6. should use deterministic stable ordering with unique tie-breaker id on all three lists', async () => {
      setupMocks();

      await service.getCustomerById(customerId);

      // Bookings: startAt DESC, id DESC
      const bookingFind = mockPrisma.appointment.findMany.mock
        .calls[0][0] as Prisma.AppointmentFindManyArgs;
      expect(bookingFind.orderBy).toEqual([
        { startAt: 'desc' },
        { id: 'desc' },
      ]);

      // Check-ins: checkedInAt DESC, startAt DESC, id DESC
      const checkInFind = mockPrisma.appointment.findMany.mock
        .calls[1][0] as Prisma.AppointmentFindManyArgs;
      expect(checkInFind.orderBy).toEqual([
        { checkedInAt: 'desc' },
        { startAt: 'desc' },
        { id: 'desc' },
      ]);

      // Claims: createdAt DESC, id DESC
      const claimsFind = mockPrisma.checkinRewardClaim.findMany.mock
        .calls[0][0] as Prisma.CheckinRewardClaimFindManyArgs;
      expect(claimsFind.orderBy).toEqual([
        { createdAt: 'desc' },
        { id: 'desc' },
      ]);
    });

    it('7. should strictly scope reward claims to the requested customer', async () => {
      setupMocks();

      await service.getCustomerById(customerId);

      const claimsCountCall = mockPrisma.checkinRewardClaim.count.mock
        .calls[0][0] as Prisma.CheckinRewardClaimCountArgs;
      expect(claimsCountCall.where).toEqual({ customerId });

      const claimsFindCall = mockPrisma.checkinRewardClaim.findMany.mock
        .calls[0][0] as Prisma.CheckinRewardClaimFindManyArgs;
      expect(claimsFindCall.where).toEqual({ customerId });
    });
  });

  describe('updateCustomer', () => {
    it('should throw NotFoundException if customer to update does not exist', async () => {
      mockPrisma.customer.findUnique.mockResolvedValue(null);

      await expect(
        service.updateCustomer('cust-404', { name: 'New Name' }),
      ).rejects.toThrow(NotFoundException);
    });

    it('should throw BadRequestException if phone number has fewer than 10 digits', async () => {
      mockPrisma.customer.findUnique.mockResolvedValue({
        id: 'cust-1',
        normalizedPhone: '+15550100199',
      });

      await expect(
        service.updateCustomer('cust-1', { phone: '12345' }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should throw ConflictException if updated phone number belongs to another customer', async () => {
      mockPrisma.customer.findUnique
        .mockResolvedValueOnce({
          id: 'cust-1',
          normalizedPhone: '+15550100199',
        }) // initial check
        .mockResolvedValueOnce({
          id: 'cust-2',
          normalizedPhone: '+17049998888',
        }); // duplicate check

      await expect(
        service.updateCustomer('cust-1', { phone: '704-999-8888' }),
      ).rejects.toThrow(ConflictException);
    });

    it('should successfully update customer name and phone without duplicate collision', async () => {
      mockPrisma.customer.findUnique
        .mockResolvedValueOnce({
          id: 'cust-1',
          normalizedPhone: '+15550100199',
          firstName: 'Old',
          lastName: 'Name',
        })
        .mockResolvedValueOnce(null); // phone check: no collision

      mockPrisma.customer.update.mockResolvedValue({
        id: 'cust-1',
        firstName: 'Jane',
        lastName: 'Smith',
        normalizedPhone: '+17049998888',
        email: 'new@example.com',
        createdAt: new Date('2026-01-01T10:00:00Z'),
        updatedAt: new Date('2026-03-01T10:00:00Z'),
      });

      const updated = await service.updateCustomer('cust-1', {
        name: 'Jane Smith',
        phone: '704-999-8888',
        email: 'new@example.com',
      });

      expect(mockPrisma.customer.update).toHaveBeenCalledWith({
        where: { id: 'cust-1' },
        data: {
          firstName: 'Jane',
          lastName: 'Smith',
          normalizedPhone: '+17049998888',
          email: 'new@example.com',
        },
      });

      expect(updated.name).toBe('Jane Smith');
      expect(updated.phone).toBe('(704) 999-8888');
    });

    it('should catch Prisma unique constraint violation (P2002) and throw ConflictException', async () => {
      mockPrisma.customer.findUnique
        .mockResolvedValueOnce({
          id: 'cust-1',
          normalizedPhone: '+15550100199',
        })
        .mockResolvedValueOnce(null);

      const p2002Error = new Prisma.PrismaClientKnownRequestError(
        'Unique error',
        {
          code: 'P2002',
          clientVersion: '6.19.3',
        },
      );
      mockPrisma.customer.update.mockRejectedValue(p2002Error);

      await expect(
        service.updateCustomer('cust-1', { phone: '704-999-8888' }),
      ).rejects.toThrow(ConflictException);
    });
  });
});
