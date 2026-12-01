import { Test, TestingModule } from '@nestjs/testing';
import { EventsService } from './events.service';
import { PrismaService } from '../prisma/prisma.service';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import {
  GetClaimsQueryDto,
  ClaimStatusFilter,
} from './dto/get-claims-query.dto';
import { Prisma } from '@prisma/client';

describe('EventsService', () => {
  let service: EventsService;
  let prisma: {
    checkinEvent: {
      findFirst: jest.Mock;
      findMany: jest.Mock;
      findUnique: jest.Mock;
      create: jest.Mock;
      update: jest.Mock;
      updateMany: jest.Mock;
      delete: jest.Mock;
    };
    checkinRewardClaim: {
      findMany: jest.Mock<
        Promise<unknown>,
        [Prisma.CheckinRewardClaimFindManyArgs?]
      >;
      findUnique: jest.Mock;
      create: jest.Mock;
      update: jest.Mock;
      count: jest.Mock;
    };
    appointment: {
      count: jest.Mock;
    };
  };

  beforeEach(async () => {
    prisma = {
      checkinEvent: {
        findFirst: jest.fn(),
        findMany: jest.fn(),
        findUnique: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn(),
        delete: jest.fn(),
      },
      checkinRewardClaim: {
        findMany: jest.fn<
          Promise<unknown>,
          [Prisma.CheckinRewardClaimFindManyArgs?]
        >(),
        findUnique: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        count: jest.fn(),
      },
      appointment: {
        count: jest.fn(),
      },
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [EventsService, { provide: PrismaService, useValue: prisma }],
    }).compile();

    service = module.get<EventsService>(EventsService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('evaluateCustomerCheckin', () => {
    it('returns hasEvent=false if no active event is found', async () => {
      prisma.checkinEvent.findFirst.mockResolvedValue(null);

      const result = await service.evaluateCustomerCheckin(
        'c1',
        '5551234567',
        'Jessica Rabbit',
      );
      expect(result.hasEvent).toBe(false);
    });

    it('calculates progress for in-progress stamp card (visit 3 of 5)', async () => {
      prisma.checkinEvent.findFirst.mockResolvedValue({
        id: 'evt1',
        name: 'Spring Loyalty',
        triggerType: 'VISIT_COUNT',
        targetVisits: 5,
        rewardTitle: '$10 OFF',
        customMessage: null,
      });

      prisma.appointment.count.mockResolvedValue(3);
      prisma.checkinRewardClaim.count.mockResolvedValue(0);

      const result = await service.evaluateCustomerCheckin(
        'c1',
        '5551234567',
        'Jessica Rabbit',
      );

      expect(result.hasEvent).toBe(true);
      expect(result.isUnlocked).toBe(false);
      expect(result.currentVisits).toBe(3);
      expect(result.remainingVisits).toBe(2);
      expect(result.message).toContain('3/5 visits');
      expect(result.message).toContain('2 more');
    });

    it('unlocks reward and creates claim when customer hits target milestone (visit 5 of 5)', async () => {
      prisma.checkinEvent.findFirst.mockResolvedValue({
        id: 'evt1',
        name: 'Spring Loyalty',
        triggerType: 'VISIT_COUNT',
        targetVisits: 5,
        rewardTitle: '$10 OFF',
        customMessage: null,
      });

      prisma.appointment.count.mockResolvedValue(5);
      prisma.checkinRewardClaim.count.mockResolvedValue(0);
      prisma.checkinRewardClaim.create.mockResolvedValue({ id: 'claim1' });

      const result = await service.evaluateCustomerCheckin(
        'c1',
        '5551234567',
        'Jessica Rabbit',
      );

      expect(result.hasEvent).toBe(true);
      expect(result.isUnlocked).toBe(true);
      expect(result.claimCode).toMatch(/^VIP-\d{4}$/);
      expect(result.message).toContain('Congratulations');
      expect(prisma.checkinRewardClaim.create).toHaveBeenCalled();
    });
  });

  describe('getClaims - Server-side Pagination, Filters & Summary', () => {
    const mockClaimRecord = {
      id: 'c1111111-1111-4111-a111-111111111111',
      eventId: 'e1111111-1111-4111-a111-111111111111',
      customerId: 'u1111111-1111-4111-a111-111111111111',
      customerPhone: '5551234567',
      customerName: 'Alice Smith',
      claimCode: 'VIP-1234',
      rewardSummary: '$10 OFF Next Service',
      visitsCompleted: 5,
      isRedeemed: false,
      redeemedAt: null,
      redeemedByAdminId: null,
      appointmentId: null,
      createdAt: new Date('2026-10-14T12:00:00Z'),
      updatedAt: new Date('2026-10-14T12:00:00Z'),
      event: {
        name: 'Loyalty Stamp Card',
        rewardType: 'FIXED_AMOUNT',
        rewardTitle: '$10 OFF',
      },
    };

    beforeEach(() => {
      prisma.checkinRewardClaim.count.mockResolvedValue(0);
      prisma.checkinRewardClaim.findMany.mockResolvedValue([]);
    });

    it('1. Default pagination: page=1, limit=10 (skip=0, take=10)', async () => {
      prisma.checkinRewardClaim.count.mockResolvedValue(25);
      prisma.checkinRewardClaim.findMany.mockResolvedValue([mockClaimRecord]);

      const result = await service.getClaims({});

      expect(prisma.checkinRewardClaim.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          skip: 0,
          take: 10,
        }),
      );
      expect(result.meta).toEqual({
        total: 25,
        page: 1,
        limit: 10,
        totalPages: 3,
      });
      expect(result.data).toHaveLength(1);
    });

    it('2. Custom page & limit: page=2, limit=20 (skip=20, take=20)', async () => {
      prisma.checkinRewardClaim.count.mockResolvedValue(45);
      prisma.checkinRewardClaim.findMany.mockResolvedValue([mockClaimRecord]);

      const result = await service.getClaims({ page: 2, limit: 20 });

      expect(prisma.checkinRewardClaim.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          skip: 20,
          take: 20,
        }),
      );
      expect(result.meta).toEqual({
        total: 45,
        page: 2,
        limit: 20,
        totalPages: 3,
      });
    });

    it('3. Limit capped at 50; DTO rejects limit > 50 or limit < 1', async () => {
      prisma.checkinRewardClaim.count.mockResolvedValue(100);
      prisma.checkinRewardClaim.findMany.mockResolvedValue([]);

      // Service runtime clamp
      await service.getClaims({ page: 1, limit: 999 });
      expect(prisma.checkinRewardClaim.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          take: 50,
        }),
      );

      // DTO validation rejects limit > 50
      const dtoOver = plainToInstance(GetClaimsQueryDto, { limit: 51 });
      const errorsOver = await validate(dtoOver);
      expect(errorsOver.some((e) => e.property === 'limit')).toBe(true);

      // DTO validation rejects limit < 1
      const dtoUnder = plainToInstance(GetClaimsQueryDto, { limit: 0 });
      const errorsUnder = await validate(dtoUnder);
      expect(errorsUnder.some((e) => e.property === 'limit')).toBe(true);
    });

    it('4. Filters by Status: ALL, PENDING (isRedeemed: false), and REDEEMED (isRedeemed: true)', async () => {
      // 4a. ALL: table query does not filter isRedeemed
      await service.getClaims({ status: ClaimStatusFilter.ALL });
      const callAll = prisma.checkinRewardClaim.findMany.mock
        .calls[0][0] as Prisma.CheckinRewardClaimFindManyArgs;
      expect(callAll.where?.AND).toBeUndefined();

      // 4b. PENDING: table query filters isRedeemed: false
      prisma.checkinRewardClaim.findMany.mockClear();
      await service.getClaims({ status: ClaimStatusFilter.PENDING });
      const callPending = prisma.checkinRewardClaim.findMany.mock
        .calls[0][0] as Prisma.CheckinRewardClaimFindManyArgs;
      const andPending = callPending.where
        ?.AND as Prisma.CheckinRewardClaimWhereInput[];
      expect(andPending).toContainEqual({ isRedeemed: false });

      // 4c. REDEEMED: table query filters isRedeemed: true
      prisma.checkinRewardClaim.findMany.mockClear();
      await service.getClaims({ status: ClaimStatusFilter.REDEEMED });
      const callRedeemed = prisma.checkinRewardClaim.findMany.mock
        .calls[0][0] as Prisma.CheckinRewardClaimFindManyArgs;
      const andRedeemed = callRedeemed.where
        ?.AND as Prisma.CheckinRewardClaimWhereInput[];
      expect(andRedeemed).toContainEqual({ isRedeemed: true });
    });

    it('5. Filters by eventId', async () => {
      const targetEventId = 'e1111111-1111-4111-a111-111111111111';
      await service.getClaims({ eventId: targetEventId });

      const lastCall = prisma.checkinRewardClaim.findMany.mock
        .calls[0][0] as Prisma.CheckinRewardClaimFindManyArgs;
      const andArr = lastCall.where
        ?.AND as Prisma.CheckinRewardClaimWhereInput[];
      expect(andArr).toContainEqual({ eventId: targetEventId });
    });

    it('6. Searches across customerName, customerPhone, claimCode, rewardSummary, event.name and customer.normalizedPhone', async () => {
      await service.getClaims({ search: '5551234567' });

      const lastCall = prisma.checkinRewardClaim.findMany.mock
        .calls[0][0] as Prisma.CheckinRewardClaimFindManyArgs;
      const andArr = lastCall.where
        ?.AND as Prisma.CheckinRewardClaimWhereInput[];
      const searchObj = andArr.find((c) => Array.isArray(c.OR)) as {
        OR: Prisma.CheckinRewardClaimWhereInput[];
      };
      expect(searchObj).toBeDefined();

      // Literal / unformatted
      expect(searchObj.OR).toContainEqual({
        customerPhone: { contains: '5551234567', mode: 'insensitive' },
      });
      // US formatted variant
      expect(searchObj.OR).toContainEqual({
        customerPhone: { contains: '(555) 123-4567' },
      });
      // Customer normalized phone
      expect(searchObj.OR).toContainEqual({
        customer: { normalizedPhone: { contains: '5551234567' } },
      });
      // Client name, code, reward
      expect(searchObj.OR).toContainEqual({
        customerName: { contains: '5551234567', mode: 'insensitive' },
      });
      expect(searchObj.OR).toContainEqual({
        claimCode: { contains: '5551234567', mode: 'insensitive' },
      });
    });

    it('7. Stable ordering with tie-breaker id ([createdAt desc, id desc])', async () => {
      await service.getClaims({});

      expect(prisma.checkinRewardClaim.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        }),
      );
    });

    it('8. Handles empty dataset gracefully (total: 0, totalPages: 1, data: [])', async () => {
      prisma.checkinRewardClaim.count.mockResolvedValue(0);
      prisma.checkinRewardClaim.findMany.mockResolvedValue([]);

      const result = await service.getClaims({ page: 1, limit: 10 });

      expect(result.data).toEqual([]);
      expect(result.meta).toEqual({
        total: 0,
        page: 1,
        limit: 10,
        totalPages: 1,
      });
      expect(result.summary).toEqual({
        totalClaims: 0,
        pendingCount: 0,
        redeemedCount: 0,
      });
    });

    it('9. Summary metrics are independent of pagination limit/skip', async () => {
      // Setup total 100 in DB
      prisma.checkinRewardClaim.count
        .mockResolvedValueOnce(100) // totalClaims
        .mockResolvedValueOnce(40) // pendingCount
        .mockResolvedValueOnce(60); // redeemedCount

      const result = await service.getClaims({ page: 3, limit: 10 });

      // Even on page 3 with limit 10, summary reflects full scope
      expect(result.summary).toEqual({
        totalClaims: 100,
        pendingCount: 40,
        redeemedCount: 60,
      });
    });

    it('10. Summary metrics are unaffected by status filter (reflect full event/search scope)', async () => {
      // Convention: When status=PENDING, summary still reports total 50, pending 20, redeemed 30
      prisma.checkinRewardClaim.count
        .mockResolvedValueOnce(50) // totalClaims
        .mockResolvedValueOnce(20) // pendingCount
        .mockResolvedValueOnce(30); // redeemedCount

      const result = await service.getClaims({
        status: ClaimStatusFilter.PENDING,
      });

      expect(result.summary).toEqual({
        totalClaims: 50,
        pendingCount: 20,
        redeemedCount: 30,
      });
      // Meta total tracks active table filter (pending = 20)
      expect(result.meta.total).toBe(20);
    });

    it('11. Backward compatibility: supports legacy isRedeemed parameter (true, false, all)', async () => {
      // isRedeemed: 'true' -> REDEEMED
      await service.getClaims({ isRedeemed: 'true' });
      const callTrue = prisma.checkinRewardClaim.findMany.mock
        .calls[0][0] as Prisma.CheckinRewardClaimFindManyArgs;
      const andTrue = callTrue.where
        ?.AND as Prisma.CheckinRewardClaimWhereInput[];
      expect(andTrue).toContainEqual({ isRedeemed: true });

      // isRedeemed: 'false' -> PENDING
      prisma.checkinRewardClaim.findMany.mockClear();
      await service.getClaims({ isRedeemed: 'false' });
      const callFalse = prisma.checkinRewardClaim.findMany.mock
        .calls[0][0] as Prisma.CheckinRewardClaimFindManyArgs;
      const andFalse = callFalse.where
        ?.AND as Prisma.CheckinRewardClaimWhereInput[];
      expect(andFalse).toContainEqual({ isRedeemed: false });

      // isRedeemed: 'all' -> ALL
      prisma.checkinRewardClaim.findMany.mockClear();
      await service.getClaims({ isRedeemed: 'all' });
      const callAll = prisma.checkinRewardClaim.findMany.mock
        .calls[0][0] as Prisma.CheckinRewardClaimFindManyArgs;
      expect(callAll.where?.AND).toBeUndefined();
    });

    it('12. Existing redeemClaim functionality is preserved', async () => {
      prisma.checkinRewardClaim.findUnique.mockResolvedValue({
        id: 'claim1',
        isRedeemed: false,
      });
      prisma.checkinRewardClaim.update.mockResolvedValue({
        id: 'claim1',
        isRedeemed: true,
      });

      const updated = (await service.redeemClaim('claim1', 'admin-123')) as {
        isRedeemed: boolean;
      };

      expect(prisma.checkinRewardClaim.findUnique).toHaveBeenCalledWith({
        where: { id: 'claim1' },
      });
      const updateMock = prisma.checkinRewardClaim.update as jest.Mock<
        Promise<unknown>,
        [Prisma.CheckinRewardClaimUpdateArgs]
      >;
      expect(updateMock).toHaveBeenCalled();
      const updateCall = updateMock.mock.calls[0][0];
      expect(updateCall.where).toEqual({ id: 'claim1' });
      expect(updateCall.data.isRedeemed).toBe(true);
      expect(updateCall.data.redeemedByAdminId).toBe('admin-123');
      expect(updated.isRedeemed).toBe(true);
    });
  });
});
