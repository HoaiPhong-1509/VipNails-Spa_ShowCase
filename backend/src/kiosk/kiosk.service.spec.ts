import { Test, TestingModule } from '@nestjs/testing';
import { KioskService } from './kiosk.service';
import { PrismaService } from '../prisma/prisma.service';
import { AppointmentsService } from '../appointments/appointments.service';
import { EventsService } from '../events/events.service';
import { PoliciesService } from '../policies/policies.service';
import {
  AgreementSource,
  CURRENT_TOS_VERSION,
} from '../policies/constants/policies.constant';
import {
  UnauthorizedException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { Prisma, PolicyAgreement } from '@prisma/client';
import * as argon2 from 'argon2';

describe('KioskService', () => {
  let service: KioskService;
  let policiesService: PoliciesService;
  let recordAgreementSpy: jest.SpyInstance;
  type MockPrismaService = {
    kioskSetupCode: {
      create: jest.Mock;
      findMany: jest.Mock;
      update: jest.Mock;
      updateMany: jest.Mock;
    };
    kioskDevice: {
      findUnique: jest.Mock;
      create: jest.Mock;
      update: jest.Mock;
      findMany: jest.Mock;
    };
    kioskSession: {
      create: jest.Mock;
      findUnique: jest.Mock;
      updateMany: jest.Mock;
    };
    appointment: {
      findUnique: jest.Mock;
      update: jest.Mock;
      updateMany: jest.Mock;
      create: jest.Mock;
      findFirst: jest.Mock;
      findMany: jest.Mock;
    };
    customer: {
      findUnique: jest.Mock;
      findFirst: jest.Mock;
      create: jest.Mock;
    };
    policyAgreement: { count: jest.Mock; create: jest.Mock };
    businessSettings: { findFirst: jest.Mock };
    $transaction: jest.Mock;
  };
  let prisma: MockPrismaService;
  let appointmentsService: { prepareGuestData: jest.Mock };

  beforeEach(async () => {
    prisma = {
      kioskSetupCode: {
        create: jest.fn(),
        findMany: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      kioskDevice: {
        findUnique: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        findMany: jest.fn(),
      },
      kioskSession: {
        create: jest.fn(),
        findUnique: jest.fn(),
        updateMany: jest.fn(),
      },
      appointment: {
        findUnique: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        create: jest.fn(),
        findFirst: jest.fn(),
        findMany: jest.fn(),
      },
      customer: {
        findUnique: jest.fn(),
        findFirst: jest.fn(),
        create: jest.fn(),
      },
      policyAgreement: {
        count: jest.fn().mockResolvedValue(1),
        create: jest.fn().mockResolvedValue({ id: 'pa-1' }),
      },
      businessSettings: {
        findFirst: jest.fn().mockResolvedValue({
          timezone: 'America/New_York',
          globalServiceBufferMinutes: 10,
        }),
      },
      $transaction: jest.fn(<T>(callback: (tx: PrismaService) => Promise<T>) =>
        callback(prisma as unknown as PrismaService),
      ),
    } as MockPrismaService;

    appointmentsService = {
      prepareGuestData: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        KioskService,
        PoliciesService,
        { provide: PrismaService, useValue: prisma },
        { provide: AppointmentsService, useValue: appointmentsService },
        {
          provide: EventsService,
          useValue: {
            evaluateCustomerCheckin: jest
              .fn()
              .mockResolvedValue({ hasEvent: false }),
            getActiveEvent: jest.fn().mockResolvedValue(null),
          },
        },
      ],
    }).compile();

    service = module.get<KioskService>(KioskService);
    policiesService = module.get<PoliciesService>(PoliciesService);
    recordAgreementSpy = jest
      .spyOn(policiesService, 'recordAgreement')
      .mockResolvedValue({ id: 'pa-1' } as unknown as PolicyAgreement);
  });

  describe('Setup Code Generation (CSPRNG Security)', () => {
    it('generates a cryptographically secure 6-digit code without Math.random', async () => {
      const mathRandomSpy = jest.spyOn(Math, 'random');
      prisma.kioskSetupCode.create.mockResolvedValue({ id: 'code-1' });

      const beforeTime = Date.now();
      const code = await service.generateSetupCode();
      const afterTime = Date.now();

      // 1. Verify exact 6 digits format
      expect(code).toMatch(/^\d{6}$/);
      const numericCode = Number(code);
      expect(numericCode).toBeGreaterThanOrEqual(100000);
      expect(numericCode).toBeLessThan(1000000);

      // 2. Verify Math.random was NOT invoked (CSPRNG used)
      expect(mathRandomSpy).not.toHaveBeenCalled();
      mathRandomSpy.mockRestore();

      // 3. Verify Argon2id hash is saved in database rather than plain text
      expect(prisma.kioskSetupCode.create).toHaveBeenCalledTimes(1);
      const callData = prisma.kioskSetupCode.create.mock.calls[0][0].data;
      expect(callData).toHaveProperty('codeHash');
      expect(callData).not.toHaveProperty('code'); // Plain code must NOT be stored
      expect(typeof callData.codeHash).toBe('string');
      expect(callData.codeHash).toMatch(/^\$argon2id\$/); // Must be Argon2id hash

      // 4. Verify hash matches the returned code
      const isHashValid = await argon2.verify(callData.codeHash, code);
      expect(isHashValid).toBe(true);

      // 5. Verify 15-minute expiration window
      expect(callData.expiresAt).toBeInstanceOf(Date);
      const expiresMs = callData.expiresAt.getTime();
      const expectedMinMs = beforeTime + 15 * 60 * 1000;
      const expectedMaxMs = afterTime + 15 * 60 * 1000;
      expect(expiresMs).toBeGreaterThanOrEqual(expectedMinMs);
      expect(expiresMs).toBeLessThanOrEqual(expectedMaxMs);
    });
  });

  describe('Enrollment', () => {
    it('valid setup code -> enroll and invalidates code atomically', async () => {
      const code = '123456';
      const hash = await argon2.hash(code);
      prisma.kioskSetupCode.findMany.mockResolvedValue([
        { id: 'code1', codeHash: hash },
      ]);
      prisma.kioskSetupCode.updateMany.mockResolvedValue({ count: 1 });
      prisma.kioskDevice.create.mockResolvedValue({ id: 'dev1' });
      prisma.kioskSession.create.mockResolvedValue({});

      const result = await service.enrollKiosk(code, 'iPad Front');

      expect(result).toHaveProperty('sessionToken');
      expect(result).toHaveProperty('deviceId', 'dev1');
      expect(prisma.kioskSetupCode.updateMany).toHaveBeenCalledWith({
        where: {
          id: 'code1',
          usedAt: null,
          expiresAt: { gt: expect.any(Date) as unknown as Date },
        },
        data: { usedAt: expect.any(Date) as unknown as Date },
      });
      expect(prisma.kioskDevice.create).toHaveBeenCalledWith({
        data: { name: 'iPad Front' },
      });
    });

    it('concurrent race condition where code was consumed before atomic update (count === 0) -> rejects and creates no device', async () => {
      const code = '123456';
      const hash = await argon2.hash(code);
      prisma.kioskSetupCode.findMany.mockResolvedValue([
        { id: 'code1', codeHash: hash },
      ]);
      // Simulating concurrent winner already set usedAt -> updateMany affects 0 rows
      prisma.kioskSetupCode.updateMany.mockResolvedValue({ count: 0 });

      await expect(service.enrollKiosk(code, 'iPad Concurrent 2')).rejects.toThrow(
        UnauthorizedException,
      );
      // Critical: device and session MUST NOT be created if consumption failed
      expect(prisma.kioskDevice.create).not.toHaveBeenCalled();
      expect(prisma.kioskSession.create).not.toHaveBeenCalled();
    });

    it('invalid setup code -> reject', async () => {
      prisma.kioskSetupCode.findMany.mockResolvedValue([
        { id: 'code1', codeHash: await argon2.hash('111111') },
      ]);
      await expect(service.enrollKiosk('222222', 'iPad Front')).rejects.toThrow(
        UnauthorizedException,
      );
    });

    it('expired setup code -> reject with UnauthorizedException', async () => {
      // When code is expired, findMany filters out records (where: { expiresAt: { gt: new Date() } })
      prisma.kioskSetupCode.findMany.mockResolvedValue([]);
      await expect(service.enrollKiosk('123456', 'iPad Front')).rejects.toThrow(
        UnauthorizedException,
      );
    });

    it('already used setup code -> reject with UnauthorizedException', async () => {
      // When code was already used, findMany filters out records (where: { usedAt: null })
      prisma.kioskSetupCode.findMany.mockResolvedValue([]);
      await expect(service.enrollKiosk('123456', 'iPad Front')).rejects.toThrow(
        UnauthorizedException,
      );
    });
  });

  describe('Authentication', () => {
    it('active kiosk -> authenticate', async () => {
      const session = {
        deviceId: 'dev1',
        revokedAt: null,
        expiresAt: new Date(Date.now() + 100000),
        device: { id: 'dev1', status: 'ACTIVE' },
      };
      prisma.kioskSession.findUnique.mockResolvedValue(session);
      prisma.kioskDevice.update.mockResolvedValue({});

      const device = await service.validateSession('token');
      expect(device).toEqual(session.device);
      expect(prisma.kioskDevice.update).toHaveBeenCalled();
    });

    it('revoked kiosk -> reject', async () => {
      const session = {
        deviceId: 'dev1',
        revokedAt: null,
        expiresAt: new Date(Date.now() + 100000),
        device: { id: 'dev1', status: 'REVOKED' }, // device revoked
      };
      prisma.kioskSession.findUnique.mockResolvedValue(session);

      const device = await service.validateSession('token');
      expect(device).toBeNull();
    });
  });

  describe('Online Check-in', () => {
    it('CONFIRMED -> CHECKED_IN', async () => {
      prisma.appointment.findUnique
        .mockResolvedValueOnce({
          id: 'app1',
          status: 'CONFIRMED',
          customerId: 'cust-1',
          customerName: 'Jane Doe',
        })
        .mockResolvedValueOnce({
          id: 'app1',
          status: 'CHECKED_IN',
          customerId: 'cust-1',
          customerName: 'Jane Doe',
        });

      const result = await service.checkInOnline('app1');
      expect(prisma.appointment.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'app1', status: 'CONFIRMED' },
          data: expect.objectContaining({
            status: 'CHECKED_IN',
            checkInBusinessDate: expect.any(String) as unknown as string,
          }) as unknown as object,
        }),
      );
      expect(result.status).toBe('CHECKED_IN');
    });

    it('sanitizes PII and sensitive fields on successful check-in', async () => {
      prisma.appointment.findUnique
        .mockResolvedValueOnce({
          id: 'app1',
          status: 'CONFIRMED',
          customerId: 'cust-123',
          customerPhone: '+17045551234',
          customerName: 'Jane Doe',
        })
        .mockResolvedValueOnce({
          id: 'app1',
          status: 'CHECKED_IN',
          source: 'ONLINE',
          checkedInAt: new Date(),
          customerName: 'Jane Doe',
          customerId: 'cust-123',
          customerPhone: '+17045551234',
          notes: 'Private customer note',
          internalNotes: 'VIP customer preference',
          customer: {
            id: 'cust-123',
            email: 'jane@example.com',
            normalizedPhone: '+17045551234',
          },
        });

      const result = await service.checkInOnline('app1');
      expect(result.id).toBe('app1');
      expect(result.status).toBe('CHECKED_IN');
      expect(result.customerName).toBe('Jane Doe');
      // Verify PII and internal fields are completely excluded
      expect((result as Record<string, unknown>).customer).toBeUndefined();
      expect((result as Record<string, unknown>).customerPhone).toBeUndefined();
      expect((result as Record<string, unknown>).notes).toBeUndefined();
      expect((result as Record<string, unknown>).internalNotes).toBeUndefined();
    });

    it('sanitizes PII on idempotent retry when appointment is already CHECKED_IN', async () => {
      prisma.appointment.findUnique.mockResolvedValue({
        id: 'app2',
        status: 'CHECKED_IN',
        source: 'ONLINE',
        checkedInAt: new Date(),
        customerName: 'John Smith',
        customerId: 'cust-456',
        customerPhone: '+17045559876',
        notes: 'Secret note',
        internalNotes: 'Internal staff note',
      });

      const result = await service.checkInOnline('app2');
      expect(result.id).toBe('app2');
      expect(result.status).toBe('CHECKED_IN');
      expect(result.customerName).toBe('John Smith');
      // Verify PII is excluded on retry
      expect((result as Record<string, unknown>).customerPhone).toBeUndefined();
      expect((result as Record<string, unknown>).notes).toBeUndefined();
      expect((result as Record<string, unknown>).internalNotes).toBeUndefined();
    });

    it('PENDING -> reject', async () => {
      prisma.appointment.findUnique.mockResolvedValue({
        id: 'app1',
        status: 'PENDING',
      });
      await expect(service.checkInOnline('app1')).rejects.toThrow(
        BadRequestException,
      );
    });

    it('concurrent race on same appointment: losing request sees updateMany count=0, returns existing CHECKED_IN idempotently without duplicate consent', async () => {
      // First findUnique confirms CONFIRMED status
      prisma.appointment.findUnique
        .mockResolvedValueOnce({
          id: 'app-concurrent-race',
          status: 'CONFIRMED',
          customerId: 'cust-1',
          customerName: 'Concurrent Customer',
        })
        // Second findUnique (inside updateResult.count === 0 branch) reads already CHECKED_IN
        .mockResolvedValueOnce({
          id: 'app-concurrent-race',
          status: 'CHECKED_IN',
          source: 'ONLINE',
          checkedInAt: new Date(),
          customerName: 'Concurrent Customer',
          customerId: 'cust-1',
        });

      // updateMany fails to update because another concurrent request already transitioned it
      prisma.appointment.updateMany.mockResolvedValueOnce({ count: 0 });

      const result = await service.checkInOnline('app-concurrent-race');
      expect(result.id).toBe('app-concurrent-race');
      expect(result.status).toBe('CHECKED_IN');
      expect(result.customerName).toBe('Concurrent Customer');
      // Verify loser does NOT record duplicate consent
      expect(recordAgreementSpy).not.toHaveBeenCalled();
    });

    it('blocks second appointment check-in for same customer on same business date (application gate)', async () => {
      prisma.appointment.findUnique.mockResolvedValue({
        id: 'app-second-today',
        status: 'CONFIRMED',
        customerId: 'cust-multi-appt',
        customerName: 'Repeat Customer',
      });

      // Customer already checked in today on app-first-today
      prisma.appointment.findFirst.mockResolvedValueOnce({
        id: 'app-first-today',
        customerId: 'cust-multi-appt',
        status: 'CHECKED_IN',
        checkInBusinessDate: '2026-10-23',
      });

      await expect(service.checkInOnline('app-second-today')).rejects.toThrow(
        ConflictException,
      );

      expect(prisma.appointment.updateMany).not.toHaveBeenCalled();
    });

    it('catches P2002 unique constraint violation on (customerId, checkInBusinessDate) and throws ConflictException', async () => {
      prisma.appointment.findUnique.mockResolvedValue({
        id: 'app-race-p2002',
        status: 'CONFIRMED',
        customerId: 'cust-p2002',
        customerName: 'Race Customer',
      });

      // Simulate database unique index collision on (customerId, checkInBusinessDate)
      const p2002Error = new Prisma.PrismaClientKnownRequestError(
        'Unique constraint failed on the fields: (`customerId`,`checkInBusinessDate`)',
        {
          code: 'P2002',
          clientVersion: '6.19.3',
        },
      );
      prisma.appointment.updateMany.mockRejectedValueOnce(p2002Error);

      await expect(service.checkInOnline('app-race-p2002')).rejects.toThrow(
        ConflictException,
      );
    });
  });

  describe('Walk-in Check-in', () => {
    it('creates walk-in and returns sanitized data omitting private fields', async () => {
      prisma.customer.findUnique.mockResolvedValue({
        id: 'cust-walkin',
        normalizedPhone: '+17045550199',
      });
      prisma.appointment.findFirst.mockResolvedValue(null);
      prisma.appointment.findMany.mockResolvedValue([]);
      prisma.appointment.create.mockResolvedValue({
        id: 'appt-walkin',
        status: 'CHECKED_IN',
        source: 'WALK_IN',
        checkedInAt: new Date(),
        customerName: 'Sam Walkin',
        customerId: 'cust-walkin',
      });

      const result = await service.checkInWalkIn({
        customerName: 'Sam Walkin',
        customerPhone: '(704) 555-0199',
        acceptedTerms: true,
        clientPolicyVersion: CURRENT_TOS_VERSION,
      });

      expect(result.id).toBe('appt-walkin');
      expect(result.status).toBe('CHECKED_IN');
      expect(result.customerName).toBe('Sam Walkin');
      expect((result as Record<string, unknown>).customerPhone).toBeUndefined();
      expect((result as Record<string, unknown>).notes).toBeUndefined();
      expect((result as Record<string, unknown>).customer).toBeUndefined();
    });

    it('matches an appointment on the current business date and records consent for it', async () => {
      const todayAppt = {
        id: 'appt-today-match',
        status: 'CONFIRMED',
        customerId: 'cust-walkin',
        customerPhone: '+17045550199',
        customerName: 'Sam Walkin',
        startAt: new Date(),
      };

      prisma.customer.findUnique.mockResolvedValue({
        id: 'cust-walkin',
        normalizedPhone: '+17045550199',
      });
      prisma.appointment.findFirst.mockResolvedValue(null);
      prisma.appointment.findMany.mockResolvedValue([todayAppt]);
      prisma.appointment.update.mockResolvedValue({
        id: 'appt-today-match',
        status: 'CHECKED_IN',
        source: 'ONLINE',
        checkedInAt: new Date(),
        customerName: 'Sam Walkin',
        customerId: 'cust-walkin',
      });
      jest
        .spyOn(policiesService, 'hasActiveTermsConsent')
        .mockResolvedValue(false);

      const result = await service.checkInWalkIn({
        customerName: 'Sam Walkin',
        customerPhone: '(704) 555-0199',
        acceptedTerms: true,
        clientPolicyVersion: CURRENT_TOS_VERSION,
      });

      expect(result.id).toBe('appt-today-match');
      expect(result.status).toBe('CHECKED_IN');
      const updateCall = (
        prisma.appointment.update.mock.calls as [
          [{ where: { id: string }; data: { status: string } }],
        ]
      )[0][0];
      expect(updateCall.where).toEqual({ id: 'appt-today-match' });
      expect(updateCall.data.status).toBe('CHECKED_IN');
      // Verify consent evidence references the exact same appointment
      expect(recordAgreementSpy).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          appointmentId: 'appt-today-match',
          customerId: 'cust-walkin',
          source: AgreementSource.KIOSK_WALKIN,
        }),
      );
    });

    it('matches an appointment on the current business date and skips duplicate consent if customer already has active consent', async () => {
      const todayAppt = {
        id: 'appt-today-match-2',
        status: 'CONFIRMED',
        customerId: 'cust-walkin',
        customerPhone: '+17045550199',
        customerName: 'Sam Walkin',
        startAt: new Date(),
      };

      prisma.customer.findUnique.mockResolvedValue({
        id: 'cust-walkin',
        normalizedPhone: '+17045550199',
      });
      prisma.appointment.findFirst.mockResolvedValue(null);
      prisma.appointment.findMany.mockResolvedValue([todayAppt]);
      prisma.appointment.update.mockResolvedValue({
        id: 'appt-today-match-2',
        status: 'CHECKED_IN',
        source: 'ONLINE',
        checkedInAt: new Date(),
        customerName: 'Sam Walkin',
        customerId: 'cust-walkin',
      });
      jest
        .spyOn(policiesService, 'hasActiveTermsConsent')
        .mockResolvedValue(true);
      (policiesService.recordAgreement as jest.Mock).mockClear();

      const result = await service.checkInWalkIn({
        customerName: 'Sam Walkin',
        customerPhone: '(704) 555-0199',
        acceptedTerms: true,
        clientPolicyVersion: CURRENT_TOS_VERSION,
      });

      expect(result.id).toBe('appt-today-match-2');
      expect(result.status).toBe('CHECKED_IN');
      expect(recordAgreementSpy).not.toHaveBeenCalled();
    });

    it('does not select or check in an appointment scheduled for tomorrow (creates new walk-in instead)', async () => {
      prisma.customer.findUnique.mockResolvedValue({
        id: 'cust-walkin',
        normalizedPhone: '+17045550199',
      });
      prisma.appointment.findFirst.mockResolvedValue(null);
      // Because the query constrains startAt to [startUtc, endUtc), findMany returns empty for tomorrow's appointment
      prisma.appointment.findMany.mockResolvedValue([]);
      prisma.appointment.create.mockResolvedValue({
        id: 'new-walkin-fallback',
        status: 'CHECKED_IN',
        source: 'WALK_IN',
        checkedInAt: new Date(),
        customerName: 'Sam Walkin',
        customerId: 'cust-walkin',
      });

      const result = await service.checkInWalkIn({
        customerName: 'Sam Walkin',
        customerPhone: '(704) 555-0199',
        acceptedTerms: true,
        clientPolicyVersion: CURRENT_TOS_VERSION,
      });

      // Verify Prisma query was constrained by startAt boundaries
      expect(prisma.appointment.findMany).toHaveBeenCalled();
      const findManyCall = prisma.appointment.findMany.mock.calls[0] as [
        { where: { startAt: { gte: Date; lt: Date } } },
      ];
      expect(findManyCall[0].where.startAt.gte).toBeInstanceOf(Date);
      expect(findManyCall[0].where.startAt.lt).toBeInstanceOf(Date);
      // Tomorrow's appointment is NOT updated
      expect(prisma.appointment.update).not.toHaveBeenCalled();
      // Instead, a new walk-in appointment is created for today
      expect(result.id).toBe('new-walkin-fallback');
      expect(prisma.appointment.create).toHaveBeenCalled();
    });

    it('does not select a past appointment from yesterday', async () => {
      prisma.customer.findUnique.mockResolvedValue({
        id: 'cust-walkin',
        normalizedPhone: '+17045550199',
      });
      prisma.appointment.findFirst.mockResolvedValue(null);
      prisma.appointment.findMany.mockResolvedValue([]);
      prisma.appointment.create.mockResolvedValue({
        id: 'new-walkin-for-today',
        status: 'CHECKED_IN',
        source: 'WALK_IN',
        checkedInAt: new Date(),
        customerName: 'Sam Walkin',
        customerId: 'cust-walkin',
      });

      const result = await service.checkInWalkIn({
        customerName: 'Sam Walkin',
        customerPhone: '(704) 555-0199',
        acceptedTerms: true,
        clientPolicyVersion: CURRENT_TOS_VERSION,
      });

      expect(prisma.appointment.update).not.toHaveBeenCalled();
      expect(result.id).toBe('new-walkin-for-today');
    });

    it('enforces that acceptedTerms must be true before matching or checking in', async () => {
      await expect(
        service.checkInWalkIn({
          customerName: 'Sam Walkin',
          customerPhone: '(704) 555-0199',
          acceptedTerms: false,
        }),
      ).rejects.toThrow(BadRequestException);

      // Verify no DB queries ran
      expect(prisma.appointment.findMany).not.toHaveBeenCalled();
      expect(prisma.appointment.update).not.toHaveBeenCalled();
    });
  });

  describe('Customer Lookup', () => {
    it('returns hasActiveConsent: true for returning customer who agreed to active policy version', async () => {
      prisma.customer.findFirst.mockResolvedValue({
        id: 'cust-1',
        firstName: 'Jane',
        lastName: 'Doe',
        appointments: [],
      });
      jest
        .spyOn(policiesService, 'hasActiveTermsConsent')
        .mockResolvedValue(true);

      const result = await service.lookupCustomer('(704) 555-0199');
      expect(result).toEqual({
        isExisting: true,
        customerName: 'Jane Doe',
        hasActiveConsent: true,
      });
    });

    it('returns hasActiveConsent: false for returning customer needing new policy version', async () => {
      prisma.customer.findFirst.mockResolvedValue({
        id: 'cust-1',
        firstName: 'Jane',
        lastName: 'Doe',
        appointments: [],
      });
      jest
        .spyOn(policiesService, 'hasActiveTermsConsent')
        .mockResolvedValue(false);

      const result = await service.lookupCustomer('(704) 555-0199');
      expect(result).toEqual({
        isExisting: true,
        customerName: 'Jane Doe',
        hasActiveConsent: false,
      });
    });

    it('returns hasActiveConsent: false for unknown customer', async () => {
      prisma.customer.findFirst.mockResolvedValue(null);
      prisma.appointment.findMany.mockResolvedValue([]);

      const result = await service.lookupCustomer('(704) 555-9999');
      expect(result).toEqual({
        isExisting: false,
        customerName: null,
        hasActiveConsent: false,
      });
    });
  });
});
