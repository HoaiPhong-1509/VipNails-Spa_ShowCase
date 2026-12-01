import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { PublicController } from './public.controller';
import { PublicService } from './public.service';
import { AppointmentsService } from '../appointments/appointments.service';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { APP_GUARD, Reflector } from '@nestjs/core';
import { CreateAppointmentDto } from '../appointments/dto/create-appointment.dto';
import { GetAvailabilityDto } from '../appointments/dto/get-availability.dto';
import request from 'supertest';
import type { Server } from 'http';
import type { Request } from 'express';

describe('PublicController', () => {
  let controller: PublicController;
  let publicService: {
    getBusinessInfo: jest.Mock;
    getServices: jest.Mock;
  };
  let appointmentsService: {
    getAvailability: jest.Mock;
    createAppointment: jest.Mock;
  };
  let reflector: Reflector;

  beforeEach(async () => {
    publicService = {
      getBusinessInfo: jest.fn().mockResolvedValue({ name: 'VIP Nails & Spa' }),
      getServices: jest
        .fn()
        .mockResolvedValue([{ id: 'svc-1', name: 'Manicure' }]),
    };

    appointmentsService = {
      getAvailability: jest.fn().mockResolvedValue({ availableSlots: [] }),
      createAppointment: jest
        .fn()
        .mockResolvedValue({ id: 'appt-1', status: 'CONFIRMED' }),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [PublicController],
      providers: [
        { provide: PublicService, useValue: publicService },
        { provide: AppointmentsService, useValue: appointmentsService },
        Reflector,
      ],
    })
      .overrideGuard(ThrottlerGuard)
      .useValue({ canActivate: () => true })
      .compile();

    controller = module.get<PublicController>(PublicController);
    reflector = module.get<Reflector>(Reflector);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  describe('Route delegation', () => {
    it('getBusinessInfo delegates to publicService', async () => {
      const result = await controller.getBusinessInfo();
      expect(publicService.getBusinessInfo).toHaveBeenCalled();
      expect(result).toEqual({ name: 'VIP Nails & Spa' });
    });

    it('getServices delegates to publicService', async () => {
      const result = await controller.getServices();
      expect(publicService.getServices).toHaveBeenCalled();
      expect(result).toEqual([{ id: 'svc-1', name: 'Manicure' }]);
    });

    it('getAvailability delegates to appointmentsService with dto', async () => {
      const dto: GetAvailabilityDto = {
        date: '2026-10-25',
        partySize: 1,
        guests: [{ guestIndex: 1, services: [{ serviceId: 'svc-1' }] }],
      };
      const result = await controller.getAvailability(dto);
      expect(appointmentsService.getAvailability).toHaveBeenCalledWith(dto);
      expect(result).toEqual({ availableSlots: [] });
    });

    it('createAppointment delegates to appointmentsService with dto', async () => {
      const dto: CreateAppointmentDto = {
        idempotencyKey: '00000000-0000-0000-0000-000000000001',
        customerName: 'Alice',
        customerPhone: '(704) 555-0100',
        partySize: 1,
        guests: [{ guestIndex: 1, services: [{ serviceId: 'svc-1' }] }],
        startAt: '2026-10-25T10:00:00.000Z',
        acceptedTerms: true,
        clientPolicyVersion: 'tos-2026.10-v2',
      };
      const mockReq = {
        ip: '127.0.0.1',
        headers: { 'user-agent': 'test-agent' },
        get: jest.fn().mockReturnValue('test-agent'),
      } as unknown as Request;
      const result = await controller.createAppointment(dto, mockReq);
      expect(appointmentsService.createAppointment).toHaveBeenCalledWith(dto, {
        ipAddress: '127.0.0.1',
        userAgent: 'test-agent',
      });
      expect(result).toEqual({ id: 'appt-1', status: 'CONFIRMED' });
    });
  });

  describe('Throttling and Security Guards Verification', () => {
    type HandlerFn = (...args: unknown[]) => unknown;
    const getHandler = (name: keyof PublicController): HandlerFn =>
      (PublicController.prototype as unknown as Record<string, HandlerFn>)[
        name as string
      ];

    it('does not attach a redundant controller-level ThrottlerGuard', () => {
      const guards = reflector.get<unknown[] | undefined>(
        '__guards__',
        PublicController,
      );
      expect(guards).toBeUndefined();
    });

    it('verifies getAvailability has specific throttle limits configured', () => {
      // @Throttle({ default: { limit: 30, ttl: 60000 } })
      const throttleLimit = reflector.get<number>(
        'THROTTLER:LIMITdefault',
        getHandler('getAvailability'),
      );
      const throttleTtl = reflector.get<number>(
        'THROTTLER:TTLdefault',
        getHandler('getAvailability'),
      );
      expect(throttleLimit).toBe(30);
      expect(throttleTtl).toBe(60000);
    });

    it('verifies createAppointment has strict throttle limits configured', () => {
      // @Throttle({ default: { limit: 5, ttl: 60000 } })
      const throttleLimit = reflector.get<number>(
        'THROTTLER:LIMITdefault',
        getHandler('createAppointment'),
      );
      const throttleTtl = reflector.get<number>(
        'THROTTLER:TTLdefault',
        getHandler('createAppointment'),
      );
      expect(throttleLimit).toBe(5);
      expect(throttleTtl).toBe(60000);
    });

    it('verifies getBusinessInfo has @SkipThrottle configured', () => {
      const skipThrottle = reflector.get<boolean>(
        'THROTTLER:SKIPdefault',
        getHandler('getBusinessInfo'),
      );
      expect(skipThrottle).toBe(true);
    });

    it('verifies getServices has @SkipThrottle configured', () => {
      const skipThrottle = reflector.get<boolean>(
        'THROTTLER:SKIPdefault',
        getHandler('getServices'),
      );
      expect(skipThrottle).toBe(true);
    });
  });

  describe('PublicController HTTP Throttling Integration', () => {
    let app: INestApplication;

    beforeAll(async () => {
      const moduleFixture: TestingModule = await Test.createTestingModule({
        imports: [
          ThrottlerModule.forRoot([
            {
              ttl: 60000,
              limit: 5,
            },
          ]),
        ],
        controllers: [PublicController],
        providers: [
          {
            provide: APP_GUARD,
            useClass: ThrottlerGuard,
          },
          {
            provide: PublicService,
            useValue: {
              getBusinessInfo: jest
                .fn()
                .mockResolvedValue({ name: 'VIP Nails & Spa' }),
              getServices: jest.fn().mockResolvedValue([]),
            },
          },
          {
            provide: AppointmentsService,
            useValue: {
              getAvailability: jest
                .fn()
                .mockResolvedValue({ availableSlots: [] }),
              createAppointment: jest.fn().mockResolvedValue({ id: 'appt-1' }),
            },
          },
        ],
      }).compile();

      app = moduleFixture.createNestApplication();
      await app.init();
    });

    afterAll(async () => {
      await app.close();
    });

    it('allows repeated calls to @SkipThrottle endpoints without receiving 429', async () => {
      const server = app.getHttpServer() as Server;
      for (let i = 0; i < 10; i++) {
        const res = await request(server).get('/public/business');
        expect(res.status).toBe(200);
      }
    });

    it('enforces limit on @Post appointments and returns HTTP 429 on the 6th request', async () => {
      const server = app.getHttpServer() as Server;
      for (let i = 0; i < 5; i++) {
        const res = await request(server)
          .post('/public/appointments')
          .send({ customerName: 'Test' });
        expect(res.status).toBe(201);
      }

      // 6th request exceeds 5/min limit and must return 429 Too Many Requests
      const throttledRes = await request(server)
        .post('/public/appointments')
        .send({ customerName: 'Test' });
      expect(throttledRes.status).toBe(429);
    });

    it('allows more than 5 requests to @Post availability because its limit is configured to 30', async () => {
      const server = app.getHttpServer() as Server;
      for (let i = 0; i < 8; i++) {
        const res = await request(server)
          .post('/public/availability')
          .send({ date: '2026-10-25', partySize: 1, guests: [] });
        expect(res.status).toBe(200);
      }
    });
  });
});
