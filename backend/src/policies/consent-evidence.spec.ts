import { Test, TestingModule } from '@nestjs/testing';
import {
  BadRequestException,
  ConflictException,
  ValidationPipe,
  ArgumentMetadata,
} from '@nestjs/common';
import { Prisma, PolicyType, AgreementSource } from '@prisma/client';
import { PoliciesService } from './policies.service';
import { AppointmentsService } from '../appointments/appointments.service';
import { KioskService } from '../kiosk/kiosk.service';
import { PrismaService } from '../prisma/prisma.service';
import { EventsService } from '../events/events.service';
import { OPERATIONAL_EVENT_BUS } from '../operational-events/operational-event-bus';
import { CreateAppointmentDto } from '../appointments/dto/create-appointment.dto';
import { CreateWalkInDto } from '../kiosk/dto/create-walkin.dto';
import { CheckInOnlineDto } from '../kiosk/dto/checkin-online.dto';
import {
  ACTIVE_POLICIES,
  CURRENT_TOS_VERSION,
  POLICY_RETENTION_YEARS,
} from './constants/policies.constant';

describe('Phase 2A — Policy Consent Evidence Test Suite', () => {
  let policiesService: PoliciesService;
  let appointmentsService: AppointmentsService;
  let kioskService: KioskService;

  const mockSettings = {
    id: 'settings-1',
    timezone: 'America/New_York',
    globalServiceBufferMinutes: 10,
    totalCapacity: 5,
    minAdvanceBookingMinutes: 120,
    maxAdvanceBookingDays: 30,
  };

  const mockBusinessHour = {
    id: 'hour-1',
    dayOfWeek: 'THURSDAY',
    isClosed: false,
    openTime: '09:00',
    closeTime: '17:00',
  };

  const mockService = {
    id: 'svc-1',
    name: 'Manicure',
    durationMinutes: 60,
    price: new Prisma.Decimal(50),
    isActive: true,
  };

  type MockPrismaService = {
    service: {
      findUnique: jest.Mock;
      findMany: jest.Mock;
    };
    businessSettings: {
      findFirst: jest.Mock;
    };
    businessHour: {
      findUnique: jest.Mock;
    };
    customer: {
      findUnique: jest.Mock;
      create: jest.Mock;
      upsert: jest.Mock;
    };
    appointment: {
      findUnique: jest.Mock;
      findMany: jest.Mock;
      findFirst: jest.Mock;
      create: jest.Mock;
      update: jest.Mock;
      updateMany: jest.Mock;
      count: jest.Mock;
      aggregate: jest.Mock;
    };
    policyAgreement: {
      create: jest.Mock;
      count: jest.Mock;
      findMany: jest.Mock;
    };
    $executeRawUnsafe: jest.Mock;
    $transaction: jest.Mock;
  };

  let mockPrisma: MockPrismaService;

  beforeAll(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-10-22T08:00:00Z'));
  });

  afterAll(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  beforeEach(async () => {
    mockPrisma = {
      service: {
        findUnique: jest.fn(),
        findMany: jest.fn().mockResolvedValue([mockService]),
      },
      businessSettings: {
        findFirst: jest.fn().mockResolvedValue(mockSettings),
      },
      businessHour: {
        findUnique: jest.fn().mockResolvedValue(mockBusinessHour),
      },
      customer: {
        findUnique: jest.fn(),
        create: jest.fn(),
        upsert: jest
          .fn()
          .mockResolvedValue({ id: 'cust-1', normalizedPhone: '+17045550100' }),
      },
      appointment: {
        findUnique: jest.fn().mockResolvedValue(null),
        findMany: jest.fn().mockResolvedValue([]),
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        count: jest.fn().mockResolvedValue(0),
        aggregate: jest.fn().mockResolvedValue({ _sum: { partySize: 0 } }),
      },
      policyAgreement: {
        create: jest.fn().mockResolvedValue({ id: 'agree-1' }),
        count: jest.fn().mockResolvedValue(0),
        findMany: jest.fn().mockResolvedValue([]),
      },
      $executeRawUnsafe: jest.fn().mockResolvedValue(1),
      $transaction: jest.fn((cb: (tx: unknown) => Promise<unknown>) =>
        cb(mockPrisma),
      ),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PoliciesService,
        AppointmentsService,
        KioskService,
        { provide: PrismaService, useValue: mockPrisma },
        {
          provide: EventsService,
          useValue: {
            evaluateCustomerCheckin: jest
              .fn()
              .mockResolvedValue({ hasEvent: false }),
            getActiveEvent: jest.fn().mockResolvedValue(null),
          },
        },
        {
          provide: OPERATIONAL_EVENT_BUS,
          useValue: {
            publish: jest.fn(),
            subscribe: jest.fn(() => () => {}),
          },
        },
      ],
    }).compile();

    policiesService = module.get<PoliciesService>(PoliciesService);
    appointmentsService = module.get<AppointmentsService>(AppointmentsService);
    kioskService = module.get<KioskService>(KioskService);
  });

  // 1. Từ chối request khi acceptedTerms thiếu hoặc không phải true
  describe('1. Missing or invalid acceptedTerms rejection', () => {
    it('policiesService.verifyConsent rejects undefined or false acceptedTerms', () => {
      expect(() =>
        policiesService.verifyConsent({ acceptedTerms: undefined }),
      ).toThrow(BadRequestException);
      expect(() =>
        policiesService.verifyConsent({ acceptedTerms: false }),
      ).toThrow(BadRequestException);
    });

    it('online booking rejects when acceptedTerms is not true', async () => {
      const dto = {
        serviceId: 'svc-1',
        startAt: '2026-10-22T14:00:00Z',
        idempotencyKey: 'key-online-1',
        customerName: 'Alice Smith',
        customerPhone: '(704) 555-0100',
        partySize: 1,
        guests: [{ guestIndex: 1, services: [{ serviceId: 'svc-1' }] }],
        acceptedTerms: false,
        clientPolicyVersion: CURRENT_TOS_VERSION,
      };

      await expect(appointmentsService.createAppointment(dto)).rejects.toThrow(
        BadRequestException,
      );
    });

    it('kiosk walk-in rejects when acceptedTerms is false or omitted', async () => {
      await expect(
        kioskService.checkInWalkIn({
          customerName: 'Bob Walkin',
          customerPhone: '(704) 555-0101',
          acceptedTerms: false,
          clientPolicyVersion: CURRENT_TOS_VERSION,
        }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  // 2. Từ chối policy version thiếu, rỗng, sai kiểu hoặc cũ (Harden clientPolicyVersion)
  describe('2. Hardened clientPolicyVersion validation', () => {
    const validationPipe = new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    });
    const runPipe = async <T extends object>(
      dtoClass: new (...args: unknown[]) => T,
      body: unknown,
    ): Promise<T> => {
      const meta: ArgumentMetadata = {
        type: 'body',
        metatype: dtoClass,
        data: '',
      };
      const res = (await validationPipe.transform(body, meta)) as unknown;
      return res as T;
    };

    describe('2.1. policiesService.verifyConsent unit assertions', () => {
      it('rejects completely omitted clientPolicyVersion (undefined)', () => {
        expect(() =>
          policiesService.verifyConsent({
            acceptedTerms: true,
            clientPolicyVersion: undefined,
          }),
        ).toThrow(BadRequestException);
      });

      it('rejects empty string clientPolicyVersion ("")', () => {
        expect(() =>
          policiesService.verifyConsent({
            acceptedTerms: true,
            clientPolicyVersion: '',
          }),
        ).toThrow(BadRequestException);
      });

      it('rejects whitespace-only clientPolicyVersion ("   ")', () => {
        expect(() =>
          policiesService.verifyConsent({
            acceptedTerms: true,
            clientPolicyVersion: '   ',
          }),
        ).toThrow(BadRequestException);
      });

      it('rejects wrong data types (number, boolean, object) with BadRequestException without 500 error', () => {
        expect(() =>
          policiesService.verifyConsent({
            acceptedTerms: true,
            clientPolicyVersion: 12345 as unknown as string,
          }),
        ).toThrow(BadRequestException);

        expect(() =>
          policiesService.verifyConsent({
            acceptedTerms: true,
            clientPolicyVersion: true as unknown as string,
          }),
        ).toThrow(BadRequestException);

        expect(() =>
          policiesService.verifyConsent({
            acceptedTerms: true,
            clientPolicyVersion: {} as unknown as string,
          }),
        ).toThrow(BadRequestException);
      });

      it('rejects historical tos-2026.10-v1 when v2 is active', () => {
        expect(() =>
          policiesService.verifyConsent({
            acceptedTerms: true,
            clientPolicyVersion: 'tos-2026.10-v1',
          }),
        ).toThrow(BadRequestException);
      });

      it('rejects non-existent version (tos-9999.99-v99)', () => {
        expect(() =>
          policiesService.verifyConsent({
            acceptedTerms: true,
            clientPolicyVersion: 'tos-9999.99-v99',
          }),
        ).toThrow(BadRequestException);
      });

      it('accepts exact active version (tos-2026.10-v2)', () => {
        const result = policiesService.verifyConsent({
          acceptedTerms: true,
          clientPolicyVersion: CURRENT_TOS_VERSION,
        });
        expect(result.version).toBe('tos-2026.10-v2');
        expect(result.hash).toBe(
          ACTIVE_POLICIES[PolicyType.TERMS_OF_SERVICE].hash,
        );
      });
    });

    describe('2.2. Online Booking flow validation & agreement creation prevention', () => {
      const makeBookingDto = (
        clientPolicyVersion?: string,
      ): CreateAppointmentDto =>
        ({
          startAt: '2026-10-22T14:00:00Z',
          idempotencyKey: 'key-online-harden',
          customerName: 'Alice Smith',
          customerPhone: '(704) 555-0100',
          partySize: 1,
          guests: [{ guestIndex: 1, services: [{ serviceId: 'svc-1' }] }],
          acceptedTerms: true,
          ...(clientPolicyVersion !== undefined ? { clientPolicyVersion } : {}),
        }) as CreateAppointmentDto;

      it('rejects missing clientPolicyVersion and does not write PolicyAgreement', async () => {
        mockPrisma.policyAgreement.create.mockClear();
        await expect(
          appointmentsService.createAppointment(makeBookingDto()),
        ).rejects.toThrow(BadRequestException);
        expect(mockPrisma.policyAgreement.create).not.toHaveBeenCalled();
      });

      it('rejects empty string clientPolicyVersion and does not write PolicyAgreement', async () => {
        mockPrisma.policyAgreement.create.mockClear();
        await expect(
          appointmentsService.createAppointment(makeBookingDto('')),
        ).rejects.toThrow(BadRequestException);
        expect(mockPrisma.policyAgreement.create).not.toHaveBeenCalled();
      });

      it('rejects whitespace clientPolicyVersion and does not write PolicyAgreement', async () => {
        mockPrisma.policyAgreement.create.mockClear();
        await expect(
          appointmentsService.createAppointment(makeBookingDto('   ')),
        ).rejects.toThrow(BadRequestException);
        expect(mockPrisma.policyAgreement.create).not.toHaveBeenCalled();
      });

      it('rejects historical v1 version and does not write PolicyAgreement', async () => {
        mockPrisma.policyAgreement.create.mockClear();
        await expect(
          appointmentsService.createAppointment(
            makeBookingDto('tos-2026.10-v1'),
          ),
        ).rejects.toThrow(BadRequestException);
        expect(mockPrisma.policyAgreement.create).not.toHaveBeenCalled();
      });
    });

    describe('2.3. Kiosk Walk-in flow validation & agreement creation prevention', () => {
      const makeWalkInDto = (clientPolicyVersion?: string): CreateWalkInDto =>
        ({
          idempotencyKey: '00000000-0000-0000-0000-000000000001',
          customerName: 'Bob Walkin',
          customerPhone: '(704) 555-0101',
          partySize: 1,
          acceptedTerms: true,
          ...(clientPolicyVersion !== undefined ? { clientPolicyVersion } : {}),
        }) as CreateWalkInDto;

      it('rejects missing clientPolicyVersion and does not write PolicyAgreement', async () => {
        mockPrisma.policyAgreement.create.mockClear();
        await expect(
          kioskService.checkInWalkIn(makeWalkInDto()),
        ).rejects.toThrow(BadRequestException);
        expect(mockPrisma.policyAgreement.create).not.toHaveBeenCalled();
      });

      it('rejects empty string clientPolicyVersion and does not write PolicyAgreement', async () => {
        mockPrisma.policyAgreement.create.mockClear();
        await expect(
          kioskService.checkInWalkIn(makeWalkInDto('')),
        ).rejects.toThrow(BadRequestException);
        expect(mockPrisma.policyAgreement.create).not.toHaveBeenCalled();
      });

      it('rejects whitespace clientPolicyVersion and does not write PolicyAgreement', async () => {
        mockPrisma.policyAgreement.create.mockClear();
        await expect(
          kioskService.checkInWalkIn(makeWalkInDto('   ')),
        ).rejects.toThrow(BadRequestException);
        expect(mockPrisma.policyAgreement.create).not.toHaveBeenCalled();
      });

      it('rejects historical v1 version and does not write PolicyAgreement', async () => {
        mockPrisma.policyAgreement.create.mockClear();
        await expect(
          kioskService.checkInWalkIn(makeWalkInDto('tos-2026.10-v1')),
        ).rejects.toThrow(BadRequestException);
        expect(mockPrisma.policyAgreement.create).not.toHaveBeenCalled();
      });
    });

    describe('2.4. Kiosk Online Check-in flow validation when consent is required', () => {
      beforeEach(() => {
        mockPrisma.appointment.findUnique.mockResolvedValue({
          id: 'legacy-appt-checkin-test',
          status: 'CONFIRMED',
          customerId: 'cust-checkin-test',
          customerPhone: '+17045550299',
          customerName: 'Checkin Test Customer',
        });
        mockPrisma.policyAgreement.count.mockResolvedValue(0);
        mockPrisma.policyAgreement.create.mockClear();
      });

      it('rejects missing clientPolicyVersion when acceptedTerms is true and does not write PolicyAgreement', async () => {
        await expect(
          kioskService.checkInOnline('legacy-appt-checkin-test', {
            acceptedTerms: true,
          }),
        ).rejects.toThrow(BadRequestException);
        expect(mockPrisma.policyAgreement.create).not.toHaveBeenCalled();
      });

      it('rejects empty string clientPolicyVersion and does not write PolicyAgreement', async () => {
        await expect(
          kioskService.checkInOnline('legacy-appt-checkin-test', {
            acceptedTerms: true,
            clientPolicyVersion: '',
          }),
        ).rejects.toThrow(BadRequestException);
        expect(mockPrisma.policyAgreement.create).not.toHaveBeenCalled();
      });

      it('rejects whitespace clientPolicyVersion and does not write PolicyAgreement', async () => {
        await expect(
          kioskService.checkInOnline('legacy-appt-checkin-test', {
            acceptedTerms: true,
            clientPolicyVersion: '   ',
          }),
        ).rejects.toThrow(BadRequestException);
        expect(mockPrisma.policyAgreement.create).not.toHaveBeenCalled();
      });

      it('rejects historical v1 clientPolicyVersion and does not write PolicyAgreement', async () => {
        await expect(
          kioskService.checkInOnline('legacy-appt-checkin-test', {
            acceptedTerms: true,
            clientPolicyVersion: 'tos-2026.10-v1',
          }),
        ).rejects.toThrow(BadRequestException);
        expect(mockPrisma.policyAgreement.create).not.toHaveBeenCalled();
      });
    });

    describe('2.5. DTO ValidationPipe Layer Assertions', () => {
      const baseApptPayload = {
        startAt: '2026-10-23T14:00:00Z',
        idempotencyKey: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
        acceptedTerms: true,
        customerName: 'Test Customer',
        customerPhone: '7045550100',
        partySize: 1,
        guests: [
          {
            guestIndex: 1,
            services: [{ serviceId: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a12' }],
          },
        ],
      };

      it('CreateAppointmentDto: rejects missing or empty or non-string clientPolicyVersion', async () => {
        await expect(
          runPipe(CreateAppointmentDto, { ...baseApptPayload }),
        ).rejects.toThrow(BadRequestException);
        await expect(
          runPipe(CreateAppointmentDto, {
            ...baseApptPayload,
            clientPolicyVersion: '',
          }),
        ).rejects.toThrow(BadRequestException);
        await expect(
          runPipe(CreateAppointmentDto, {
            ...baseApptPayload,
            clientPolicyVersion: 12345,
          }),
        ).rejects.toThrow(BadRequestException);
        const valid = await runPipe(CreateAppointmentDto, {
          ...baseApptPayload,
          clientPolicyVersion: CURRENT_TOS_VERSION,
        });
        expect(valid.clientPolicyVersion).toBe(CURRENT_TOS_VERSION);
      });

      it('CreateWalkInDto: rejects missing or empty or non-string clientPolicyVersion', async () => {
        const baseWalkInPayload = {
          idempotencyKey: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
          acceptedTerms: true,
          customerName: 'Walkin User',
          customerPhone: '7045550100',
          partySize: 1,
        };

        await expect(
          runPipe(CreateWalkInDto, { ...baseWalkInPayload }),
        ).rejects.toThrow(BadRequestException);
        await expect(
          runPipe(CreateWalkInDto, {
            ...baseWalkInPayload,
            clientPolicyVersion: '',
          }),
        ).rejects.toThrow(BadRequestException);
        await expect(
          runPipe(CreateWalkInDto, {
            ...baseWalkInPayload,
            clientPolicyVersion: 999,
          }),
        ).rejects.toThrow(BadRequestException);
        const valid = await runPipe(CreateWalkInDto, {
          ...baseWalkInPayload,
          clientPolicyVersion: CURRENT_TOS_VERSION,
        });
        expect(valid.clientPolicyVersion).toBe(CURRENT_TOS_VERSION);
      });

      it('CheckInOnlineDto: allows omitting clientPolicyVersion when acceptedTerms is omitted, but requires it when true', async () => {
        // Normal check-in where appointment already has consent -> can send empty body
        const validNoConsent = await runPipe(CheckInOnlineDto, {});
        expect(validNoConsent.clientPolicyVersion).toBeUndefined();

        // Re-consent flow where acceptedTerms is true -> must provide clientPolicyVersion
        await expect(
          runPipe(CheckInOnlineDto, { acceptedTerms: true }),
        ).rejects.toThrow(BadRequestException);
        await expect(
          runPipe(CheckInOnlineDto, {
            acceptedTerms: true,
            clientPolicyVersion: '',
          }),
        ).rejects.toThrow(BadRequestException);
        await expect(
          runPipe(CheckInOnlineDto, {
            acceptedTerms: true,
            clientPolicyVersion: 12345,
          }),
        ).rejects.toThrow(BadRequestException);

        const validReconsent = await runPipe(CheckInOnlineDto, {
          acceptedTerms: true,
          clientPolicyVersion: CURRENT_TOS_VERSION,
        });
        expect(validReconsent.clientPolicyVersion).toBe(CURRENT_TOS_VERSION);
      });
    });
  });

  // 3. Version/hash lưu trong database được lấy từ server registry
  describe('3. Version and hash sourced exclusively from server registry', () => {
    it('recordAgreement writes server registry hash and version, ignoring untrusted inputs', async () => {
      const expectedPolicy = ACTIVE_POLICIES[PolicyType.TERMS_OF_SERVICE];
      expect(expectedPolicy.version).toBe(CURRENT_TOS_VERSION);
      expect(expectedPolicy.version).toBe('tos-2026.10-v2');
      expect(expectedPolicy.hash).toBe(
        'cdc2c27f11baea4fe279344bfadc716f191b2e75eba833b5c7701cfd1651f708',
      );

      await policiesService.recordAgreement(
        mockPrisma as unknown as Prisma.TransactionClient,
        {
          customerId: 'cust-123',
          appointmentId: 'appt-123',
          source: AgreementSource.ONLINE_BOOKING,
        },
      );

      const createCall = (
        mockPrisma.policyAgreement.create.mock.calls as [
          [{ data: Record<string, unknown> }],
        ]
      )[0][0];
      expect(createCall.data).toMatchObject({
        policyType: PolicyType.TERMS_OF_SERVICE,
        policyVersion: expectedPolicy.version,
        policyHash: expectedPolicy.hash,
        source: AgreementSource.ONLINE_BOOKING,
        customerId: 'cust-123',
        appointmentId: 'appt-123',
      });
    });
  });

  // 4. Ghi consent và booking/check-in rollback cùng nhau khi một bước thất bại
  describe('4. Transactional atomicity: consent and booking rollback together', () => {
    it('rolls back if appointment creation fails during booking transaction', async () => {
      mockPrisma.appointment.create.mockRejectedValue(
        new Error('DB write failure'),
      );

      const dto = {
        serviceId: 'svc-1',
        startAt: '2026-10-22T14:00:00Z',
        idempotencyKey: 'key-fail-1',
        customerName: 'Charlie Brown',
        customerPhone: '(704) 555-0102',
        partySize: 1,
        guests: [{ guestIndex: 1, services: [{ serviceId: 'svc-1' }] }],
        acceptedTerms: true,
        clientPolicyVersion: CURRENT_TOS_VERSION,
      };

      await expect(appointmentsService.createAppointment(dto)).rejects.toThrow(
        'DB write failure',
      );
      // policyAgreement must not have been committed independently
      expect(mockPrisma.policyAgreement.create).not.toHaveBeenCalled();
    });

    it('rolls back appointment if consent recording fails', async () => {
      mockPrisma.appointment.create.mockResolvedValue({
        id: 'appt-created',
        customerId: 'cust-1',
      });
      mockPrisma.policyAgreement.create.mockRejectedValue(
        new Error('Consent store failure'),
      );

      const dto = {
        serviceId: 'svc-1',
        startAt: '2026-10-22T14:00:00Z',
        idempotencyKey: 'key-fail-2',
        customerName: 'Charlie Brown',
        customerPhone: '(704) 555-0102',
        partySize: 1,
        guests: [{ guestIndex: 1, services: [{ serviceId: 'svc-1' }] }],
        acceptedTerms: true,
        clientPolicyVersion: CURRENT_TOS_VERSION,
      };

      await expect(appointmentsService.createAppointment(dto)).rejects.toThrow(
        'Consent store failure',
      );
    });
  });

  // 5. Walk-in không tạo bản ghi mồ côi khi transaction thất bại
  describe('5. Walk-in transaction prevents orphan records', () => {
    it('rolls back Customer creation when walk-in appointment creation fails', async () => {
      mockPrisma.customer.findUnique.mockResolvedValue(null);
      mockPrisma.customer.create.mockResolvedValue({ id: 'cust-walkin-new' });
      mockPrisma.appointment.create.mockRejectedValue(
        new Error('Disk failure on appt write'),
      );

      await expect(
        kioskService.checkInWalkIn({
          customerName: 'Orphan Tester',
          customerPhone: '(704) 555-0198',
          acceptedTerms: true,
          clientPolicyVersion: CURRENT_TOS_VERSION,
        }),
      ).rejects.toThrow('Disk failure on appt write');

      // The entire block runs inside $transaction, ensuring atomic rollback
      expect(mockPrisma.$transaction).toHaveBeenCalled();
    });
  });

  // 6. Legacy booking không có consent hợp lệ không được check-in
  describe('6. Legacy booking without valid consent is blocked from check-in', () => {
    it('blocks kiosk check-in if legacy appointment has no consent and request omits consent', async () => {
      mockPrisma.appointment.findUnique.mockResolvedValue({
        id: 'legacy-appt-1',
        status: 'CONFIRMED',
        customerId: 'legacy-cust-1',
        customerPhone: '+17045550199',
        customerName: 'Legacy Customer',
      });
      // No policy agreements exist for this appointment
      mockPrisma.policyAgreement.count.mockResolvedValue(0);

      await expect(
        kioskService.checkInOnline('legacy-appt-1', { acceptedTerms: false }),
      ).rejects.toThrow(
        'Terms of Service agreement required prior to check-in for this appointment',
      );
    });

    it('blocks kiosk check-in if legacy appointment has no consent and consentDto is completely undefined', async () => {
      mockPrisma.appointment.findUnique.mockResolvedValue({
        id: 'legacy-appt-undefined-consent',
        status: 'CONFIRMED',
        customerId: 'legacy-cust-undefined',
        customerPhone: '+17045550198',
        customerName: 'No Dto Customer',
      });
      mockPrisma.policyAgreement.count.mockResolvedValue(0);

      await expect(
        kioskService.checkInOnline('legacy-appt-undefined-consent', undefined),
      ).rejects.toThrow(
        'Terms of Service agreement required prior to check-in for this appointment',
      );
    });
  });

  // 7. Legacy booking có consent hợp lệ cho version hiện hành có thể tiếp tục
  describe('7. Legacy booking check-in proceeds when valid consent is established', () => {
    it('allows check-in if THIS appointment already has active consent in DB', async () => {
      mockPrisma.appointment.findUnique.mockResolvedValue({
        id: 'legacy-appt-2',
        status: 'CONFIRMED',
        customerId: 'cust-has-consent',
        customerPhone: '+17045550200',
        customerName: 'Agreed Customer',
      });
      mockPrisma.appointment.updateMany.mockResolvedValue({ count: 1 });
      // Consent exists for THIS appointment
      mockPrisma.policyAgreement.count.mockResolvedValue(1);

      const result = await kioskService.checkInOnline('legacy-appt-2');
      expect(result.status).toBe('CHECKED_IN');
      expect(result.id).toBe('legacy-appt-2');
      // No new agreement created since it already had consent
      expect(mockPrisma.policyAgreement.create).not.toHaveBeenCalled();
    });

    it('requires consent if customer has consent elsewhere but THIS appointment does not', async () => {
      mockPrisma.appointment.findUnique.mockResolvedValue({
        id: 'legacy-appt-other-consent',
        status: 'CONFIRMED',
        customerId: 'cust-consent-on-other-appt',
        customerPhone: '+17045550200',
        customerName: 'Cross Appt Customer',
      });
      // Count for this appointment is 0
      mockPrisma.policyAgreement.count.mockResolvedValue(0);

      await expect(
        kioskService.checkInOnline('legacy-appt-other-consent', {
          acceptedTerms: false,
        }),
      ).rejects.toThrow(
        'Terms of Service agreement required prior to check-in for this appointment',
      );
    });

    it('requires consent if THIS appointment only has an outdated policy version', async () => {
      mockPrisma.appointment.findUnique.mockResolvedValue({
        id: 'legacy-appt-old-version',
        status: 'CONFIRMED',
        customerId: 'cust-old-ver',
        customerPhone: '+17045550200',
        customerName: 'Old Version Customer',
      });
      // Count for CURRENT_TOS_VERSION on this appt is 0
      mockPrisma.policyAgreement.count.mockResolvedValue(0);

      await expect(
        kioskService.checkInOnline('legacy-appt-old-version', {
          acceptedTerms: false,
        }),
      ).rejects.toThrow(
        'Terms of Service agreement required prior to check-in for this appointment',
      );
    });

    it('allows check-in and records agreement when legacy customer agrees at kiosk', async () => {
      mockPrisma.appointment.findUnique.mockResolvedValue({
        id: 'legacy-appt-3',
        status: 'CONFIRMED',
        customerId: 'cust-consents-now',
        customerPhone: '+17045550201',
        customerName: 'Agrees Now Customer',
      });
      mockPrisma.appointment.updateMany.mockResolvedValue({ count: 1 });
      // Initially no consent on this appointment
      mockPrisma.policyAgreement.count.mockResolvedValue(0);

      const result = await kioskService.checkInOnline(
        'legacy-appt-3',
        {
          acceptedTerms: true,
          clientPolicyVersion: CURRENT_TOS_VERSION,
        },
        { kioskDeviceId: 'kiosk-device-1' },
      );

      expect(result.status).toBe('CHECKED_IN');
      const createCall = (
        mockPrisma.policyAgreement.create.mock.calls as [
          [{ data: Record<string, unknown> }],
        ]
      )[0][0];
      expect(createCall.data).toMatchObject({
        customerId: 'cust-consents-now',
        appointmentId: 'legacy-appt-3',
        source: AgreementSource.KIOSK_ONLINE,
        kioskDeviceId: 'kiosk-device-1',
      });
    });

    it('appointment with historical tos-2026.10-v1 consent does NOT satisfy tos-2026.10-v2; kiosk rejects check-in without new consent and preserves historical record', async () => {
      mockPrisma.appointment.findUnique.mockResolvedValue({
        id: 'appt-with-v1-consent',
        status: 'CONFIRMED',
        customerId: 'cust-v1',
        customerPhone: '+17045550200',
        customerName: 'Historical v1 Customer',
      });
      // Mock database returning 0 count when queried for CURRENT_TOS_VERSION ('tos-2026.10-v2')
      mockPrisma.policyAgreement.count.mockImplementation(
        (args: { where?: { policyVersion?: string } }) => {
          if (args?.where?.policyVersion === CURRENT_TOS_VERSION) {
            return Promise.resolve(0);
          }
          if (args?.where?.policyVersion === 'tos-2026.10-v1') {
            return Promise.resolve(1);
          }
          return Promise.resolve(0);
        },
      );

      // 1. Rejects if check-in attempted without new consent
      await expect(
        kioskService.checkInOnline('appt-with-v1-consent', {
          acceptedTerms: false,
        }),
      ).rejects.toThrow(
        'Terms of Service agreement required prior to check-in for this appointment',
      );

      // 2. Rejects if client sends outdated clientPolicyVersion 'tos-2026.10-v1'
      await expect(
        kioskService.checkInOnline('appt-with-v1-consent', {
          acceptedTerms: true,
          clientPolicyVersion: 'tos-2026.10-v1',
        }),
      ).rejects.toThrow(BadRequestException);

      // 3. Accepts when client agrees to CURRENT_TOS_VERSION ('tos-2026.10-v2') and records v2 without deleting v1
      const result = await kioskService.checkInOnline('appt-with-v1-consent', {
        acceptedTerms: true,
        clientPolicyVersion: CURRENT_TOS_VERSION,
      });
      expect(result).toBeDefined();

      const createCall = (
        mockPrisma.policyAgreement.create.mock.calls as [
          [{ data: Record<string, unknown> }],
        ]
      )[0][0];
      expect(createCall.data).toMatchObject({
        policyVersion: 'tos-2026.10-v2',
        policyHash:
          'cdc2c27f11baea4fe279344bfadc716f191b2e75eba833b5c7701cfd1651f708',
        source: AgreementSource.KIOSK_ONLINE,
      });
    });
  });

  // 8. Retry cùng key và cùng payload không tạo consent trùng
  describe('8. Idempotent retry with identical key and payload', () => {
    it('returns existing booking without duplicating consent', async () => {
      const payload = {
        startAt: '2026-10-22T14:00:00Z',
        customerName: 'Repeat Customer',
        customerPhone: '7045550100',
        customerEmail: null,
        partySize: 1,
        guests: [{ guestIndex: 1, services: [{ serviceId: 'svc-1' }] }],
        notes: null,
        acceptedTerms: true,
        clientPolicyVersion: CURRENT_TOS_VERSION,
      };
      const payloadHash = policiesService.computePayloadHash(payload);

      mockPrisma.appointment.findUnique.mockResolvedValue({
        id: 'existing-appt-id',
        status: 'CONFIRMED',
        payloadHash,
        customerName: 'Repeat Customer',
        customerId: 'cust-1',
      });

      const dto = {
        serviceId: 'svc-1',
        startAt: '2026-10-22T14:00:00Z',
        idempotencyKey: 'idempotent-key-100',
        customerName: 'Repeat Customer',
        customerPhone: '7045550100',
        partySize: 1,
        guests: [{ guestIndex: 1, services: [{ serviceId: 'svc-1' }] }],
        acceptedTerms: true,
        clientPolicyVersion: CURRENT_TOS_VERSION,
      };

      const result = await appointmentsService.createAppointment(dto);
      expect(result.id).toBe('existing-appt-id');
      expect(mockPrisma.policyAgreement.create).not.toHaveBeenCalled();
    });
  });

  // 9. Cùng key nhưng payload khác bị từ chối
  describe('9. Reused idempotency key with conflicting payload is rejected', () => {
    it('throws ConflictException when payload does not match original request', async () => {
      mockPrisma.appointment.findUnique.mockResolvedValue({
        id: 'existing-appt-id',
        status: 'CONFIRMED',
        payloadHash: 'hash-of-different-request',
      });

      const dto = {
        serviceId: 'svc-1',
        startAt: '2026-10-22T14:00:00Z',
        idempotencyKey: 'idempotent-key-conflict',
        customerName: 'Conflicting Customer',
        customerPhone: '7045550100',
        partySize: 1,
        guests: [{ guestIndex: 1, services: [{ serviceId: 'svc-1' }] }],
        acceptedTerms: true,
        clientPolicyVersion: CURRENT_TOS_VERSION,
      };

      await expect(appointmentsService.createAppointment(dto)).rejects.toThrow(
        new ConflictException(
          'Idempotency key reused with conflicting request payload',
        ),
      );
    });

    it('rejects when existing appointment has null payloadHash on key reuse', async () => {
      mockPrisma.appointment.findUnique.mockResolvedValue({
        id: 'legacy-appt-no-hash',
        status: 'CONFIRMED',
        payloadHash: null,
      });

      const dto = {
        serviceId: 'svc-1',
        startAt: '2026-10-22T14:00:00Z',
        idempotencyKey: 'legacy-null-hash-key',
        customerName: 'Legacy Customer',
        customerPhone: '7045550100',
        partySize: 1,
        guests: [{ guestIndex: 1, services: [{ serviceId: 'svc-1' }] }],
        acceptedTerms: true,
        clientPolicyVersion: CURRENT_TOS_VERSION,
      };

      await expect(appointmentsService.createAppointment(dto)).rejects.toThrow(
        new ConflictException(
          'Idempotency key reused with conflicting request payload',
        ),
      );
    });

    it('kiosk walk-in throws ConflictException when idempotency key reused with different payload', async () => {
      mockPrisma.appointment.findUnique.mockResolvedValue({
        id: 'walkin-existing-id',
        payloadHash: 'different-hash',
      });

      await expect(
        kioskService.checkInWalkIn({
          idempotencyKey: 'walkin-idem-key',
          customerName: 'Another Name',
          customerPhone: '(704) 555-9999',
          acceptedTerms: true,
          clientPolicyVersion: CURRENT_TOS_VERSION,
        }),
      ).rejects.toThrow(ConflictException);
    });

    it('kiosk walk-in throws ConflictException when existing appointment has null payloadHash', async () => {
      mockPrisma.appointment.findUnique.mockResolvedValue({
        id: 'walkin-null-hash-id',
        payloadHash: null,
      });

      await expect(
        kioskService.checkInWalkIn({
          idempotencyKey: 'walkin-null-hash-key',
          customerName: 'Null Hash Walkin',
          customerPhone: '(704) 555-9999',
          acceptedTerms: true,
          clientPolicyVersion: CURRENT_TOS_VERSION,
        }),
      ).rejects.toThrow(ConflictException);
    });
  });

  // 10. Hai request check-in đồng thời không tạo bản ghi hoặc check-in trùng
  describe('10. Concurrent check-in collision safety', () => {
    it('handles unique constraint collision gracefully (P2002) in walk-in', async () => {
      mockPrisma.customer.findUnique.mockResolvedValue({
        id: 'cust-concurrent',
        normalizedPhone: '+17045550300',
      });
      mockPrisma.appointment.findFirst.mockResolvedValue(null);
      mockPrisma.appointment.findMany.mockResolvedValue([]);
      const p2002Error = new Prisma.PrismaClientKnownRequestError(
        'Unique constraint failed on fields: (customerId, checkInBusinessDate)',
        {
          code: 'P2002',
          clientVersion: '6.0.0',
          meta: { target: ['customerId', 'checkInBusinessDate'] },
        },
      );
      mockPrisma.appointment.create.mockRejectedValue(p2002Error);

      await expect(
        kioskService.checkInWalkIn({
          customerName: 'Concurrent User',
          customerPhone: '(704) 555-0300',
          acceptedTerms: true,
          clientPolicyVersion: CURRENT_TOS_VERSION,
        }),
      ).rejects.toThrow(
        new ConflictException('Customer has already checked in today'),
      );
    });

    it('handles concurrent checkInOnline: second request receives checked-in appt without duplicate consent', async () => {
      mockPrisma.appointment.findUnique.mockResolvedValue({
        id: 'concurrent-online-appt',
        status: 'CONFIRMED',
        customerId: 'cust-concurrent-online',
        customerPhone: '+17045550301',
        customerName: 'Online Concurrent User',
      });
      mockPrisma.policyAgreement.count.mockResolvedValue(0);

      // Simulate updateMany returning 0 (first concurrent request won and transitioned status)
      mockPrisma.appointment.updateMany.mockResolvedValue({ count: 0 });

      // Inside transaction, current appointment is already CHECKED_IN
      mockPrisma.appointment.findUnique.mockResolvedValue({
        id: 'concurrent-online-appt',
        status: 'CHECKED_IN',
        customerId: 'cust-concurrent-online',
        customerName: 'Online Concurrent User',
        checkedInAt: new Date(),
      });

      const result = await kioskService.checkInOnline(
        'concurrent-online-appt',
        {
          acceptedTerms: true,
          clientPolicyVersion: CURRENT_TOS_VERSION,
        },
      );

      expect(result.status).toBe('CHECKED_IN');
      // No duplicate policy agreement created by the losing request
      expect(mockPrisma.policyAgreement.create).not.toHaveBeenCalled();
    });
  });

  // 11. Legacy appointment thiếu customerId
  describe('11. Legacy appointment missing customerId resolution', () => {
    it('successfully resolves customer from valid customerPhone and records agreement', async () => {
      mockPrisma.appointment.findUnique.mockResolvedValue({
        id: 'legacy-no-cust-id',
        status: 'CONFIRMED',
        customerId: null, // missing customerId
        customerPhone: '(704) 555-0400',
        customerName: 'Resolved Customer',
      });
      mockPrisma.policyAgreement.count.mockResolvedValue(0);
      mockPrisma.customer.findUnique.mockResolvedValue({
        id: 'resolved-cust-123',
        normalizedPhone: '+17045550400',
      });
      mockPrisma.appointment.updateMany.mockResolvedValue({ count: 1 });

      const result = await kioskService.checkInOnline('legacy-no-cust-id', {
        acceptedTerms: true,
        clientPolicyVersion: CURRENT_TOS_VERSION,
      });

      expect(result.status).toBe('CHECKED_IN');
      const createCall = (
        mockPrisma.policyAgreement.create.mock.calls as [
          [{ data: Record<string, unknown> }],
        ]
      )[0][0];
      expect(createCall.data).toMatchObject({
        customerId: 'resolved-cust-123',
        appointmentId: 'legacy-no-cust-id',
      });
    });

    it('safely rejects check-in if customerId is null and phone number is invalid/missing', async () => {
      mockPrisma.appointment.findUnique.mockResolvedValue({
        id: 'legacy-invalid-phone',
        status: 'CONFIRMED',
        customerId: null,
        customerPhone: 'invalid-phone-xyz',
        customerName: 'Invalid Customer',
      });
      mockPrisma.policyAgreement.count.mockResolvedValue(0);

      await expect(
        kioskService.checkInOnline('legacy-invalid-phone', {
          acceptedTerms: true,
          clientPolicyVersion: CURRENT_TOS_VERSION,
        }),
      ).rejects.toThrow(
        'Cannot complete check-in: Customer profile missing or invalid phone number. Please see the front desk for assistance.',
      );

      expect(mockPrisma.policyAgreement.create).not.toHaveBeenCalled();
    });
  });

  // 12. Retention được tính là 5 năm; không xóa record tự động
  describe('12. 5-year retention calculation without automated deletion', () => {
    it('calculates retainUntil precisely 5 years from agreement date', () => {
      const consentDate = new Date('2026-10-22T10:00:00.000Z');
      const retainUntil = policiesService.computeRetentionDate(consentDate);

      expect(retainUntil.toISOString()).toBe('2031-10-22T10:00:00.000Z');
      expect(retainUntil.getUTCFullYear() - consentDate.getUTCFullYear()).toBe(
        POLICY_RETENTION_YEARS,
      );
    });
  });

  // 13. Không đánh dấu policy đã được owner phê duyệt
  describe('13. Policy formal owner approval status is false & synchronized effective date', () => {
    it('Terms of Service isApprovedByOwner is false and effectiveDate is 2026-10-22', () => {
      const tos = ACTIVE_POLICIES[PolicyType.TERMS_OF_SERVICE];
      expect(tos.isApprovedByOwner).toBe(false);
      expect(tos.effectiveDate).toBe('2026-10-22');
    });

    it('Privacy Policy isApprovedByOwner is false, effectiveDate is 2026-10-22, and hash matches new archive', () => {
      const privacy = ACTIVE_POLICIES[PolicyType.PRIVACY_POLICY_NOTICE];
      expect(privacy.isApprovedByOwner).toBe(false);
      expect(privacy.effectiveDate).toBe('2026-10-22');
      expect(privacy.hash).toBe(
        '34f042fe3ed4c2781b767ef3a907f0bf4bd3e21cfe683c9e78d28b7ab36fbd20',
      );
    });
  });

  // 14. Comprehensive tests for canonical payload hashing (Task 1)
  describe('14. Canonical payload hashing verification', () => {
    const basePayload = {
      startAt: '2026-10-22T14:00:00Z',
      customerName: 'Alice',
      customerPhone: '7045550100',
      customerEmail: 'alice@example.com',
      partySize: 1,
      guests: [
        {
          guestIndex: 1,
          services: [{ serviceId: 'svc-premium-100' }],
        },
      ],
      notes: 'No fragrance',
      acceptedTerms: true,
      clientPolicyVersion: 'tos-2026.10-v2',
    };

    it('1. Two payloads differing only in serviceId produce different hashes', () => {
      const payloadA = {
        ...basePayload,
        guests: [
          { guestIndex: 1, services: [{ serviceId: 'svc-premium-100' }] },
        ],
      };
      const payloadB = {
        ...basePayload,
        guests: [{ guestIndex: 1, services: [{ serviceId: 'svc-basic-10' }] }],
      };

      const hashA = policiesService.computePayloadHash(payloadA);
      const hashB = policiesService.computePayloadHash(payloadB);

      expect(hashA).not.toBe(hashB);
      expect(hashA).toMatch(/^[a-f0-9]{64}$/);
      expect(hashB).toMatch(/^[a-f0-9]{64}$/);
    });

    it('2. Two payloads differing in nested data produce different hashes', () => {
      const payloadA = {
        ...basePayload,
        guests: [{ guestIndex: 1, services: [{ serviceId: 'svc-1' }] }],
      };
      const payloadB = {
        ...basePayload,
        guests: [{ guestIndex: 2, services: [{ serviceId: 'svc-1' }] }],
      };

      const hashA = policiesService.computePayloadHash(payloadA);
      const hashB = policiesService.computePayloadHash(payloadB);

      expect(hashA).not.toBe(hashB);
    });

    it('3. Changing acceptedTerms or clientPolicyVersion produces different hashes', () => {
      const payloadTrue = { ...basePayload, acceptedTerms: true };
      const payloadFalse = { ...basePayload, acceptedTerms: false };
      const payloadDiffVer = {
        ...basePayload,
        clientPolicyVersion: 'tos-2027.01-v2',
      };

      const hashTrue = policiesService.computePayloadHash(payloadTrue);
      const hashFalse = policiesService.computePayloadHash(payloadFalse);
      const hashDiffVer = policiesService.computePayloadHash(payloadDiffVer);

      expect(hashTrue).not.toBe(hashFalse);
      expect(hashTrue).not.toBe(hashDiffVer);
    });

    it('4. Changing key order in object does not change the hash', () => {
      const payloadOriginal = {
        a: 'first',
        b: { x: 1, y: 2 },
        c: true,
      };
      const payloadScrambled = {
        c: true,
        a: 'first',
        b: { y: 2, x: 1 },
      };

      const hashOrig = policiesService.computePayloadHash(payloadOriginal);
      const hashScrambled =
        policiesService.computePayloadHash(payloadScrambled);

      expect(hashOrig).toBe(hashScrambled);
    });

    it('5. Changing array element order changes the hash (not silently sorted)', () => {
      const payloadArr1 = {
        items: ['apple', 'banana'],
      };
      const payloadArr2 = {
        items: ['banana', 'apple'],
      };

      const hashArr1 = policiesService.computePayloadHash(payloadArr1);
      const hashArr2 = policiesService.computePayloadHash(payloadArr2);

      expect(hashArr1).not.toBe(hashArr2);
    });

    it('6. Invalid or undefined values are explicitly rejected', () => {
      expect(() =>
        policiesService.computePayloadHash({
          name: 'Alice',
          badVal: undefined,
        }),
      ).toThrow(BadRequestException);

      expect(() =>
        policiesService.computePayloadHash({
          name: 'Alice',
          badNum: NaN,
        }),
      ).toThrow(BadRequestException);

      expect(() =>
        policiesService.computePayloadHash({
          name: 'Alice',
          badFn: () => {},
        }),
      ).toThrow(BadRequestException);

      expect(() =>
        policiesService.computePayloadHash(
          null as unknown as Record<string, unknown>,
        ),
      ).toThrow(BadRequestException);
      expect(() =>
        policiesService.computePayloadHash(
          'not an object' as unknown as Record<string, unknown>,
        ),
      ).toThrow(BadRequestException);
    });
  });
});
