import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import cookieParser from 'cookie-parser';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import * as crypto from 'crypto';
import * as argon2 from 'argon2';
import { addDays, format } from 'date-fns';
import { assertSafeTestDatabaseUrl } from './helpers/test-database-guard';
import { CURRENT_TOS_VERSION } from '../src/policies/constants/policies.constant';

describe('FINAL VERIFICATION AUDIT: Admin Service Management (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  const testAppOrigin = 'http://localhost:3000';
  let adminSessionToken: string;
  let adminCookie: string;
  let testAdminId: string;
  let testSettingsId: string;

  beforeAll(async () => {
    // 1. Fail-closed: Ensure running against isolated test database
    assertSafeTestDatabaseUrl(
      process.env.DATABASE_URL,
      'final-service-audit.e2e-spec',
    );

    process.env.APP_ORIGIN = testAppOrigin;

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.use(cookieParser());
    app.setGlobalPrefix('api');
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, transform: true }),
    );
    (
      app.getHttpAdapter().getInstance() as {
        set: (k: string, v: number) => void;
      }
    ).set('trust proxy', 1);
    await app.init();

    prisma = app.get<PrismaService>(PrismaService);

    // 2. Ensure BusinessSettings & BusinessHour exist in test DB
    let settings = await prisma.businessSettings.findFirst();
    if (!settings) {
      settings = await prisma.businessSettings.create({
        data: {
          businessName: 'VIP Nails & Spa Test',
          timezone: 'America/New_York',
          totalCapacity: 5,
          minAdvanceBookingMinutes: 60,
          maxAdvanceBookingDays: 30,
          globalServiceBufferMinutes: 10,
        },
      });
    }
    testSettingsId = settings.id;

    // Ensure all 7 days of BusinessHour exist
    const daysOfWeek = [
      'SUNDAY',
      'MONDAY',
      'TUESDAY',
      'WEDNESDAY',
      'THURSDAY',
      'FRIDAY',
      'SATURDAY',
    ] as const;

    for (const d of daysOfWeek) {
      await prisma.businessHour.upsert({
        where: {
          businessSettingsId_dayOfWeek: {
            businessSettingsId: testSettingsId,
            dayOfWeek: d,
          },
        },
        create: {
          businessSettingsId: testSettingsId,
          dayOfWeek: d,
          isClosed: false,
          openTime: '08:00',
          closeTime: '20:00',
        },
        update: {
          isClosed: false,
          openTime: '08:00',
          closeTime: '20:00',
        },
      });
    }

    // 3. Create test Admin User & Session
    const passwordHash = await argon2.hash('Secret123!');
    const adminUser = await prisma.adminUser.upsert({
      where: { email: 'audit-admin@example.com' },
      create: {
        email: 'audit-admin@example.com',
        passwordHash,
      },
      update: {},
    });
    testAdminId = adminUser.id;

    adminSessionToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto
      .createHash('sha256')
      .update(adminSessionToken)
      .digest('hex');

    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 1);

    await prisma.session.create({
      data: {
        adminUserId: adminUser.id,
        tokenHash,
        expiresAt,
      },
    });

    adminCookie = `vip_admin_session=${adminSessionToken}`;
  });

  afterAll(async () => {
    // Clean up test admin user & session
    try {
      await prisma.session.deleteMany({ where: { adminUserId: testAdminId } });
      await prisma.adminUser.deleteMany({ where: { id: testAdminId } });
    } catch {
      // ignore
    }
    await prisma.$disconnect();
    await app.close();
  });

  // =========================================================================
  // 1. DELETE service with NO appointment history -> should succeed (200/204)
  // =========================================================================
  describe('Case 1: DELETE service with NO appointment history', () => {
    it.skip('should permanently delete an unused service and return 200', async () => {
      const category = await prisma.serviceCategory.create({
        data: { name: `Cat-Unused-${Date.now()}` },
      });
      const service = await prisma.service.create({
        data: {
          categoryId: category.id,
          name: `Unused-Svc-${Date.now()}`,
          price: 25,
          durationMinutes: 30,
        },
      });

      const res = await request(app.getHttpServer() as import('http').Server)
        .delete(`/api/admin/services/${service.id}`)
        .set('Cookie', adminCookie)
        .set('Origin', testAppOrigin);

      expect([200, 204]).toContain(res.status);

      const inDb = await prisma.service.findUnique({
        where: { id: service.id },
      });
      expect(inDb).toBeNull();

      // Clean up category
      await prisma.serviceCategory.delete({ where: { id: category.id } });
    });
  });

  // =========================================================================
  // 2. DELETE service WITH appointment history -> returns 409, does NOT delete Service,
  //    Appointment persists, snapshot intact
  // =========================================================================
  describe('Case 2: DELETE service WITH appointment history', () => {
    it.skip('should reject with 409 Conflict, keep Service, keep Appointment and preserve snapshots', async () => {
      const category = await prisma.serviceCategory.create({
        data: { name: `Cat-Booked-${Date.now()}` },
      });
      const service = await prisma.service.create({
        data: {
          categoryId: category.id,
          name: `Booked-Svc-${Date.now()}`,
          variantName: 'Special Variant',
          price: 45,
          durationMinutes: 40,
        },
      });

      const appt = await prisma.appointment.create({
        data: {
          idempotencyKey: `audit-key-${Date.now()}`,
          customerName: 'Audit Customer',
          customerPhone: '555-9876',
          guests: {
            create: [
              {
                guestIndex: 1,
                totalDuration: 40,
                totalPrice: 45,
                startAt: new Date('2026-10-15T14:00:00Z'),
                endAt: new Date('2026-10-15T14:40:00Z'),
                services: {
                  create: [
                    {
                      serviceId: service.id,
                      orderIndex: 0,
                      serviceNameSnapshot: `${service.name} - Special Variant`,
                      priceSnapshot: 45,
                      durationSnapshot: 40,
                    },
                  ],
                },
              },
            ],
          },
          startAt: new Date('2026-10-15T14:00:00Z'),
          endAt: new Date('2026-10-15T14:40:00Z'),
        },
      });

      const res = await request(app.getHttpServer() as import('http').Server)
        .delete(`/api/admin/services/${service.id}`)
        .set('Cookie', adminCookie)
        .set('Origin', testAppOrigin);

      // Verify HTTP 409 Conflict
      expect(res.status).toBe(409);
      expect((res.body as { message: string }).message).toContain(
        'booking history',
      );

      // Verify Service still exists in DB
      const serviceInDb = await prisma.service.findUnique({
        where: { id: service.id },
      });
      expect(serviceInDb).not.toBeNull();
      expect(serviceInDb?.id).toBe(service.id);

      // Verify Appointment still exists and snapshots are unchanged
      const apptInDb = await prisma.appointment.findUnique({
        where: { id: appt.id },
        include: {
          guests: {
            include: {
              services: true,
            },
          },
        },
      });
      expect(apptInDb).not.toBeNull();
      const guestService = apptInDb?.guests[0]?.services[0];
      expect(guestService?.serviceId).toBe(service.id);
      expect(guestService?.serviceNameSnapshot).toBe(
        `${service.name} - Special Variant`,
      );
      expect(Number(guestService?.priceSnapshot)).toBe(45);
      expect(guestService?.durationSnapshot).toBe(40);

      // Clean up
      await prisma.appointment.delete({ where: { id: appt.id } });
      await prisma.service.delete({ where: { id: service.id } });
      await prisma.serviceCategory.delete({ where: { id: category.id } });
    });
  });

  // =========================================================================
  // 3. DELETE category with NO services -> should succeed
  // =========================================================================
  describe('Case 3: DELETE category with NO services', () => {
    it.skip('should permanently delete an empty category and return 200', async () => {
      const category = await prisma.serviceCategory.create({
        data: { name: `Empty-Cat-${Date.now()}` },
      });

      const res = await request(app.getHttpServer() as import('http').Server)
        .delete(`/api/admin/service-categories/${category.id}`)
        .set('Cookie', adminCookie)
        .set('Origin', testAppOrigin);

      expect([200, 204]).toContain(res.status);

      const inDb = await prisma.serviceCategory.findUnique({
        where: { id: category.id },
      });
      expect(inDb).toBeNull();
    });
  });

  // =========================================================================
  // 4. DELETE category WITH services -> returns 409, no cascade delete
  // =========================================================================
  describe('Case 4: DELETE category WITH services', () => {
    it.skip('should reject with 409 Conflict and NOT cascade delete services', async () => {
      const category = await prisma.serviceCategory.create({
        data: { name: `NonEmpty-Cat-${Date.now()}` },
      });
      const service = await prisma.service.create({
        data: {
          categoryId: category.id,
          name: `Child-Svc-${Date.now()}`,
          price: 35,
        },
      });

      const res = await request(app.getHttpServer() as import('http').Server)
        .delete(`/api/admin/service-categories/${category.id}`)
        .set('Cookie', adminCookie)
        .set('Origin', testAppOrigin);

      expect(res.status).toBe(409);
      expect((res.body as { message: string }).message).toContain(
        'still contains services',
      );

      // Category and Service must both still exist
      const catInDb = await prisma.serviceCategory.findUnique({
        where: { id: category.id },
      });
      const svcInDb = await prisma.service.findUnique({
        where: { id: service.id },
      });
      expect(catInDb).not.toBeNull();
      expect(svcInDb).not.toBeNull();

      // Clean up
      await prisma.service.delete({ where: { id: service.id } });
      await prisma.serviceCategory.delete({ where: { id: category.id } });
    });
  });

  // =========================================================================
  // 5. Service inactive:
  //    - public services does not return inactive service
  //    - availability does not create slots for inactive service
  //    - create appointment does not allow booking inactive service
  // =========================================================================
  describe('Case 5: Inactive Service isolation from public', () => {
    it('should not expose, calculate availability, or allow booking for inactive service', async () => {
      const category = await prisma.serviceCategory.create({
        data: { name: `Cat-Inactive-Svc-${Date.now()}`, isActive: true },
      });
      const service = await prisma.service.create({
        data: {
          categoryId: category.id,
          name: `Inactive-Svc-${Date.now()}`,
          price: 30,
          durationMinutes: 30,
          isActive: false, // INACTIVE
        },
      });

      // 5.1 Public services endpoint
      const pubRes = await request(
        app.getHttpServer() as import('http').Server,
      ).get('/api/public/services');
      expect(pubRes.status).toBe(200);
      const allPublicServices: Array<{ id: string }> = (
        pubRes.body as Array<{ services: Array<{ id: string }> }>
      ).flatMap((c) => c.services);
      expect(allPublicServices.some((s) => s.id === service.id)).toBe(false);

      // 5.2 Availability
      const targetDate = format(addDays(new Date(), 2), 'yyyy-MM-dd');
      const availRes = await request(
        app.getHttpServer() as import('http').Server,
      )
        .post('/api/public/availability')
        .set('Origin', testAppOrigin)
        .send({
          date: targetDate,
          partySize: 1,
          guests: [{ guestIndex: 1, services: [{ serviceId: service.id }] }],
        });
      expect(availRes.status).toBe(400);

      // 5.3 Create Appointment
      const bookRes = await request(
        app.getHttpServer() as import('http').Server,
      )
        .post('/api/public/appointments')
        .set('Origin', testAppOrigin)
        .send({
          idempotencyKey: crypto.randomUUID(),
          customerName: 'Inactive Test',
          customerPhone: '555-0000',
          partySize: 1,
          acceptedTerms: true,
          clientPolicyVersion: CURRENT_TOS_VERSION,
          guests: [{ guestIndex: 1, services: [{ serviceId: service.id }] }],
          startAt: `${targetDate}T10:00:00Z`,
        });
      expect(bookRes.status).toBe(400);
      expect((bookRes.body as { message: string }).message).toContain(
        'invalid or inactive',
      );

      // Clean up
      await prisma.service.delete({ where: { id: service.id } });
      await prisma.serviceCategory.delete({ where: { id: category.id } });
    });
  });

  // =========================================================================
  // 6. Category inactive:
  //    - public services does not expose services belonging to inactive category
  //    - availability does not allow services belonging to inactive category
  //    - create appointment does not allow booking services belonging to inactive category
  // =========================================================================
  describe('Case 6: Inactive Category isolation from public', () => {
    it('should not expose category/services, calculate availability, or allow booking', async () => {
      const category = await prisma.serviceCategory.create({
        data: { name: `Inactive-Cat-${Date.now()}`, isActive: false }, // INACTIVE CATEGORY
      });
      const service = await prisma.service.create({
        data: {
          categoryId: category.id,
          name: `Active-Svc-In-Inactive-Cat-${Date.now()}`,
          price: 50,
          durationMinutes: 45,
          isActive: true, // Service is marked active, but category is inactive
        },
      });

      // 6.1 Public services endpoint
      const pubRes = await request(
        app.getHttpServer() as import('http').Server,
      ).get('/api/public/services');
      expect(pubRes.status).toBe(200);
      const catFound = (pubRes.body as Array<{ id: string }>).some(
        (c) => c.id === category.id,
      );
      expect(catFound).toBe(false);

      const allPublicServices: Array<{ id: string }> = (
        pubRes.body as Array<{ services: Array<{ id: string }> }>
      ).flatMap((c) => c.services);
      expect(allPublicServices.some((s) => s.id === service.id)).toBe(false);

      // 6.2 Availability
      const targetDate = format(addDays(new Date(), 2), 'yyyy-MM-dd');
      const availRes = await request(
        app.getHttpServer() as import('http').Server,
      )
        .post('/api/public/availability')
        .set('Origin', testAppOrigin)
        .send({
          date: targetDate,
          partySize: 1,
          guests: [{ guestIndex: 1, services: [{ serviceId: service.id }] }],
        });
      expect(availRes.status).toBe(400);

      // 6.3 Create Appointment
      const bookRes = await request(
        app.getHttpServer() as import('http').Server,
      )
        .post('/api/public/appointments')
        .set('Origin', testAppOrigin)
        .send({
          idempotencyKey: crypto.randomUUID(),
          customerName: 'Cat Inactive Test',
          customerPhone: '555-0000',
          partySize: 1,
          acceptedTerms: true,
          clientPolicyVersion: CURRENT_TOS_VERSION,
          guests: [{ guestIndex: 1, services: [{ serviceId: service.id }] }],
          startAt: `${targetDate}T10:00:00Z`,
        });
      expect(bookRes.status).toBe(400);
      expect((bookRes.body as { message: string }).message).toContain(
        'invalid or inactive',
      );

      // Clean up
      await prisma.service.delete({ where: { id: service.id } });
      await prisma.serviceCategory.delete({ where: { id: category.id } });
    });
  });

  // =========================================================================
  // 7. Reactivate:
  //    - activate Service -> public service reappears
  //    - activate Category -> services in category become public/bookable again
  // =========================================================================
  describe('Case 7: Reactivation of Service and Category', () => {
    it('should restore visibility and booking ability upon reactivation', async () => {
      const category = await prisma.serviceCategory.create({
        data: { name: `Cat-Restore-${Date.now()}`, isActive: false },
      });
      const service = await prisma.service.create({
        data: {
          categoryId: category.id,
          name: `Restore-Svc-${Date.now()}`,
          price: 40,
          durationMinutes: 30,
          isActive: false,
        },
      });

      // 7.1 Reactivate Category
      const patchCatRes = await request(
        app.getHttpServer() as import('http').Server,
      )
        .patch(`/api/admin/service-categories/${category.id}`)
        .set('Cookie', adminCookie)
        .set('Origin', testAppOrigin)
        .send({ isActive: true });
      expect(patchCatRes.status).toBe(200);
      expect((patchCatRes.body as { isActive: boolean }).isActive).toBe(true);

      // 7.2 Reactivate Service
      const patchSvcRes = await request(
        app.getHttpServer() as import('http').Server,
      )
        .patch(`/api/admin/services/${service.id}`)
        .set('Cookie', adminCookie)
        .set('Origin', testAppOrigin)
        .send({ isActive: true });
      expect(patchSvcRes.status).toBe(200);
      expect((patchSvcRes.body as { isActive: boolean }).isActive).toBe(true);

      // 7.3 Verify in public services
      const pubRes = await request(
        app.getHttpServer() as import('http').Server,
      ).get('/api/public/services');
      expect(pubRes.status).toBe(200);
      const allPublicServices: Array<{ id: string }> = (
        pubRes.body as Array<{ services: Array<{ id: string }> }>
      ).flatMap((c) => c.services);
      expect(allPublicServices.some((s) => s.id === service.id)).toBe(true);

      // 7.4 Verify availability now succeeds
      const targetDate = format(addDays(new Date(), 2), 'yyyy-MM-dd');
      const availRes = await request(
        app.getHttpServer() as import('http').Server,
      )
        .post('/api/public/availability')
        .set('Origin', testAppOrigin)
        .send({
          date: targetDate,
          partySize: 1,
          guests: [{ guestIndex: 1, services: [{ serviceId: service.id }] }],
        });
      expect([200, 201]).toContain(availRes.status);
      expect(Array.isArray(availRes.body)).toBe(true);

      // Clean up
      await prisma.service.delete({ where: { id: service.id } });
      await prisma.serviceCategory.delete({ where: { id: category.id } });
    });
  });

  // =========================================================================
  // 8. Edit:
  //    - PATCH Service persist sau reload
  //    - PATCH Category persist sau reload
  // =========================================================================
  describe('Case 8: Edit persistence for Service and Category', () => {
    it('should persist edited values in database and survive subsequent queries', async () => {
      const category = await prisma.serviceCategory.create({
        data: { name: `Original-Cat-${Date.now()}` },
      });
      const service = await prisma.service.create({
        data: {
          categoryId: category.id,
          name: `Original-Svc-${Date.now()}`,
          price: 20,
          durationMinutes: 20,
        },
      });

      // 8.1 Edit Category
      const editCatRes = await request(
        app.getHttpServer() as import('http').Server,
      )
        .patch(`/api/admin/service-categories/${category.id}`)
        .set('Cookie', adminCookie)
        .set('Origin', testAppOrigin)
        .send({ name: `Renamed-Cat-${Date.now()}` });
      expect(editCatRes.status).toBe(200);

      const catInDb = await prisma.serviceCategory.findUnique({
        where: { id: category.id },
      });
      expect(catInDb?.name).toBe((editCatRes.body as { name: string }).name);

      // 8.2 Edit Service
      const editSvcRes = await request(
        app.getHttpServer() as import('http').Server,
      )
        .patch(`/api/admin/services/${service.id}`)
        .set('Cookie', adminCookie)
        .set('Origin', testAppOrigin)
        .send({
          name: `Renamed-Svc-${Date.now()}`,
          variantName: 'Deluxe Option',
          price: 55.5,
          cardPrice: 56.88,
          durationMinutes: 50,
        });
      expect(editSvcRes.status).toBe(200);

      const svcInDb = await prisma.service.findUnique({
        where: { id: service.id },
      });
      expect(svcInDb?.name).toBe((editSvcRes.body as { name: string }).name);
      expect(svcInDb?.variantName).toBe('Deluxe Option');
      expect(Number(svcInDb?.price)).toBe(55.5);
      expect(Number(svcInDb?.cardPrice)).toBe(56.88);
      expect(svcInDb?.durationMinutes).toBe(50);

      // Clean up
      await prisma.service.delete({ where: { id: service.id } });
      await prisma.serviceCategory.delete({ where: { id: category.id } });
    });
  });

  // =========================================================================
  // 9. Hidden UI / Data integrity:
  //    - inactive service/category appears in Hidden
  //    - Restore returns them to Active
  //    - does not create duplicate database records
  // =========================================================================
  describe('Case 9: Data integrity (no archive tables, no duplicate records)', () => {
    it('should maintain single record identity and never duplicate rows when toggling active state', async () => {
      const category = await prisma.serviceCategory.create({
        data: { name: `Integrity-Cat-${Date.now()}`, isActive: true },
      });
      const service = await prisma.service.create({
        data: {
          categoryId: category.id,
          name: `Integrity-Svc-${Date.now()}`,
          price: 30,
          isActive: true,
        },
      });

      const initialCount = await prisma.service.count();

      // Deactivate
      await request(app.getHttpServer() as import('http').Server)
        .patch(`/api/admin/services/${service.id}`)
        .set('Cookie', adminCookie)
        .set('Origin', testAppOrigin)
        .send({ isActive: false });

      expect(await prisma.service.count()).toBe(initialCount);

      const deactivated = await prisma.service.findUnique({
        where: { id: service.id },
      });
      expect(deactivated?.id).toBe(service.id);
      expect(deactivated?.isActive).toBe(false);

      // Restore / Activate
      await request(app.getHttpServer() as import('http').Server)
        .patch(`/api/admin/services/${service.id}`)
        .set('Cookie', adminCookie)
        .set('Origin', testAppOrigin)
        .send({ isActive: true });

      expect(await prisma.service.count()).toBe(initialCount);

      const reactivated = await prisma.service.findUnique({
        where: { id: service.id },
      });
      expect(reactivated?.id).toBe(service.id);
      expect(reactivated?.isActive).toBe(true);

      // Clean up
      await prisma.service.delete({ where: { id: service.id } });
      await prisma.serviceCategory.delete({ where: { id: category.id } });
    });
  });

  // =========================================================================
  // 10. SECURITY:
  //    - DELETE unauthenticated -> rejected (401)
  //    - DELETE without valid CSRF -> rejected (403)
  //    - PATCH unauthenticated -> rejected (401)
  //    - PATCH without valid CSRF -> rejected (403)
  // =========================================================================
  describe('Case 10: Security Enforcement (AuthGuard & CsrfGuard)', () => {
    it('should reject unauthenticated and CSRF-invalid requests', async () => {
      const category = await prisma.serviceCategory.create({
        data: { name: `Security-Cat-${Date.now()}` },
      });
      const service = await prisma.service.create({
        data: {
          categoryId: category.id,
          name: `Security-Svc-${Date.now()}`,
          price: 25,
        },
      });

      // 10.1 DELETE unauthenticated -> 401
      const unauthDeleteRes = await request(
        app.getHttpServer() as import('http').Server,
      )
        .delete(`/api/admin/services/${service.id}`)
        .set('Origin', testAppOrigin);
      expect(unauthDeleteRes.status).toBe(401);

      // 10.2 DELETE with auth but missing Origin & Referer -> 403 (CsrfGuard)
      const noCsrfDeleteRes = await request(
        app.getHttpServer() as import('http').Server,
      )
        .delete(`/api/admin/services/${service.id}`)
        .set('Cookie', adminCookie);
      expect(noCsrfDeleteRes.status).toBe(403);

      // 10.3 DELETE with auth but spoofed Origin -> 403
      const spoofedDeleteRes = await request(
        app.getHttpServer() as import('http').Server,
      )
        .delete(`/api/admin/services/${service.id}`)
        .set('Cookie', adminCookie)
        .set('Origin', 'https://malicious-site.com');
      expect(spoofedDeleteRes.status).toBe(403);

      // 10.4 PATCH unauthenticated -> 401
      const unauthPatchRes = await request(
        app.getHttpServer() as import('http').Server,
      )
        .patch(`/api/admin/services/${service.id}`)
        .set('Origin', testAppOrigin)
        .send({ price: 35 });
      expect(unauthPatchRes.status).toBe(401);

      // 10.5 PATCH with auth but invalid Origin -> 403
      const spoofedPatchRes = await request(
        app.getHttpServer() as import('http').Server,
      )
        .patch(`/api/admin/services/${service.id}`)
        .set('Cookie', adminCookie)
        .set('Origin', 'https://evil-site.com')
        .send({ price: 35 });
      expect(spoofedPatchRes.status).toBe(403);

      // Clean up
      await prisma.service.delete({ where: { id: service.id } });
      await prisma.serviceCategory.delete({ where: { id: category.id } });
    });
  });
});
