import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { Server } from 'http';
import { Express } from 'express';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { formatISO, addHours, startOfHour } from 'date-fns';
import { randomUUID } from 'crypto';
import { assertSafeTestDatabaseUrl } from './helpers/test-database-guard';
import { CURRENT_TOS_VERSION } from '../src/policies/constants/policies.constant';
import { KioskService } from '../src/kiosk/kiosk.service';

// Deconflicted reserved fictional NANP range: 202-555-0120 to 202-555-0125, 202-555-0129
// Guarantees zero namespace overlap with booking-domain or other test suites.
const CONCURRENCY_TEST_NORMALIZED_PHONES: readonly string[] = Object.freeze([
  '+12025550120',
  '+12025550121',
  '+12025550122',
  '+12025550123',
  '+12025550124',
  '+12025550125',
  '+12025550129',
]);

const CONCURRENCY_TEST_PLAIN_PHONES: readonly string[] = Object.freeze([
  '2025550120',
  '2025550121',
  '2025550122',
  '2025550123',
  '2025550124',
  '2025550125',
  '2025550129',
]);

async function cleanupConcurrencyFixtures(
  prisma: PrismaService,
  settingsId?: string,
  categoryId?: string,
  serviceId?: string,
): Promise<void> {
  // 1. Identify customers owned strictly by the concurrency test namespace
  const customers = await prisma.customer.findMany({
    where: { normalizedPhone: { in: [...CONCURRENCY_TEST_NORMALIZED_PHONES] } },
    select: { id: true },
  });
  const customerIds = customers.map((c) => c.id);

  // 2. Identify appointments owned strictly by concurrency customers or phone numbers
  const appointments = await prisma.appointment.findMany({
    where: {
      OR: [
        { customerId: { in: customerIds } },
        { customerPhone: { in: [...CONCURRENCY_TEST_PLAIN_PHONES] } },
      ],
    },
    select: { id: true },
  });
  const appointmentIds = appointments.map((a) => a.id);

  // 3. Delete dependent appointment records in strict dependency order
  if (appointmentIds.length > 0) {
    const guests = await prisma.appointmentGuest.findMany({
      where: { appointmentId: { in: appointmentIds } },
      select: { id: true },
    });
    const guestIds = guests.map((g) => g.id);

    if (guestIds.length > 0) {
      await prisma.appointmentGuestService.deleteMany({
        where: { appointmentGuestId: { in: guestIds } },
      });
    }

    await prisma.appointmentGuest.deleteMany({
      where: { appointmentId: { in: appointmentIds } },
    });

    await prisma.policyAgreement.deleteMany({
      where: {
        OR: [
          { appointmentId: { in: appointmentIds } },
          { customerId: { in: customerIds } },
        ],
      },
    });

    await prisma.appointment.deleteMany({
      where: { id: { in: appointmentIds } },
    });
  }

  // 4. Delete concurrency test customers and any orphaned policy agreements
  if (customerIds.length > 0) {
    await prisma.policyAgreement.deleteMany({
      where: { customerId: { in: customerIds } },
    });
    await prisma.customer.deleteMany({
      where: { id: { in: customerIds } },
    });
  }

  // 5. Delete concurrency test service
  if (serviceId) {
    await prisma.service.deleteMany({
      where: { id: serviceId },
    });
  } else {
    await prisma.service.deleteMany({
      where: { name: 'Concurrent Test Service' },
    });
  }

  // 6. Delete concurrency test service category if no other services reference it
  if (categoryId) {
    await prisma.serviceCategory.deleteMany({
      where: { id: categoryId },
    });
  } else {
    const otherServices = await prisma.service.count({
      where: { category: { name: 'Test Category' } },
    });
    if (otherServices === 0) {
      await prisma.serviceCategory.deleteMany({
        where: { name: 'Test Category' },
      });
    }
  }

  // 7. Delete concurrency test business settings and hours
  if (settingsId) {
    await prisma.businessHour.deleteMany({
      where: { businessSettingsId: settingsId },
    });
    await prisma.businessSettings.deleteMany({
      where: { id: settingsId },
    });
  } else {
    const testSettings = await prisma.businessSettings.findMany({
      where: { businessName: 'Test Business' },
      select: { id: true },
    });
    for (const ts of testSettings) {
      await prisma.businessHour.deleteMany({
        where: { businessSettingsId: ts.id },
      });
      await prisma.businessSettings.deleteMany({
        where: { id: ts.id },
      });
    }
  }

  // 8. Delete concurrency test kiosk fixtures (scoped by prefix)
  const kioskDevices = await prisma.kioskDevice.findMany({
    where: { name: { startsWith: 'Kiosk-Concurrency-Device-' } },
    select: { id: true },
  });
  const deviceIds = kioskDevices.map((d) => d.id);
  if (deviceIds.length > 0) {
    await prisma.kioskSession.deleteMany({
      where: { deviceId: { in: deviceIds } },
    });
    await prisma.kioskDevice.deleteMany({
      where: { id: { in: deviceIds } },
    });
  }
}

