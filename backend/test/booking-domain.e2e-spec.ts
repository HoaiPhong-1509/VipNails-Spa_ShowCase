import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../src/prisma/prisma.service';
import { assertSafeTestDatabaseUrl } from './helpers/test-database-guard';

describe('Booking Domain Schema (e2e)', () => {
  let prisma: PrismaService;
  let categoryId: string;
  let serviceId: string;
  let customerId: string;

  beforeAll(async () => {
    // Fail-closed: Enforce isolated test database before any connection
    assertSafeTestDatabaseUrl(
      process.env.DATABASE_URL,
      'booking-domain.e2e-spec',
    );

    const module: TestingModule = await Test.createTestingModule({
      providers: [PrismaService],
    }).compile();

    prisma = module.get<PrismaService>(PrismaService);

    const category = await prisma.serviceCategory.create({
      data: { name: 'Domain Test Category ' + Date.now() },
    });
    categoryId = category.id;

    const service = await prisma.service.create({
      data: {
        categoryId: category.id,
        name: 'Domain Test Service',
        price: 50,
        durationMinutes: 30,
      },
    });
    serviceId = service.id;

    // Ensure clean fixture state for repeated test runs
    await prisma.appointment.deleteMany({
      where: { customer: { normalizedPhone: '+12025550101' } },
    });
    await prisma.customer.deleteMany({
      where: { normalizedPhone: '+12025550101' },
    });

    const customer = await prisma.customer.create({
      data: {
        firstName: 'Domain',
        lastName: 'Test',
        normalizedPhone: '+12025550101',
      },
    });
    customerId = customer.id;
  });

  afterAll(async () => {
    if (prisma && customerId) {
      await prisma.appointment.deleteMany({ where: { customerId } });
      await prisma.customer
        .deleteMany({ where: { normalizedPhone: '+12025550101' } })
        .catch(() => {});
      await prisma.service.delete({ where: { id: serviceId } }).catch(() => {});
      await prisma.serviceCategory
        .delete({ where: { id: categoryId } })
        .catch(() => {});
      await prisma.$disconnect();
    }
  });

  it('1-6, 9-10: should create an appointment with partySize, multiple guests, multiple services, snapshots, and check-in', async () => {
    const startAt = new Date();
    const endAt = new Date(startAt.getTime() + 60 * 60000);

    const appointment = await prisma.appointment.create({
      data: {
        idempotencyKey: 'domain-test-' + Date.now(),
        customerName: 'Domain Test',
        customerPhone: '202-555-0101',
        customerId, // 9. Customer relation
        partySize: 2, // 1. partySize
        startAt,
        endAt,
        status: 'CHECKED_IN', // 10. CHECKED_IN compatibility
        checkedInAt: new Date(),
        guests: {
          create: [
            // 2. Multiple guests
            {
              guestIndex: 1,
              totalDuration: 60,
              totalPrice: 100,
              startAt,
              endAt,
              services: {
                create: [
                  // 3. Multiple services per guest
                  {
                    serviceId,
                    orderIndex: 0, // 5. orderIndex
                    serviceNameSnapshot: 'Domain Test Service', // 6. Snapshots
                    priceSnapshot: 50,
                    durationSnapshot: 30,
                  },
                  {
                    serviceId, // 4. Same service again (or multiple guests referencing it)
                    orderIndex: 1,
                    serviceNameSnapshot: 'Domain Test Service',
                    priceSnapshot: 50,
                    durationSnapshot: 30,
                  },
                ],
              },
            },
            {
              guestIndex: 2,
              totalDuration: 30,
              totalPrice: 50,
              startAt,
              endAt: new Date(startAt.getTime() + 30 * 60000),
              services: {
                create: [
                  {
                    serviceId, // 4. Two guests referencing the same service
                    orderIndex: 0,
                    serviceNameSnapshot: 'Domain Test Service',
                    priceSnapshot: 50,
                    durationSnapshot: 30,
                  },
                ],
              },
            },
          ],
        },
      },
      include: {
        guests: {
          include: {
            services: true,
          },
        },
      },
    });

    expect(appointment.partySize).toBe(2);
    expect(appointment.guests.length).toBe(2);
    expect(appointment.customerId).toBe(customerId);
    expect(appointment.status).toBe('CHECKED_IN');
    expect(appointment.checkedInAt).toBeInstanceOf(Date);

    const guest1 = appointment.guests.find((g) => g.guestIndex === 1);
    expect(guest1?.services.length).toBe(2);
    expect(guest1?.services[0].orderIndex).toBe(0);
    expect(guest1?.services[1].orderIndex).toBe(1);

    // Snapshots exist
    expect(guest1?.services[0].serviceNameSnapshot).toBe('Domain Test Service');
    expect(guest1?.services[0].priceSnapshot.toNumber()).toBe(50);

    const guest2 = appointment.guests.find((g) => g.guestIndex === 2);
    expect(guest2?.services[0].serviceId).toBe(serviceId);
    expect(guest1?.services[0].serviceId).toBe(serviceId); // 4. Both guests share same service
  });

  it('7. guestIndex should be unique within an appointment', async () => {
    const startAt = new Date();
    const endAt = new Date(startAt.getTime() + 30 * 60000);

    await expect(
      prisma.appointment.create({
        data: {
          idempotencyKey: 'domain-test-fail-' + Date.now(),
          customerName: 'Domain Test',
          customerPhone: '202-555-0101',
          partySize: 2,
          startAt,
          endAt,
          guests: {
            create: [
              {
                guestIndex: 1,
                totalDuration: 30,
                totalPrice: 50,
                startAt,
                endAt,
              },
              {
                guestIndex: 1,
                totalDuration: 30,
                totalPrice: 50,
                startAt,
                endAt,
              }, // Duplicate guestIndex
            ],
          },
        },
      }),
    ).rejects.toThrow();
  });
});
