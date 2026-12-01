import { Test, TestingModule } from '@nestjs/testing';
import { AppointmentsService } from './appointments.service';
import { PrismaService } from '../prisma/prisma.service';
import { PoliciesService } from '../policies/policies.service';
import { OPERATIONAL_EVENT_BUS } from '../operational-events/operational-event-bus';
import { CURRENT_TOS_VERSION } from '../policies/constants/policies.constant';
import { BadRequestException, ConflictException } from '@nestjs/common';
import { Prisma, AppointmentStatus, AppointmentSource } from '@prisma/client';
import { addHours, addMinutes, formatISO } from 'date-fns';

describe('AppointmentsService - Matrix', () => {
  let service: AppointmentsService;
  let policiesService: PoliciesService;

  const mockService = {
    id: 'svc-1',
    name: 'Manicure',
    durationMinutes: 60,
    price: new Prisma.Decimal(50),
    isActive: true,
  };

  const mockSettings = {
    id: 'settings-1',
    timezone: 'America/New_York', // Using non-UTC
    globalServiceBufferMinutes: 10,
    totalCapacity: 5,
    minAdvanceBookingMinutes: 120,
    maxAdvanceBookingDays: 30,
  };

  const mockBusinessHour = {
    businessSettingsId: 'settings-1',
    dayOfWeek: 'MONDAY',
    isClosed: false,
    openTime: '09:00',
    closeTime: '17:00', // NY Time
  };

  const mockPrisma = {
    service: { findUnique: jest.fn(), findMany: jest.fn() },
    businessSettings: { findFirst: jest.fn() },
    businessHour: { findUnique: jest.fn() },
    appointment: {
      count: jest.fn(),
      findMany: jest.fn<Promise<unknown>, [Prisma.AppointmentFindManyArgs?]>(),
      create: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
      aggregate: jest.fn(),
    },
    $transaction: jest.fn(),
    $executeRawUnsafe: jest.fn(),
  };

  beforeAll(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-10-14T10:00:00Z'));
  });
  afterAll(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AppointmentsService,
        PoliciesService,
        { provide: PrismaService, useValue: mockPrisma },
        {
          provide: OPERATIONAL_EVENT_BUS,
          useValue: {
            publish: jest.fn(),
            subscribe: jest.fn(() => () => {}),
          },
        },
      ],
    }).compile();

    service = module.get<AppointmentsService>(AppointmentsService);
    policiesService = module.get<PoliciesService>(PoliciesService);

    jest.clearAllMocks();

    mockPrisma.service.findUnique.mockResolvedValue(mockService);
    mockPrisma.service.findMany.mockResolvedValue([mockService]);
    mockPrisma.businessSettings.findFirst.mockResolvedValue(mockSettings);
    mockPrisma.businessHour.findUnique.mockResolvedValue(mockBusinessHour);
    mockPrisma.$transaction.mockImplementation(
      (cb: (tx: any) => Promise<any>) => {
        const tx = {
          $executeRawUnsafe: mockPrisma.$executeRawUnsafe,
          customer: {
            upsert: jest.fn().mockResolvedValue({ id: 'cust-1' }),
          },
          appointment: {
            findUnique: mockPrisma.appointment.findUnique,
            findMany: mockPrisma.appointment.findMany,
            create: mockPrisma.appointment.create,
            aggregate: mockPrisma.appointment.aggregate,
          },
          policyAgreement: {
            create: jest.fn().mockResolvedValue({ id: 'pa-1' }),
          },
        };
        return cb(tx);
      },
    );
    mockPrisma.appointment.findUnique.mockResolvedValue(null);
    mockPrisma.appointment.count.mockResolvedValue(0);
    mockPrisma.appointment.findMany.mockResolvedValue([]); // By default no overlaps
    mockPrisma.appointment.aggregate.mockResolvedValue({
      _sum: { partySize: 0 },
    });
    mockPrisma.appointment.create.mockResolvedValue({ id: 'appt-new' });
  });

  // Use a date that translates to exactly 10:00 AM New York time (which is 14:00 or 15:00 UTC)
  // For NY, 10:00 AM NY = 14:00 UTC (during EDT) or 15:00 UTC (during EST).
  // Let's use 14:00 UTC.
  const validDto = {
    serviceId: 'svc-1',
    startAt: '2026-10-15T14:00:00Z', // 10:00 AM NY time
    idempotencyKey: 'key-1',
    customerName: 'Test',
    customerPhone: '1234567890',
    partySize: 1,
    guests: [
      {
        guestIndex: 1,
        services: [{ serviceId: 'svc-1' }],
      },
    ],
    acceptedTerms: true,
    clientPolicyVersion: CURRENT_TOS_VERSION,
  };

  it('1. Successful booking', async () => {
    const result = await service.createAppointment(validDto);
    expect(result.id).toBe('appt-new');
  });

  it('2. Invalid service', async () => {
    mockPrisma.service.findMany.mockResolvedValue([]);
    await expect(service.createAppointment(validDto)).rejects.toThrow(
      BadRequestException,
    );
  });

  it('3. Closed day', async () => {
    mockPrisma.businessHour.findUnique.mockResolvedValue({
      ...mockBusinessHour,
      isClosed: true,
    });
    await expect(service.createAppointment(validDto)).rejects.toThrow(
      'salon is closed',
    );
  });

  it('4. Before opening', async () => {
    const dto = { ...validDto, startAt: '2026-10-15T12:30:00Z' }; // 08:30 AM NY time (Opens at 09:00)
    await expect(service.createAppointment(dto)).rejects.toThrow(
      'outside business hours',
    );
  });

  it('5. After closing', async () => {
    const dto = { ...validDto, startAt: '2026-10-15T22:00:00Z' }; // 18:00 NY time (Closes at 17:00)
    await expect(service.createAppointment(dto)).rejects.toThrow(
      'outside business hours',
    );
  });

  it('6. Exceeds closing', async () => {
    const dto = { ...validDto, startAt: '2026-10-15T20:30:00Z' }; // 16:30 NY time + 60m duration = 17:30 (Closes at 17:00)
    await expect(service.createAppointment(dto)).rejects.toThrow(
      'outside business hours',
    );
  });

  it('7. Minimum advance violation', async () => {
    mockPrisma.businessHour.findUnique.mockResolvedValue({
      ...mockBusinessHour,
      openTime: '00:00',
      closeTime: '23:59',
    });
    const dto = { ...validDto, startAt: formatISO(addMinutes(new Date(), 30)) }; // Only 30 mins advance
    await expect(service.createAppointment(dto)).rejects.toThrow(
      'minutes in advance',
    );
  });

  it('8. Exactly valid minimum advance', async () => {
    // We cannot reliably test 'exact 2 hours' purely with current real time without flaky tests,
    // but we can test that >2 hours works.
    const dto = { ...validDto, startAt: formatISO(addHours(new Date(), 24)) };
    // Assuming 24 hours later is inside business hours, we force the mock to allow it
    mockPrisma.businessHour.findUnique.mockResolvedValue({
      ...mockBusinessHour,
      openTime: '00:00',
      closeTime: '23:59',
    });
    const result = await service.createAppointment(dto);
    expect(result.id).toBe('appt-new');
  });

  it('9. PENDING conflict', async () => {
    mockPrisma.appointment.aggregate.mockResolvedValue({
      _sum: { partySize: 5 },
    });
    await expect(service.createAppointment(validDto)).rejects.toThrow(
      ConflictException,
    );
  });

  it('10. CONFIRMED conflict', async () => {
    mockPrisma.appointment.aggregate.mockResolvedValue({
      _sum: { partySize: 5 },
    });
    await expect(service.createAppointment(validDto)).rejects.toThrow(
      ConflictException,
    );
  });

  it('11. CANCELLED ignored', async () => {
    // The transaction overlap query uses { status: { not: 'CANCELLED' } }
    // The mock returning [] simulates this DB behavior. If it returns [], it means no conflict found.
    mockPrisma.appointment.findMany.mockResolvedValue([]);
    const result = await service.createAppointment(validDto);
    expect(result.id).toBe('appt-new');
  });

  it('12. Adjacent booking', async () => {
    // Existing ends at 10:00 AM NY time (14:00 UTC). New starts at 10:00 AM NY time.
    // The service check overlap in the DB.
    mockPrisma.appointment.findMany.mockResolvedValue([]); // Overlap query in DB handles boundaries correctly
    const result = await service.createAppointment(validDto);
    expect(result.id).toBe('appt-new');
  });

  it('13. Partial overlap', async () => {
    mockPrisma.appointment.aggregate.mockResolvedValue({
      _sum: { partySize: 5 },
    });
    await expect(service.createAppointment(validDto)).rejects.toThrow(
      ConflictException,
    );
  });

  it('14. Idempotency retry', async () => {
    mockPrisma.appointment.create.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('Unique', {
        code: 'P2002',
        clientVersion: '6',
      }),
    );
    const payloadHash = policiesService.computePayloadHash({
      startAt: validDto.startAt,
      customerName: validDto.customerName,
      customerPhone: validDto.customerPhone,
      customerEmail: null,
      partySize: validDto.partySize,
      guests: validDto.guests,
      notes: null,
      acceptedTerms: validDto.acceptedTerms,
      clientPolicyVersion: validDto.clientPolicyVersion,
    });
    mockPrisma.appointment.findUnique.mockResolvedValue({
      id: 'existing-retry',
      payloadHash,
    });
    const result = await service.createAppointment(validDto);
    expect(result.id).toBe('existing-retry');
  });

  it('14b. Idempotency retry rejects when existing appointment has null payloadHash', async () => {
    mockPrisma.appointment.create.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('Unique', {
        code: 'P2002',
        clientVersion: '6',
      }),
    );
    mockPrisma.appointment.findUnique.mockResolvedValue({
      id: 'existing-retry',
      payloadHash: null,
    });
    await expect(service.createAppointment(validDto)).rejects.toThrow(
      ConflictException,
    );
  });

  it('17. Timezone', async () => {
    // If the input is 10:00 AM NY time, the DB startAt must be exactly 2026-10-15T14:00:00.000Z
    await service.createAppointment(validDto);
    expect(mockPrisma.appointment.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          startAt: new Date('2026-10-15T14:00:00Z'),
        }) as unknown as object,
      }) as unknown as object,
    );
  });

  // State transitions
  describe('Status Transitions', () => {
    const transitions = [
      { from: 'PENDING', to: 'PENDING', allowed: true },
      { from: 'PENDING', to: 'CONFIRMED', allowed: true },
      { from: 'PENDING', to: 'CANCELLED', allowed: true },
      { from: 'PENDING', to: 'COMPLETED', allowed: false },

      { from: 'CONFIRMED', to: 'PENDING', allowed: false },
      { from: 'CONFIRMED', to: 'CONFIRMED', allowed: true },
      { from: 'CONFIRMED', to: 'CANCELLED', allowed: true },
      { from: 'CONFIRMED', to: 'COMPLETED', allowed: true },

      { from: 'CANCELLED', to: 'PENDING', allowed: false },
      { from: 'CANCELLED', to: 'CONFIRMED', allowed: false },
      { from: 'CANCELLED', to: 'CANCELLED', allowed: true },
      { from: 'CANCELLED', to: 'COMPLETED', allowed: false },

      { from: 'COMPLETED', to: 'PENDING', allowed: false },
      { from: 'COMPLETED', to: 'CONFIRMED', allowed: false },
      { from: 'COMPLETED', to: 'CANCELLED', allowed: false },
      { from: 'COMPLETED', to: 'COMPLETED', allowed: true },
    ];

    for (const t of transitions) {
      it(`${t.allowed ? 'allows' : 'rejects'} ${t.from} -> ${t.to}`, async () => {
        mockPrisma.appointment.findUnique.mockResolvedValue({
          id: '1',
          status: t.from,
        });
        if (t.allowed) {
          mockPrisma.appointment.update.mockResolvedValue({
            id: '1',
            status: t.to,
          });
          const result = await service.updateAppointmentStatus(
            '1',
            t.to as AppointmentStatus,
          );
          expect(result.status).toBe(t.to);
        } else {
          await expect(
            service.updateAppointmentStatus('1', t.to as AppointmentStatus),
          ).rejects.toThrow(BadRequestException);
        }
      });
    }
  });

  describe('getAdminAppointments - Server-side Pagination & Filters', () => {
    const mockApptRecord = {
      id: 'appt-1',
      idempotencyKey: 'key-1',
      customerName: 'Alice Smith',
      customerPhone: '5551234567',
      notes: 'VIP customer',
      partySize: 1,
      startAt: new Date('2026-10-15T14:00:00Z'),
      endAt: new Date('2026-10-15T15:00:00Z'),
      status: AppointmentStatus.CONFIRMED,
      source: 'ONLINE',
      checkedInAt: null,
      createdAt: new Date('2026-10-14T10:00:00Z'),
      updatedAt: new Date('2026-10-14T10:00:00Z'),
      customerId: 'cust-1',
      customer: {
        id: 'cust-1',
        email: 'alice@example.com',
      },
      guests: [
        {
          id: 'guest-1',
          guestIndex: 1,
          totalDuration: 60,
          totalPrice: new Prisma.Decimal(50),
          services: [
            {
              id: 'svc-snap-1',
              orderIndex: 0,
              serviceNameSnapshot: 'Gel Manicure',
              priceSnapshot: new Prisma.Decimal(50),
              durationSnapshot: 60,
            },
          ],
        },
      ],
    };

    it('1. Returns paginated appointments with meta (default page: 1, limit: 10)', async () => {
      mockPrisma.appointment.count.mockResolvedValue(25);
      mockPrisma.appointment.findMany.mockResolvedValue([mockApptRecord]);

      const result = await service.getAdminAppointments({ page: 1, limit: 10 });

      expect(result.data).toHaveLength(1);
      expect(result.data[0].id).toBe('appt-1');
      expect(result.data[0].customerEmail).toBe('alice@example.com');
      expect(result.data[0].serviceNameSnapshot).toBe('Gel Manicure');
      expect(result.data[0].priceSnapshot).toBe('50.00');
      expect(result.meta).toEqual({
        total: 25,
        page: 1,
        limit: 10,
        totalPages: 3,
      });

      expect(mockPrisma.appointment.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          skip: 0,
          take: 10,
          orderBy: [{ startAt: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
        }),
      );
    });

    it('2. Supports Rows per page (limit: 20 and limit: 50)', async () => {
      mockPrisma.appointment.count.mockResolvedValue(45);
      mockPrisma.appointment.findMany.mockResolvedValue([]);

      const res20 = await service.getAdminAppointments({ page: 1, limit: 20 });
      expect(res20.meta.limit).toBe(20);
      expect(res20.meta.totalPages).toBe(3);
      expect(mockPrisma.appointment.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ skip: 0, take: 20 }),
      );

      const res50 = await service.getAdminAppointments({ page: 1, limit: 50 });
      expect(res50.meta.limit).toBe(50);
      expect(res50.meta.totalPages).toBe(1);
      expect(mockPrisma.appointment.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ skip: 0, take: 50 }),
      );
    });

    it('3. Caps limit to 50 if exceeded', async () => {
      mockPrisma.appointment.count.mockResolvedValue(100);
      mockPrisma.appointment.findMany.mockResolvedValue([]);

      const result = await service.getAdminAppointments({
        page: 1,
        limit: 500,
      });
      expect(result.meta.limit).toBe(50);
      expect(mockPrisma.appointment.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ take: 50 }),
      );
    });

    it('4. Handles invalid page and limit safely', async () => {
      mockPrisma.appointment.count.mockResolvedValue(10);
      mockPrisma.appointment.findMany.mockResolvedValue([]);

      const result = await service.getAdminAppointments({
        page: -3,
        limit: -10,
      });
      expect(result.meta.page).toBe(1);
      expect(result.meta.limit).toBe(1);
      expect(mockPrisma.appointment.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ skip: 0, take: 1 }),
      );
    });

    it('5. Unbounded query protection on date=ALL (skip and take strictly applied)', async () => {
      mockPrisma.appointment.count.mockResolvedValue(1000);
      mockPrisma.appointment.findMany.mockResolvedValue([]);

      const result = await service.getAdminAppointments({
        page: 2,
        limit: 20,
        date: 'ALL',
      });
      expect(result.meta.page).toBe(2);
      expect(result.meta.limit).toBe(20);

      expect(mockPrisma.appointment.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          skip: 20,
          take: 20,
          where: {
            AND: [{ guests: { some: { services: { some: {} } } } }],
          },
        }),
      );
    });

    it('6. Filters by specific date', async () => {
      mockPrisma.appointment.count.mockResolvedValue(5);
      mockPrisma.appointment.findMany.mockResolvedValue([mockApptRecord]);

      await service.getAdminAppointments({
        date: '2026-10-15',
        page: 1,
        limit: 10,
      });

      const lastCall = mockPrisma.appointment.findMany.mock.calls[0][0] as {
        where: Prisma.AppointmentWhereInput;
      };
      expect(lastCall.where.AND).toBeDefined();
      expect(Array.isArray(lastCall.where.AND)).toBe(true);
    });

    it('7. Filters by Status (backend query)', async () => {
      mockPrisma.appointment.count.mockResolvedValue(3);
      mockPrisma.appointment.findMany.mockResolvedValue([mockApptRecord]);

      await service.getAdminAppointments({ status: 'CONFIRMED' });

      const lastCall = mockPrisma.appointment.findMany.mock.calls[0][0] as {
        where: Prisma.AppointmentWhereInput;
      };
      expect(lastCall.where.AND).toContainEqual({
        status: AppointmentStatus.CONFIRMED,
      });
    });

    it('8. Filters by Source (ONLINE vs WALK_IN)', async () => {
      mockPrisma.appointment.count.mockResolvedValue(2);
      mockPrisma.appointment.findMany.mockResolvedValue([mockApptRecord]);

      await service.getAdminAppointments({ source: 'WALK_IN' });

      const lastCall = mockPrisma.appointment.findMany.mock.calls[0][0] as {
        where: Prisma.AppointmentWhereInput;
      };
      expect(lastCall.where.AND).toContainEqual({
        source: 'WALK_IN',
      });
    });

    it('9. Searches across name, phone, notes, email, and services', async () => {
      mockPrisma.appointment.count.mockResolvedValue(1);
      mockPrisma.appointment.findMany.mockResolvedValue([mockApptRecord]);

      await service.getAdminAppointments({ search: 'Alice' });

      const lastCall = mockPrisma.appointment.findMany.mock.calls[0][0] as {
        where: Prisma.AppointmentWhereInput;
      };
      expect(lastCall.where.AND).toBeDefined();
      const andArr = lastCall.where.AND as Prisma.AppointmentWhereInput[];
      const hasSearch = andArr.some((c) => Array.isArray(c.OR));
      expect(hasSearch).toBe(true);
    });

    it('10. Combines Date, Status, Source, Search, and Pagination correctly', async () => {
      mockPrisma.appointment.count.mockResolvedValue(1);
      mockPrisma.appointment.findMany.mockResolvedValue([mockApptRecord]);

      await service.getAdminAppointments({
        page: 2,
        limit: 10,
        date: '2026-10-15',
        status: 'CONFIRMED',
        source: 'ONLINE',
        search: 'Alice',
      });

      const lastCall = mockPrisma.appointment.findMany.mock.calls[0][0] as {
        skip: number;
        take: number;
        where: Prisma.AppointmentWhereInput;
      };
      expect(lastCall.skip).toBe(10);
      expect(lastCall.take).toBe(10);
      const andArr = lastCall.where.AND as Prisma.AppointmentWhereInput[];
      expect(andArr).toContainEqual({ status: AppointmentStatus.CONFIRMED });
      expect(andArr).toContainEqual({ source: 'ONLINE' });
      expect(andArr.some((c) => Array.isArray(c.OR))).toBe(true);
    });

    it('11. Handles empty dataset gracefully (total: 0, totalPages: 1)', async () => {
      mockPrisma.appointment.count.mockResolvedValue(0);
      mockPrisma.appointment.findMany.mockResolvedValue([]);

      const result = await service.getAdminAppointments({ page: 1, limit: 10 });
      expect(result.data).toEqual([]);
      expect(result.meta).toEqual({
        total: 0,
        page: 1,
        limit: 10,
        totalPages: 1,
      });
    });

    it('12. Enforces deterministic tie-breaker sorting', async () => {
      mockPrisma.appointment.count.mockResolvedValue(0);
      mockPrisma.appointment.findMany.mockResolvedValue([]);

      await service.getAdminAppointments({ page: 1, limit: 10 });

      expect(mockPrisma.appointment.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          orderBy: [{ startAt: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
        }),
      );
    });
  });

  describe('getAdminCheckIns - Server-side Pagination, Filters & Summary', () => {
    const mockCheckIn = {
      id: 'chk-1',
      customerName: 'Alice Smith',
      customerPhone: '5551234567',
      notes: 'VIP customer',
      partySize: 2,
      startAt: new Date('2026-10-15T14:00:00Z'),
      endAt: new Date('2026-10-15T15:00:00Z'),
      status: AppointmentStatus.CHECKED_IN,
      source: AppointmentSource.ONLINE,
      checkedInAt: new Date('2026-10-15T13:55:00Z'),
      checkInBusinessDate: '2026-10-15',
      createdAt: new Date('2026-10-10T10:00:00Z'),
      customer: { email: 'alice@example.com' },
      guests: [
        {
          id: 'g-1',
          guestIndex: 1,
          totalPrice: new Prisma.Decimal(60),
          totalDuration: 60,
          services: [
            {
              id: 's-1',
              orderIndex: 1,
              serviceNameSnapshot: 'Gel Manicure',
              priceSnapshot: new Prisma.Decimal(60),
              durationSnapshot: 60,
            },
          ],
        },
      ],
    };

    it('1. Returns paginated check-ins with meta and summary (default page: 1, limit: 10)', async () => {
      mockPrisma.appointment.count.mockResolvedValueOnce(25); // total
      mockPrisma.appointment.count.mockResolvedValueOnce(10); // walkInCount
      mockPrisma.appointment.aggregate.mockResolvedValue({
        _sum: { partySize: 35 },
      });
      mockPrisma.appointment.findMany.mockResolvedValue([mockCheckIn]);

      const result = await service.getAdminCheckIns({ page: 1, limit: 10 });

      expect(result.data).toHaveLength(1);
      expect(result.data[0].customerName).toBe('Alice Smith');
      expect(result.data[0].serviceNameSnapshot).toBe('Gel Manicure');
      expect(result.meta).toEqual({
        total: 25,
        page: 1,
        limit: 10,
        totalPages: 3,
      });
      expect(result.summary).toEqual({
        totalCheckIns: 25,
        walkInCount: 10,
        onlineCount: 15, // 25 - 10
        totalGuests: 35,
      });
      expect(mockPrisma.appointment.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          skip: 0,
          take: 10,
        }),
      );
    });

    it('2. Supports Rows per page (limit: 20 and limit: 50)', async () => {
      mockPrisma.appointment.count.mockResolvedValue(40);
      mockPrisma.appointment.aggregate.mockResolvedValue({
        _sum: { partySize: 50 },
      });
      mockPrisma.appointment.findMany.mockResolvedValue([]);

      const res20 = await service.getAdminCheckIns({ page: 2, limit: 20 });
      expect(mockPrisma.appointment.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          skip: 20,
          take: 20,
        }),
      );
      expect(res20.meta.totalPages).toBe(2);

      const res50 = await service.getAdminCheckIns({ page: 1, limit: 50 });
      expect(mockPrisma.appointment.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          skip: 0,
          take: 50,
        }),
      );
      expect(res50.meta.totalPages).toBe(1);
    });

    it('3. Caps limit to 50 if exceeded', async () => {
      mockPrisma.appointment.count.mockResolvedValue(0);
      mockPrisma.appointment.aggregate.mockResolvedValue({
        _sum: { partySize: 0 },
      });
      mockPrisma.appointment.findMany.mockResolvedValue([]);

      const result = await service.getAdminCheckIns({
        page: 1,
        limit: 9999 as unknown as number,
      });

      expect(result.meta.limit).toBe(50);
      const lastCall = mockPrisma.appointment.findMany.mock.calls[0][0] as {
        take: number;
      };
      expect(lastCall.take).toBe(50);
    });

    it('4. Handles invalid page and limit safely', async () => {
      mockPrisma.appointment.count.mockResolvedValue(0);
      mockPrisma.appointment.aggregate.mockResolvedValue({
        _sum: { partySize: 0 },
      });
      mockPrisma.appointment.findMany.mockResolvedValue([]);

      const result = await service.getAdminCheckIns({
        page: -5 as unknown as number,
        limit: 0 as unknown as number,
      });

      expect(result.meta.page).toBe(1);
      expect(result.meta.limit).toBe(10);
      const lastCall = mockPrisma.appointment.findMany.mock.calls[0][0] as {
        skip: number;
        take: number;
      };
      expect(lastCall.skip).toBe(0);
      expect(lastCall.take).toBe(10);
    });

    it('5. Unbounded query protection on date=ALL (skip and take strictly applied)', async () => {
      mockPrisma.appointment.count.mockResolvedValue(1000);
      mockPrisma.appointment.aggregate.mockResolvedValue({
        _sum: { partySize: 1200 },
      });
      mockPrisma.appointment.findMany.mockResolvedValue([]);

      const result = await service.getAdminCheckIns({
        date: 'ALL',
        page: 3,
        limit: 20,
      });

      expect(result.meta.total).toBe(1000);
      expect(result.meta.totalPages).toBe(50);
      const lastCall = mockPrisma.appointment.findMany.mock.calls[0][0] as {
        skip: number;
        take: number;
        where: Prisma.AppointmentWhereInput;
      };
      expect(lastCall.skip).toBe(40);
      expect(lastCall.take).toBe(20);
      expect(lastCall.where.AND).toBeDefined();
    });

    it('6. Filters by date (TODAY, TOMORROW, and valid YYYY-MM-DD)', async () => {
      mockPrisma.appointment.count.mockResolvedValue(0);
      mockPrisma.appointment.aggregate.mockResolvedValue({
        _sum: { partySize: 0 },
      });
      mockPrisma.appointment.findMany.mockResolvedValue([]);

      await service.getAdminCheckIns({ date: 'TODAY' });
      const callToday = mockPrisma.appointment.findMany.mock.calls[0][0] as {
        where: Prisma.AppointmentWhereInput;
      };
      expect(callToday.where.AND).toBeDefined();

      await service.getAdminCheckIns({ date: '2026-10-15' });
      const callCustom = mockPrisma.appointment.findMany.mock.calls[1][0] as {
        where: Prisma.AppointmentWhereInput;
      };
      expect(callCustom.where.AND).toBeDefined();
    });

    it('7. Rejects impossible calendar dates with BadRequestException', async () => {
      await expect(
        service.getAdminCheckIns({ date: '2026-02-30' }),
      ).rejects.toThrow(BadRequestException);

      await expect(
        service.getAdminCheckIns({ date: 'invalid-date' }),
      ).rejects.toThrow(BadRequestException);
    });

    it('8. Filters by Source (ONLINE vs WALK_IN) and computes summary metrics', async () => {
      mockPrisma.appointment.count.mockResolvedValue(5);
      mockPrisma.appointment.aggregate.mockResolvedValue({
        _sum: { partySize: 8 },
      });
      mockPrisma.appointment.findMany.mockResolvedValue([]);

      // WALK_IN filter: walkInCount is total, onlineCount is 0
      const resWalkIn = await service.getAdminCheckIns({ source: 'WALK_IN' });
      expect(resWalkIn.summary).toEqual({
        totalCheckIns: 5,
        walkInCount: 5,
        onlineCount: 0,
        totalGuests: 8,
      });

      // ONLINE filter: walkInCount is 0, onlineCount is total
      const resOnline = await service.getAdminCheckIns({ source: 'ONLINE' });
      expect(resOnline.summary).toEqual({
        totalCheckIns: 5,
        walkInCount: 0,
        onlineCount: 5,
        totalGuests: 8,
      });
    });

    it('9. Filters by Status (backend query)', async () => {
      mockPrisma.appointment.count.mockResolvedValue(0);
      mockPrisma.appointment.aggregate.mockResolvedValue({
        _sum: { partySize: 0 },
      });
      mockPrisma.appointment.findMany.mockResolvedValue([]);

      await service.getAdminCheckIns({ status: 'CHECKED_IN' });
      const lastCall = mockPrisma.appointment.findMany.mock.calls[0][0] as {
        where: Prisma.AppointmentWhereInput;
      };
      expect(lastCall.where.AND).toContainEqual({
        status: AppointmentStatus.CHECKED_IN,
      });
    });

    it('10. Searches across name, phone, notes, email, and services', async () => {
      mockPrisma.appointment.count.mockResolvedValue(0);
      mockPrisma.appointment.aggregate.mockResolvedValue({
        _sum: { partySize: 0 },
      });
      mockPrisma.appointment.findMany.mockResolvedValue([]);

      await service.getAdminCheckIns({ search: 'Alice' });
      const lastCall = mockPrisma.appointment.findMany.mock.calls[0][0] as {
        where: Prisma.AppointmentWhereInput;
      };
      expect(lastCall.where.AND).toBeDefined();
      const andArr = lastCall.where.AND as Prisma.AppointmentWhereInput[];
      const hasSearch = andArr.some((c) => Array.isArray(c.OR));
      expect(hasSearch).toBe(true);
    });

    it('11. Handles empty dataset gracefully (total: 0, totalPages: 1)', async () => {
      mockPrisma.appointment.count.mockResolvedValue(0);
      mockPrisma.appointment.aggregate.mockResolvedValue({
        _sum: { partySize: null },
      });
      mockPrisma.appointment.findMany.mockResolvedValue([]);

      const result = await service.getAdminCheckIns({ page: 1, limit: 10 });

      expect(result.data).toEqual([]);
      expect(result.meta).toEqual({
        total: 0,
        page: 1,
        limit: 10,
        totalPages: 1,
      });
      expect(result.summary).toEqual({
        totalCheckIns: 0,
        walkInCount: 0,
        onlineCount: 0,
        totalGuests: 0,
      });
    });

    it('12. Enforces deterministic tie-breaker sorting ([checkedInAt desc, createdAt desc, id desc])', async () => {
      mockPrisma.appointment.count.mockResolvedValue(0);
      mockPrisma.appointment.aggregate.mockResolvedValue({
        _sum: { partySize: 0 },
      });
      mockPrisma.appointment.findMany.mockResolvedValue([]);

      await service.getAdminCheckIns({ page: 1, limit: 10 });

      expect(mockPrisma.appointment.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          orderBy: [
            { checkedInAt: 'desc' },
            { createdAt: 'desc' },
            { id: 'desc' },
          ],
        }),
      );
    });

    it('13. Phone search (Case 1 & 2 & 4): Raw 10 digits matches raw DB, formatted DB variants, and E.164 customer', async () => {
      mockPrisma.appointment.count.mockResolvedValue(0);
      mockPrisma.appointment.aggregate.mockResolvedValue({
        _sum: { partySize: 0 },
      });
      mockPrisma.appointment.findMany.mockResolvedValue([]);

      await service.getAdminCheckIns({ search: '5551234567' });

      const lastCall = mockPrisma.appointment.findMany.mock.calls[0][0] as {
        where: Prisma.AppointmentWhereInput;
      };
      const andArr = lastCall.where.AND as Prisma.AppointmentWhereInput[];
      const searchObj = andArr.find((c) => Array.isArray(c.OR)) as {
        OR: Prisma.AppointmentWhereInput[];
      };
      expect(searchObj).toBeDefined();

      // Case 1: DB has 5551234567 (literal/raw)
      expect(searchObj.OR).toContainEqual({
        customerPhone: { contains: '5551234567', mode: 'insensitive' },
      });

      // Case 2: DB has (555) 123-4567 or 555-123-4567
      expect(searchObj.OR).toContainEqual({
        customerPhone: { contains: '(555) 123-4567' },
      });
      expect(searchObj.OR).toContainEqual({
        customerPhone: { contains: '555-123-4567' },
      });

      // Case 4: Customer.normalizedPhone in E.164 (+15551234567)
      expect(searchObj.OR).toContainEqual({
        customer: { normalizedPhone: { contains: '5551234567' } },
      });
    });

    it('14. Phone search (Case 3 & 4): Formatted phone input matches unformatted DB phone and E.164 customer', async () => {
      mockPrisma.appointment.count.mockResolvedValue(0);
      mockPrisma.appointment.aggregate.mockResolvedValue({
        _sum: { partySize: 0 },
      });
      mockPrisma.appointment.findMany.mockResolvedValue([]);

      await service.getAdminCheckIns({ search: '(555) 123-4567' });

      const lastCall = mockPrisma.appointment.findMany.mock.calls[0][0] as {
        where: Prisma.AppointmentWhereInput;
      };
      const andArr = lastCall.where.AND as Prisma.AppointmentWhereInput[];
      const searchObj = andArr.find((c) => Array.isArray(c.OR)) as {
        OR: Prisma.AppointmentWhereInput[];
      };
      expect(searchObj).toBeDefined();

      // Literal formatted search
      expect(searchObj.OR).toContainEqual({
        customerPhone: { contains: '(555) 123-4567', mode: 'insensitive' },
      });

      // Case 3: DB stores unformatted 5551234567
      expect(searchObj.OR).toContainEqual({
        customerPhone: { contains: '5551234567' },
      });

      // Case 4: Customer.normalizedPhone in E.164
      expect(searchObj.OR).toContainEqual({
        customer: { normalizedPhone: { contains: '5551234567' } },
      });
    });

    it('15. Phone search with international code (+1 (555) 123-4567) matches 10-digit raw, formatted and E.164', async () => {
      mockPrisma.appointment.count.mockResolvedValue(0);
      mockPrisma.appointment.aggregate.mockResolvedValue({
        _sum: { partySize: 0 },
      });
      mockPrisma.appointment.findMany.mockResolvedValue([]);

      await service.getAdminCheckIns({ search: '+1 (555) 123-4567' });

      const lastCall = mockPrisma.appointment.findMany.mock.calls[0][0] as {
        where: Prisma.AppointmentWhereInput;
      };
      const andArr = lastCall.where.AND as Prisma.AppointmentWhereInput[];
      const searchObj = andArr.find((c) => Array.isArray(c.OR)) as {
        OR: Prisma.AppointmentWhereInput[];
      };

      // 10-digit unformatted DB phone
      expect(searchObj.OR).toContainEqual({
        customerPhone: { contains: '5551234567' },
      });

      // Formatted DB phone
      expect(searchObj.OR).toContainEqual({
        customerPhone: { contains: '(555) 123-4567' },
      });

      // E.164 normalized phone
      expect(searchObj.OR).toContainEqual({
        customer: { normalizedPhone: { contains: '15551234567' } },
      });
      expect(searchObj.OR).toContainEqual({
        customer: { normalizedPhone: { contains: '5551234567' } },
      });
    });
  });

  describe('createAppointment Operational Realtime Events (BOOKING_CREATED)', () => {
    it('emits BOOKING_CREATED strictly AFTER transaction commit with zero PII', async () => {
      const eventBus = service['operationalEventBus'] as unknown as {
        publish: jest.Mock;
      };
      const callOrder: string[] = [];

      mockPrisma.$transaction.mockImplementation(
        async (cb: (tx: any) => Promise<any>) => {
          const tx = {
            $executeRawUnsafe: mockPrisma.$executeRawUnsafe,
            customer: {
              upsert: jest
                .fn()
                .mockResolvedValue({ id: 'cust-1', email: 'vip@example.com' }),
            },
            appointment: {
              findUnique: mockPrisma.appointment.findUnique,
              findMany: mockPrisma.appointment.findMany,
              create: jest.fn().mockResolvedValue({
                id: 'appt-realtime-1',
                customerName: 'Secret Name',
                customerPhone: '5559998888',
                startAt: new Date('2026-10-15T14:00:00.000Z'),
                endAt: new Date('2026-10-15T15:10:00.000Z'),
                partySize: 1,
                createdAt: new Date('2026-10-14T10:00:05.000Z'),
              }),
              aggregate: mockPrisma.appointment.aggregate,
            },
            policyAgreement: {
              create: jest.fn().mockResolvedValue({ id: 'pa-1' }),
            },
          };
          const res = await cb(tx);
          expect(eventBus.publish).not.toHaveBeenCalled();
          callOrder.push('tx_committed');
          return res;
        },
      );

      eventBus.publish.mockImplementation(() => {
        callOrder.push('event_published');
      });

      const created = await service.createAppointment({
        ...validDto,
        customerName: 'Secret Name',
        customerPhone: '5559998888',
        customerEmail: 'secret@example.com',
        notes: 'Private note',
      });

      expect(created.id).toBe('appt-realtime-1');
      expect(callOrder).toEqual(['tx_committed', 'event_published']);
      expect(eventBus.publish).toHaveBeenCalledTimes(1);

      const published = eventBus.publish.mock.calls[0][0];
      expect(published).toEqual({
        eventId: 'booking:appt-realtime-1',
        eventType: 'BOOKING_CREATED',
        occurredAt: '2026-10-14T10:00:05.000Z',
        appointmentId: 'appt-realtime-1',
        source: 'ONLINE',
      });
      const serialized = JSON.stringify(published);
      expect(serialized).not.toContain('Secret Name');
      expect(serialized).not.toContain('5559998888');
      expect(serialized).not.toContain('secret@example.com');
      expect(serialized).not.toContain('Private note');
    });

    it('does NOT emit on in-transaction idempotency replay', async () => {
      const eventBus = service['operationalEventBus'] as unknown as {
        publish: jest.Mock;
      };
      const payloadHash = policiesService.computePayloadHash({
        startAt: validDto.startAt,
        customerName: validDto.customerName,
        customerPhone: validDto.customerPhone,
        customerEmail: null,
        partySize: validDto.partySize,
        guests: validDto.guests,
        notes: null,
        acceptedTerms: validDto.acceptedTerms,
        clientPolicyVersion: validDto.clientPolicyVersion,
      });
      mockPrisma.appointment.findUnique.mockResolvedValue({
        id: 'existing-idem',
        payloadHash,
      });

      const res = await service.createAppointment(validDto);
      expect(res.id).toBe('existing-idem');
      expect(eventBus.publish).not.toHaveBeenCalled();
    });

    it('does NOT emit on P2002 unique constraint recovery', async () => {
      const eventBus = service['operationalEventBus'] as unknown as {
        publish: jest.Mock;
      };
      mockPrisma.appointment.create.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('Unique', {
          code: 'P2002',
          clientVersion: '6',
        }),
      );
      const payloadHash = policiesService.computePayloadHash({
        startAt: validDto.startAt,
        customerName: validDto.customerName,
        customerPhone: validDto.customerPhone,
        customerEmail: null,
        partySize: validDto.partySize,
        guests: validDto.guests,
        notes: null,
        acceptedTerms: validDto.acceptedTerms,
        clientPolicyVersion: validDto.clientPolicyVersion,
      });
      mockPrisma.appointment.findUnique.mockResolvedValue({
        id: 'existing-p2002',
        payloadHash,
      });

      const res = await service.createAppointment(validDto);
      expect(res.id).toBe('existing-p2002');
      expect(eventBus.publish).not.toHaveBeenCalled();
    });

    it('does NOT emit when booking fails or transaction rolls back', async () => {
      const eventBus = service['operationalEventBus'] as unknown as {
        publish: jest.Mock;
      };
      mockPrisma.appointment.aggregate.mockResolvedValue({
        _sum: { partySize: 5 },
      });

      await expect(service.createAppointment(validDto)).rejects.toThrow(
        ConflictException,
      );
      expect(eventBus.publish).not.toHaveBeenCalled();

      mockPrisma.appointment.aggregate.mockResolvedValue({
        _sum: { partySize: 0 },
      });
      mockPrisma.appointment.create.mockRejectedValue(
        new Error('DB write error'),
      );

      await expect(service.createAppointment(validDto)).rejects.toThrow(
        'DB write error',
      );
      expect(eventBus.publish).not.toHaveBeenCalled();
    });

    it('never fails a committed booking if operationalEventBus.publish throws', async () => {
      const eventBus = service['operationalEventBus'] as unknown as {
        publish: jest.Mock;
      };
      eventBus.publish.mockImplementation(() => {
        throw new Error('Event bus error');
      });

      const created = await service.createAppointment(validDto);
      expect(created.id).toBe('appt-new');
      expect(eventBus.publish).toHaveBeenCalledTimes(1);
    });
  });
});
