import { PrismaClient, DayOfWeek, PriceType, Role } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  console.log('Seeding showcase demonstration database with fictional data...');

  // 1. Singleton Business Settings
  const businessSettings = await prisma.businessSettings.upsert({
    where: { isSingleton: true },
    update: {
      businessName: 'VIP NAILS & SPA',
      phone: '+1-555-010-0199',
      email: 'contact@example.com',
      websiteUrl: 'https://example.com',
      addressLine1: '123 Main Street',
      city: 'Metropolis',
      state: 'NY',
      postalCode: '10001',
      country: 'US',
      timezone: 'America/New_York',
    },
    create: {
      businessName: 'VIP NAILS & SPA',
      phone: '+1-555-010-0199',
      email: 'contact@example.com',
      websiteUrl: 'https://example.com',
      addressLine1: '123 Main Street',
      city: 'Metropolis',
      state: 'NY',
      postalCode: '10001',
      country: 'US',
      timezone: 'America/New_York',
    },
  });

  // Business Hours
  const defaultHours = [
    { dayOfWeek: DayOfWeek.MONDAY, openTime: '10:00', closeTime: '19:00', isClosed: false },
    { dayOfWeek: DayOfWeek.TUESDAY, openTime: '10:00', closeTime: '19:00', isClosed: false },
    { dayOfWeek: DayOfWeek.WEDNESDAY, openTime: '10:00', closeTime: '19:00', isClosed: false },
    { dayOfWeek: DayOfWeek.THURSDAY, openTime: '10:00', closeTime: '19:00', isClosed: false },
    { dayOfWeek: DayOfWeek.FRIDAY, openTime: '10:00', closeTime: '19:00', isClosed: false },
    { dayOfWeek: DayOfWeek.SATURDAY, openTime: '10:00', closeTime: '19:00', isClosed: false },
    { dayOfWeek: DayOfWeek.SUNDAY, openTime: '11:30', closeTime: '17:00', isClosed: false },
  ];

  for (const hour of defaultHours) {
    await prisma.businessHour.upsert({
      where: {
        businessSettingsId_dayOfWeek: {
          businessSettingsId: businessSettings.id,
          dayOfWeek: hour.dayOfWeek,
        },
      },
      update: {
        openTime: hour.openTime,
        closeTime: hour.closeTime,
        isClosed: hour.isClosed,
      },
      create: {
        businessSettingsId: businessSettings.id,
        dayOfWeek: hour.dayOfWeek,
        openTime: hour.openTime,
        closeTime: hour.closeTime,
        isClosed: hour.isClosed,
      },
    });
  }

  // 2. Demonstration Services & Categories
  const categories = [
    {
      name: 'Manicures',
      orderIndex: 1,
      services: [
        { name: 'Classic Manicure', price: 25, cardPrice: 25.63, priceType: PriceType.STARTING_AT, durationMinutes: 30, description: 'Cut, shape, cuticle care, lotion & polish' },
        { name: 'Gel Manicure', price: 40, cardPrice: 41.00, priceType: PriceType.STARTING_AT, durationMinutes: 45 },
        { name: 'Deluxe Manicure', price: 45, cardPrice: 46.13, priceType: PriceType.STARTING_AT, durationMinutes: 50, description: 'Includes classic manicure, hot towel & paraffin' },
      ],
    },
    {
      name: 'Pedicures',
      orderIndex: 2,
      services: [
        { name: 'Spa Pedicure', price: 45, cardPrice: 46.13, priceType: PriceType.FIXED, durationMinutes: 45, description: 'Relaxing foot bath, scrub, and massage' },
        { name: 'Hot Stone Pedicure', price: 55, cardPrice: 56.38, priceType: PriceType.FIXED, durationMinutes: 60, description: 'Warm stones combined with soothing massage' },
      ],
    },
  ];

  for (const cat of categories) {
    const category = await prisma.serviceCategory.upsert({
      where: { name: cat.name },
      update: { orderIndex: cat.orderIndex },
      create: {
        name: cat.name,
        orderIndex: cat.orderIndex,
      },
    });

    let svcOrder = 1;
    for (const svc of cat.services) {
      await prisma.service.create({
        data: {
          categoryId: category.id,
          name: svc.name,
          price: svc.price,
          cardPrice: svc.cardPrice,
          priceType: svc.priceType,
          durationMinutes: svc.durationMinutes,
          description: svc.description || null,
          orderIndex: svcOrder++,
        },
      });
    }
  }

  // 3. Optional Local Demo Admin Account (Argon2id)
  const demoAdminPassword = process.env.DEMO_ADMIN_PASSWORD;
  if (demoAdminPassword && demoAdminPassword.trim().length > 0) {
    const argon2 = await import('argon2');
    const passwordHash = await argon2.hash(demoAdminPassword.trim(), {
      type: argon2.argon2id,
    });

    await prisma.adminUser.upsert({
      where: { email: 'admin@example.com' },
      update: {
        passwordHash,
        isActive: true,
        role: Role.SUPER_ADMIN,
      },
      create: {
        email: 'admin@example.com',
        passwordHash,
        role: Role.SUPER_ADMIN,
        isActive: true,
      },
    });
    console.log('✓ Optional demo admin created: admin@example.com (Argon2id hash from DEMO_ADMIN_PASSWORD)');
  } else {
    console.log('ℹ DEMO_ADMIN_PASSWORD not set. Skipping demo admin account creation.');
    console.log('  To create a safe local test user, run: DEMO_ADMIN_PASSWORD="your-strong-password" npm run seed');
  }

  console.log('Showcase seed complete.');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
