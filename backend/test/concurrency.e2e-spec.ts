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

describe('Concurrency & Idempotency (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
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

    // CLEAR APPOINTMENTS SO WE DON'T CONFLICT WITH PREVIOUS RUNS
    await prisma.appointment.deleteMany({});

    // Seed test data
    let settings = await prisma.businessSettings.findFirst();
    if (!settings) {
      settings = await prisma.businessSettings.create({
        data: {
          businessName: 'Test Business',
          timezone: 'America/New_York',
        },
      });
    }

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

    let category = await prisma.serviceCategory.findFirst();
    if (!category) {
      category = await prisma.serviceCategory.create({
        data: { name: 'Test Category' },
      });
    }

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
    await prisma?.$disconnect();
    await app.close();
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
          customerPhone: `123456789${i}`,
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
          customerPhone: '5555555555',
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
          customerPhone: '5555555555',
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
});