describe('Concurrency & Idempotency (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let testSettingsId: string;
  let testCategoryId: string;
  let testServiceId: string;

  const testAppOrigin = 'http://localhost';

  beforeAll(async () => {
    // Fail-closed: Strictly validate database URL before connection
    assertSafeTestDatabaseUrl(process.env.DATABASE_URL, 'concurrency.e2e-spec');

    process.env.APP_ORIGIN = testAppOrigin;

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, transform: true }),
    );
    const expressApp = app.getHttpAdapter().getInstance() as Express;
    expressApp.set('trust proxy', 1);
    await app.init();

    prisma = app.get<PrismaService>(PrismaService);

    // Scoped cleanup: remove only stale concurrency fixtures from previous runs
    await cleanupConcurrencyFixtures(prisma);

    // Seed test data with tracked ownership
    let settings = await prisma.businessSettings.findFirst({
      where: { businessName: 'Test Business' },
    });
    if (!settings) {
      settings = await prisma.businessSettings.create({
        data: {
          businessName: 'Test Business',
          timezone: 'America/New_York',
        },
      });
    }
    testSettingsId = settings.id;

    const days = [
      'SUNDAY',
      'MONDAY',
      'TUESDAY',
      'WEDNESDAY',
      'THURSDAY',
      'FRIDAY',
      'SATURDAY',
    ] as const;
    for (const day of days) {
      await prisma.businessHour.upsert({
        where: {
          businessSettingsId_dayOfWeek: {
            businessSettingsId: settings.id,
            dayOfWeek: day,
          },
        },
        update: { isClosed: false, openTime: '00:00', closeTime: '23:59' },
        create: {
          businessSettingsId: settings.id,
          dayOfWeek: day,
          isClosed: false,
          openTime: '00:00',
          closeTime: '23:59',
        },
      });
    }

    let category = await prisma.serviceCategory.findFirst({
      where: { name: 'Test Category' },
    });
    if (!category) {
      category = await prisma.serviceCategory.create({
        data: { name: 'Test Category' },
      });
    }
    testCategoryId = category.id;

    let service = await prisma.service.findFirst({
      where: { name: 'Concurrent Test Service' },
    });
    if (!service) {
      service = await prisma.service.create({
        data: {
          categoryId: category.id,
          name: 'Concurrent Test Service',
          price: 50.0,
          durationMinutes: 60,
        },
      });
    }
    testServiceId = service.id;
  });

  afterAll(async () => {
    try {
      if (prisma) {
        await cleanupConcurrencyFixtures(
          prisma,
          testSettingsId,
          testCategoryId,
          testServiceId,
        );
      }
    } finally {
      await prisma?.$disconnect();
      if (app) {
        await app.close();
      }
    }
  });

  it('Concurrent booking: EXACT SAME SLOT, DIFFERENT IDEMPOTENCY KEYS', async () => {
    const startAt = formatISO(startOfHour(addHours(new Date(), 48)));

    const requests = Array.from({ length: 6 }).map((_, i) =>
      request(app.getHttpServer() as Server)
        .post('/api/public/appointments')
        .set('Origin', testAppOrigin)
        .set('X-Forwarded-For', `10.0.0.${i}`)
        .send({
          startAt,
          idempotencyKey: randomUUID(),
          customerName: `Customer ${i}`,
          customerPhone: `202555012${i}`,
          partySize: 1,
          acceptedTerms: true,
          clientPolicyVersion: CURRENT_TOS_VERSION,
          guests: [{ guestIndex: 1, services: [{ serviceId: testServiceId }] }],
        }),
    );

    const responses = await Promise.all(requests);

    const statuses = responses.map((r: request.Response) => r.status).sort();
    // With capacity = 5, exactly 5 should succeed and 1 should conflict.
    expect(statuses).toEqual([201, 201, 201, 201, 201, 409]);

    const appts = await prisma.appointment.findMany({
      where: {
        startAt: new Date(startAt),
        status: { not: 'CANCELLED' },
      },
    });
    expect(appts.length).toBe(5);
  });

  it('Idempotency race: EXACT SAME REQUEST, SAME IDEMPOTENCY KEY', async () => {
    const startAt = formatISO(startOfHour(addHours(new Date(), 72)));
    const key = randomUUID();

    const responses = await Promise.all([
      request(app.getHttpServer() as Server)
        .post('/api/public/appointments')
        .set('Origin', testAppOrigin)
        .set('X-Forwarded-For', '10.0.0.99')
        .send({
          startAt,
          idempotencyKey: key,
          customerName: 'Customer Race',
          customerPhone: '2025550129',
          partySize: 1,
          acceptedTerms: true,
          clientPolicyVersion: CURRENT_TOS_VERSION,
          guests: [{ guestIndex: 1, services: [{ serviceId: testServiceId }] }],
        }),
      request(app.getHttpServer() as Server)
        .post('/api/public/appointments')
        .set('Origin', testAppOrigin)
        .set('X-Forwarded-For', '10.0.0.99') // Same IP because it's the exact same user double-clicking
        .send({
          startAt,
          idempotencyKey: key,
          customerName: 'Customer Race',
          customerPhone: '2025550129',
          partySize: 1,
          acceptedTerms: true,
          clientPolicyVersion: CURRENT_TOS_VERSION,
          guests: [{ guestIndex: 1, services: [{ serviceId: testServiceId }] }],
        }),
    ]);

    const statuses = responses.map((r: request.Response) => r.status);
    expect(statuses).toEqual([201, 201]);

    const appts = await prisma.appointment.findMany({
      where: { idempotencyKey: key },
    });
    expect(appts.length).toBe(1);
  });

  it('Kiosk Setup Code Single-Use Concurrency: exactly one enrollment succeeds, concurrent duplicate rejected with 401', async () => {
    const kioskService = app.get(KioskService);
    const rawCode = await kioskService.generateSetupCode();
    const createdCode = await prisma.kioskSetupCode.findFirst({
      where: { usedAt: null },
      orderBy: { createdAt: 'desc' },
    });
    expect(createdCode).toBeDefined();

    try {
      const [res1, res2] = await Promise.all([
        request(app.getHttpServer() as Server)
          .post('/api/kiosk/enroll')
          .set('Origin', testAppOrigin)
          .send({
            code: rawCode,
            deviceName: 'Kiosk-Concurrency-Device-1',
          }),
        request(app.getHttpServer() as Server)
          .post('/api/kiosk/enroll')
          .set('Origin', testAppOrigin)
          .send({
            code: rawCode,
            deviceName: 'Kiosk-Concurrency-Device-2',
          }),
      ]);

      const statuses = [res1.status, res2.status].sort();
      expect(statuses).toEqual([200, 401]);

      // Exactly one device was created in the database
      const devices = await prisma.kioskDevice.findMany({
        where: {
          name: {
            in: ['Kiosk-Concurrency-Device-1', 'Kiosk-Concurrency-Device-2'],
          },
        },
      });
      expect(devices.length).toBe(1);

      // Exactly one session was created for that device
      const sessions = await prisma.kioskSession.findMany({
        where: { deviceId: devices[0].id },
      });
      expect(sessions.length).toBe(1);

      // Setup code is marked as used
      const codeRecord = await prisma.kioskSetupCode.findUnique({
        where: { id: createdCode!.id },
      });
      expect(codeRecord?.usedAt).not.toBeNull();
    } finally {
      // Scoped fixture cleanup
      const devices = await prisma.kioskDevice.findMany({
        where: {
          name: {
            in: ['Kiosk-Concurrency-Device-1', 'Kiosk-Concurrency-Device-2'],
          },
        },
        select: { id: true },
      });
      const dIds = devices.map((d) => d.id);
      if (dIds.length > 0) {
        await prisma.kioskSession.deleteMany({
          where: { deviceId: { in: dIds } },
        });
        await prisma.kioskDevice.deleteMany({
          where: { id: { in: dIds } },
        });
      }
      if (createdCode?.id) {
        await prisma.kioskSetupCode.deleteMany({
          where: { id: createdCode.id },
        });
      }
    }
  });
});
