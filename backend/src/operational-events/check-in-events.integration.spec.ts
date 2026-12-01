import { ConflictException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AppointmentSource, AppointmentStatus, Prisma } from '@prisma/client';
import { AppointmentsService } from '../appointments/appointments.service';
import { EventsService } from '../events/events.service';
import { KioskService } from '../kiosk/kiosk.service';
import { PoliciesService } from '../policies/policies.service';
import { CURRENT_TOS_VERSION } from '../policies/constants/policies.constant';
import { PrismaService } from '../prisma/prisma.service';
import { InProcessOperationalEventBus } from './in-process-operational-event-bus';
import { OPERATIONAL_EVENT_BUS } from './operational-event-bus';
import type { OperationalEvent } from './operational-events.types';
import { SseConnectionRegistry } from './sse-connection.registry';
import { OperationalEventsModule } from './operational-events.module';
import { AppModule } from '../app.module';
import { MODULE_METADATA } from '@nestjs/common/constants';

describe('Phase 2.3 — Check-in Event Integration', () => {
  let kioskService: KioskService;
  let appointmentsService: AppointmentsService;
  let eventBus: InProcessOperationalEventBus;
  let registry: SseConnectionRegistry;
  let emittedEvents: OperationalEvent[];
  let mockPrisma: any;

  beforeEach(async () => {
    emittedEvents = [];
    mockPrisma = {
      businessSettings: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'settings-1',
          timezone: 'America/New_York',
          globalServiceBufferMinutes: 10,
        }),
      },
      service: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      customer: {
        findUnique: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
      },
      appointment: {
        findUnique: jest.fn(),
        findFirst: jest.fn().mockResolvedValue(null),
        findMany: jest.fn().mockResolvedValue([]),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        update: jest.fn(),
        create: jest.fn(),
      },
      policyAgreement: {
        count: jest.fn().mockResolvedValue(1),
        create: jest.fn().mockResolvedValue({ id: 'pa-1' }),
      },
      $transaction: jest.fn((cb: (tx: any) => Promise<any>) => cb(mockPrisma)),
    };

    const moduleRef = await Test.createTestingModule({
      providers: [
        KioskService,
        AppointmentsService,
        PoliciesService,
        InProcessOperationalEventBus,
        {
          provide: OPERATIONAL_EVENT_BUS,
          useExisting: InProcessOperationalEventBus,
        },
        SseConnectionRegistry,
        { provide: PrismaService, useValue: mockPrisma },
        {
          provide: EventsService,
          useValue: {
            getActiveEvent: jest.fn().mockResolvedValue(null),
            evaluateCustomerCheckin: jest.fn().mockResolvedValue(null),
          },
        },
      ],
    }).compile();

    kioskService = moduleRef.get(KioskService);
    appointmentsService = moduleRef.get(AppointmentsService);
    eventBus = moduleRef.get(InProcessOperationalEventBus);
    registry = moduleRef.get(SseConnectionRegistry);

    eventBus.subscribe((ev) => emittedEvents.push(ev));
  });

  afterEach(() => {
    jest.useRealTimers();
    registry.onModuleDestroy();
    eventBus.onModuleDestroy();
  });

  describe('KioskService.checkInOnline', () => {
    it('emits exactly one CHECK_IN_COMPLETED (origin=KIOSK, no PII) strictly AFTER transaction commits', async () => {
      let eventsDuringTx = -1;
      mockPrisma.appointment.findUnique.mockResolvedValue({
        id: 'appt-online-1',
        status: 'CONFIRMED',
        source: 'ONLINE',
        customerId: 'cust-1',
        customerName: 'Secret Alice',
        customerPhone: '5559998888',
      });
      mockPrisma.$transaction.mockImplementation(
        async (cb: (tx: any) => Promise<any>) => {
          const res = await cb(mockPrisma);
          eventsDuringTx = emittedEvents.length;
          return res;
        },
      );

      const res = await kioskService.checkInOnline('appt-online-1', {});

      expect(eventsDuringTx).toBe(0);
      expect(res.status).toBe('CHECKED_IN');
      expect(emittedEvents).toHaveLength(1);
      const ev = emittedEvents[0];
      expect(ev.eventType).toBe('CHECK_IN_COMPLETED');
      if (ev.eventType === 'CHECK_IN_COMPLETED') {
        expect(ev.appointmentId).toBe('appt-online-1');
        expect(ev.origin).toBe('KIOSK');
        const serialized = JSON.stringify(ev);
        expect(serialized).not.toContain('Secret Alice');
        expect(serialized).not.toContain('5559998888');
      }
    });

    it('emits 0 events on idempotent replay or concurrent loser', async () => {
      mockPrisma.appointment.findUnique.mockResolvedValue({
        id: 'appt-replayed',
        status: 'CHECKED_IN',
        source: 'ONLINE',
        checkedInAt: new Date('2026-11-26T15:00:00.000Z'),
        customerName: 'Alice',
        customerId: 'cust-1',
      });
      await kioskService.checkInOnline('appt-replayed', {});
      expect(emittedEvents).toHaveLength(0);

      // Concurrent loser: updateMany returns count 0 and finds already CHECKED_IN
      mockPrisma.appointment.findUnique
        .mockResolvedValueOnce({
          id: 'appt-race',
          status: 'CONFIRMED',
          source: 'ONLINE',
          customerId: 'cust-1',
          customerName: 'Alice',
          customerPhone: '5559998888',
        })
        .mockResolvedValueOnce({
          id: 'appt-race',
          status: 'CHECKED_IN',
          source: 'ONLINE',
          checkedInAt: new Date('2026-11-26T15:00:00.000Z'),
          customerName: 'Alice',
          customerId: 'cust-1',
        });
      mockPrisma.appointment.updateMany.mockResolvedValue({ count: 0 });

      await kioskService.checkInOnline('appt-race', {});
      expect(emittedEvents).toHaveLength(0);
    });

    it('emits 0 events on rollback/P2002 and isolates post-commit eventBus error', async () => {
      mockPrisma.appointment.findUnique.mockResolvedValue({
        id: 'appt-err',
        status: 'CONFIRMED',
        source: 'ONLINE',
        customerId: 'cust-1',
        customerName: 'Alice',
        customerPhone: '5559998888',
      });
      mockPrisma.appointment.updateMany.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('Unique constraint', {
          code: 'P2002',
          clientVersion: '6.19.3',
        }),
      );

      await expect(kioskService.checkInOnline('appt-err', {})).rejects.toThrow(
        ConflictException,
      );
      expect(emittedEvents).toHaveLength(0);

      // Now succeed commit but make subscriber throw -> API still succeeds
      mockPrisma.appointment.updateMany.mockResolvedValue({ count: 1 });
      const goodReceived: OperationalEvent[] = [];
      eventBus.subscribe(() => {
        throw new Error('subscriber crash');
      });
      eventBus.subscribe((ev) => goodReceived.push(ev));

      const res = await kioskService.checkInOnline('appt-err', {});
      expect(res.status).toBe('CHECKED_IN');
      expect(goodReceived).toHaveLength(1);
    });
  });

  describe('KioskService.checkInWalkIn', () => {
    it('emits CHECK_IN_COMPLETED (origin=KIOSK) on new walk-in and 0 on idempotency replay', async () => {
      jest
        .spyOn((kioskService as any).policiesService, 'hasActiveTermsConsent')
        .mockResolvedValue(true);

      mockPrisma.customer.findUnique.mockResolvedValue({ id: 'cust-w1' });
      mockPrisma.appointment.create.mockResolvedValue({
        id: 'appt-walkin-1',
        status: 'CHECKED_IN',
        source: 'WALK_IN',
        checkedInAt: new Date('2026-11-26T16:00:00.000Z'),
        customerName: 'WalkIn Bob',
        customerId: 'cust-w1',
      });

      const res = await kioskService.checkInWalkIn({
        customerName: 'WalkIn Bob',
        customerPhone: '7045551234',
        acceptedTerms: true,
        clientPolicyVersion: CURRENT_TOS_VERSION,
        idempotencyKey: 'idem-walkin-1',
      });

      expect(res.id).toBe('appt-walkin-1');
      expect(emittedEvents).toHaveLength(1);
      expect(emittedEvents[0]).toMatchObject({
        eventType: 'CHECK_IN_COMPLETED',
        appointmentId: 'appt-walkin-1',
        origin: 'KIOSK',
      });

      // Replay with same idempotencyKey
      mockPrisma.appointment.findUnique.mockResolvedValue({
        id: 'appt-walkin-1',
        status: 'CHECKED_IN',
        source: 'WALK_IN',
        checkedInAt: new Date('2026-11-26T16:00:00.000Z'),
        customerName: 'WalkIn Bob',
        customerId: 'cust-w1',
        payloadHash: (kioskService as any).policiesService.computePayloadHash({
          customerName: 'WalkIn Bob',
          customerPhone: '7045551234',
          partySize: 1,
          notes: null,
          acceptedTerms: true,
          clientPolicyVersion: CURRENT_TOS_VERSION,
        }),
      });

      await kioskService.checkInWalkIn({
        customerName: 'WalkIn Bob',
        customerPhone: '7045551234',
        acceptedTerms: true,
        clientPolicyVersion: CURRENT_TOS_VERSION,
        idempotencyKey: 'idem-walkin-1',
      });
      expect(emittedEvents).toHaveLength(1);
    });
  });

  describe('AppointmentsService Admin flows & Business Timezone', () => {
    it('updateAppointmentStatus CONFIRMED -> CHECKED_IN sets checkedInAt & checkInBusinessDate (NY DST) and emits ADMIN event', async () => {
      // 2026-11-01T03:59:59.000Z = 2026-10-31 23:59:59 EDT (before midnight NY)
      jest.useFakeTimers().setSystemTime(new Date('2026-11-01T03:59:59.000Z'));

      mockPrisma.appointment.findUnique.mockResolvedValue({
        id: 'appt-status-1',
        status: AppointmentStatus.CONFIRMED,
        customerId: 'cust-1',
        customerName: 'Admin Guest',
        startAt: new Date('2026-11-01T03:00:00.000Z'),
        checkedInAt: null,
        checkInBusinessDate: null,
      });
      mockPrisma.appointment.update.mockImplementation(
        async ({ data }: { data: Record<string, unknown> }) => ({
          id: 'appt-status-1',
          customerName: 'Admin Guest',
          startAt: new Date('2026-11-01T03:00:00.000Z'),
          updatedAt: new Date(),
          ...data,
        }),
      );

      const updated = await appointmentsService.updateAppointmentStatus(
        'appt-status-1',
        AppointmentStatus.CHECKED_IN,
        'admin-1',
      );

      expect(updated.status).toBe(AppointmentStatus.CHECKED_IN);
      expect(updated.checkedInAt).toEqual(new Date('2026-11-01T03:59:59.000Z'));
      expect(updated.checkInBusinessDate).toBe('2026-10-31');
      expect(emittedEvents).toHaveLength(1);
      expect(emittedEvents[0]).toMatchObject({
        eventType: 'CHECK_IN_COMPLETED',
        appointmentId: 'appt-status-1',
        origin: 'ADMIN',
      });
    });

    it('updateAppointmentStatus CHECKED_IN -> CHECKED_IN does NOT overwrite checkedInAt and emits 0 events', async () => {
      const originalCheckedInAt = new Date('2026-11-01T02:00:00.000Z');
      mockPrisma.appointment.findUnique.mockResolvedValue({
        id: 'appt-status-2',
        status: AppointmentStatus.CHECKED_IN,
        customerId: 'cust-1',
        customerName: 'Already In',
        startAt: new Date('2026-11-01T02:00:00.000Z'),
        checkedInAt: originalCheckedInAt,
        checkInBusinessDate: '2026-10-31',
      });
      mockPrisma.appointment.update.mockResolvedValue({
        id: 'appt-status-2',
        status: AppointmentStatus.CHECKED_IN,
        checkedInAt: originalCheckedInAt,
        checkInBusinessDate: '2026-10-31',
      });

      await appointmentsService.updateAppointmentStatus(
        'appt-status-2',
        AppointmentStatus.CHECKED_IN,
      );

      expect(mockPrisma.appointment.update).toHaveBeenCalledWith({
        where: { id: 'appt-status-2' },
        data: { status: AppointmentStatus.CHECKED_IN },
      });
      expect(emittedEvents).toHaveLength(0);
    });

    it('createAdminWalkIn & createAppointment (CHECKED_IN) emit origin=ADMIN and map P2002 to ConflictException', async () => {
      jest.useFakeTimers().setSystemTime(new Date('2026-03-08T07:30:00.000Z')); // DST spring-forward day

      mockPrisma.customer.findUnique.mockResolvedValue({
        id: 'cust-admin-1',
        email: null,
      });
      mockPrisma.appointment.create.mockResolvedValue({
        id: 'appt-admin-walkin',
        customerName: 'Admin Walkin',
        customerPhone: '7045550000',
        status: 'CHECKED_IN',
        source: 'WALK_IN',
        checkedInAt: new Date('2026-03-08T07:30:00.000Z'),
        startAt: new Date('2026-03-08T07:30:00.000Z'),
        endAt: new Date('2026-03-08T07:45:00.000Z'),
        partySize: 1,
        guests: [{ services: [] }],
      });

      await appointmentsService.createAdminWalkIn({
        customerName: 'Admin Walkin',
        customerPhone: '7045550000',
      });

      expect(emittedEvents).toHaveLength(1);
      expect(emittedEvents[0]).toMatchObject({
        eventType: 'CHECK_IN_COMPLETED',
        appointmentId: 'appt-admin-walkin',
        origin: 'ADMIN',
      });

      // P2002 on createAppointment with CHECKED_IN -> ConflictException & 0 events
      mockPrisma.appointment.create.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('Unique constraint', {
          code: 'P2002',
          clientVersion: '6.19.3',
        }),
      );
      await expect(
        appointmentsService.createAdminAppointment({
          customerName: 'Dup Customer',
          customerPhone: '7045550000',
          startAt: '2026-03-08T14:00:00.000Z',
          status: AppointmentStatus.CHECKED_IN,
          source: AppointmentSource.WALK_IN,
        }),
      ).rejects.toThrow(ConflictException);
      expect(emittedEvents).toHaveLength(1);
    });

    it('broadcasts CHECK_IN_COMPLETED through SseConnectionRegistry without PII', () => {
      const conn = registry.register({
        adminUserId: 'admin-1',
        sessionId: 'sess-1',
      });
      const frames: unknown[] = [];
      const sub = conn.stream$.subscribe((msg) => frames.push(msg));

      eventBus.publish({
        eventId: 'checkin:appt-sse-1:2026-11-26T00:00:00.000Z',
        eventType: 'CHECK_IN_COMPLETED',
        occurredAt: '2026-11-26T00:00:00.000Z',
        appointmentId: 'appt-sse-1',
        origin: 'KIOSK',
      });

      expect(frames).toHaveLength(2); // connected + CHECK_IN_COMPLETED
      expect(frames[1]).toEqual({
        id: 'checkin:appt-sse-1:2026-11-26T00:00:00.000Z',
        type: 'CHECK_IN_COMPLETED',
        data: {
          eventId: 'checkin:appt-sse-1:2026-11-26T00:00:00.000Z',
          eventType: 'CHECK_IN_COMPLETED',
          occurredAt: '2026-11-26T00:00:00.000Z',
          appointmentId: 'appt-sse-1',
          origin: 'KIOSK',
        },
      });
      sub.unsubscribe();
    });
  });

  describe('Phase 2.3.2 — F-02 Mandatory OPERATIONAL_EVENT_BUS DI', () => {
    it('fails DI compilation when KioskService is created without OPERATIONAL_EVENT_BUS', async () => {
      await expect(
        Test.createTestingModule({
          providers: [
            KioskService,
            PoliciesService,
            { provide: PrismaService, useValue: mockPrisma },
            { provide: AppointmentsService, useValue: {} },
            {
              provide: EventsService,
              useValue: {
                getActiveEvent: jest.fn(),
                evaluateCustomerCheckin: jest.fn(),
              },
            },
          ],
        }).compile(),
      ).rejects.toThrow();
    });

    it('fails DI compilation when AppointmentsService is created without OPERATIONAL_EVENT_BUS', async () => {
      await expect(
        Test.createTestingModule({
          providers: [
            AppointmentsService,
            PoliciesService,
            { provide: PrismaService, useValue: mockPrisma },
          ],
        }).compile(),
      ).rejects.toThrow();
    });

    it('verifies AppModule imports OperationalEventsModule and exports OPERATIONAL_EVENT_BUS', () => {
      const appImports = Reflect.getMetadata(
        MODULE_METADATA.IMPORTS,
        AppModule,
      ) as unknown[];
      expect(appImports).toContain(OperationalEventsModule);

      const opExports = Reflect.getMetadata(
        MODULE_METADATA.EXPORTS,
        OperationalEventsModule,
      ) as unknown[];
      expect(opExports).toContain(OPERATIONAL_EVENT_BUS);
      expect(opExports).toContain(SseConnectionRegistry);
    });
  });

  describe('Phase 2.3.2 — F-03 Timestamp Integrity on updateAppointmentStatus', () => {
    it('does NOT reuse stale checkedInAt or stale checkInBusinessDate when transitioning CONFIRMED -> CHECKED_IN', async () => {
      const now = new Date('2026-11-26T18:00:00.000Z'); // 13:00 EST on 2026-11-26
      jest.useFakeTimers().setSystemTime(now);

      const staleCheckedInAt = new Date('2026-10-01T12:00:00.000Z');
      mockPrisma.appointment.findUnique.mockResolvedValue({
        id: 'appt-stale-1',
        status: AppointmentStatus.CONFIRMED,
        customerId: 'cust-1',
        customerName: 'Stale Guest',
        startAt: new Date('2026-11-26T17:00:00.000Z'),
        checkedInAt: staleCheckedInAt,
        checkInBusinessDate: '2026-10-01',
      });
      mockPrisma.appointment.update.mockImplementation(
        async ({ data }: { data: Record<string, unknown> }) => ({
          id: 'appt-stale-1',
          customerName: 'Stale Guest',
          startAt: new Date('2026-11-26T17:00:00.000Z'),
          updatedAt: now,
          ...data,
        }),
      );

      const updated = await appointmentsService.updateAppointmentStatus(
        'appt-stale-1',
        AppointmentStatus.CHECKED_IN,
        'admin-1',
      );

      expect(updated.checkedInAt).toEqual(now);
      expect(updated.checkedInAt).not.toEqual(staleCheckedInAt);
      expect(updated.checkInBusinessDate).toBe('2026-11-26');
      expect(emittedEvents).toHaveLength(1);
      expect(emittedEvents[0]).toMatchObject({
        eventId: `checkin:appt-stale-1:${now.toISOString()}`,
        occurredAt: now.toISOString(),
        appointmentId: 'appt-stale-1',
        origin: 'ADMIN',
      });
    });

    it('falls back to America/New_York when businessSettings is null and emits 0 events on TX failure', async () => {
      // 2026-11-26T04:30:00.000Z = 2026-11-25 23:30:00 EST (previous NY day)
      const now = new Date('2026-11-26T04:30:00.000Z');
      jest.useFakeTimers().setSystemTime(now);
      mockPrisma.businessSettings.findFirst.mockResolvedValueOnce(null);

      mockPrisma.appointment.findUnique.mockResolvedValue({
        id: 'appt-fallback-1',
        status: AppointmentStatus.CONFIRMED,
        customerId: 'cust-1',
        customerName: 'Fallback Guest',
        startAt: new Date('2026-11-26T04:00:00.000Z'),
        checkedInAt: null,
        checkInBusinessDate: null,
      });
      mockPrisma.appointment.update.mockImplementation(
        async ({ data }: { data: Record<string, unknown> }) => ({
          id: 'appt-fallback-1',
          customerName: 'Fallback Guest',
          startAt: new Date('2026-11-26T04:00:00.000Z'),
          updatedAt: now,
          ...data,
        }),
      );

      const updated = await appointmentsService.updateAppointmentStatus(
        'appt-fallback-1',
        AppointmentStatus.CHECKED_IN,
      );
      expect(updated.checkInBusinessDate).toBe('2026-11-25');
      expect(emittedEvents).toHaveLength(1);

      // Now simulate transaction failure -> 0 new events
      mockPrisma.appointment.update.mockRejectedValueOnce(
        new Error('DB write error'),
      );
      await expect(
        appointmentsService.updateAppointmentStatus(
          'appt-fallback-1',
          AppointmentStatus.CHECKED_IN,
        ),
      ).rejects.toThrow('DB write error');
      expect(emittedEvents).toHaveLength(1);
    });
  });
});
