import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import cookieParser from 'cookie-parser';
import * as crypto from 'crypto';
import type { Server } from 'http';
import { assertSafeTestDatabaseUrl } from './helpers/test-database-guard';

describe('AdminUsersController (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let superAdminSessionToken: string;
  let adminSessionToken: string;
  const testAppOrigin = 'http://localhost';

  beforeAll(async () => {
    // Fail-closed: Enforce isolated test database before any connection or setup
    assertSafeTestDatabaseUrl(process.env.DATABASE_URL, 'admin-users.e2e-spec');

    process.env.APP_ORIGIN = testAppOrigin;

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api');
    app.use(cookieParser());
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, transform: true }),
    );
    await app.init();
    prisma = app.get(PrismaService);

    // Setup SUPER_ADMIN
    const superAdmin = await prisma.adminUser.upsert({
      where: { email: 'test_super_admin@example.com' },
      update: { role: 'SUPER_ADMIN', isActive: true },
      create: {
        email: 'test_super_admin@example.com',
        role: 'SUPER_ADMIN',
        isActive: true,
      },
    });

    superAdminSessionToken = crypto.randomBytes(32).toString('hex');
    await prisma.session.create({
      data: {
        adminUserId: superAdmin.id,
        tokenHash: crypto
          .createHash('sha256')
          .update(superAdminSessionToken)
          .digest('hex'),
        expiresAt: new Date(Date.now() + 1000 * 60 * 60),
      },
    });

    // Setup normal ADMIN
    const normalAdmin = await prisma.adminUser.upsert({
      where: { email: 'test_admin@example.com' },
      update: { role: 'ADMIN', isActive: true },
      create: {
        email: 'test_admin@example.com',
        role: 'ADMIN',
        isActive: true,
      },
    });

    adminSessionToken = crypto.randomBytes(32).toString('hex');
    await prisma.session.create({
      data: {
        adminUserId: normalAdmin.id,
        tokenHash: crypto
          .createHash('sha256')
          .update(adminSessionToken)
          .digest('hex'),
        expiresAt: new Date(Date.now() + 1000 * 60 * 60),
      },
    });
  });

  afterAll(async () => {
    await prisma.session.deleteMany({
      where: {
        tokenHash: {
          in: [
            crypto
              .createHash('sha256')
              .update(superAdminSessionToken)
              .digest('hex'),
            crypto.createHash('sha256').update(adminSessionToken).digest('hex'),
          ],
        },
      },
    });
    await prisma.adminUser.deleteMany({
      where: {
        email: {
          in: [
            'test_super_admin@example.com',
            'test_admin@example.com',
            'new_admin@example.com',
          ],
        },
      },
    });
    await prisma?.$disconnect();
    await app.close();
  });

  it('/api/admin/admin-users (GET) - forbidden for normal ADMIN', () => {
    return request(app.getHttpServer() as Server)
      .get('/api/admin/admin-users')
      .set('Cookie', [`vip_admin_session=${adminSessionToken}`])
      .expect(403);
  });

  it('/api/admin/admin-users (GET) - allowed for SUPER_ADMIN', () => {
    return request(app.getHttpServer() as Server)
      .get('/api/admin/admin-users')
      .set('Cookie', [`vip_admin_session=${superAdminSessionToken}`])
      .expect(200);
  });

  it('/api/admin/admin-users (POST) - creates new admin', async () => {
    const res = await request(app.getHttpServer() as Server)
      .post('/api/admin/admin-users')
      .set('Origin', testAppOrigin)
      .set('Cookie', [`vip_admin_session=${superAdminSessionToken}`])
      .send({ email: 'new_admin@example.com', role: 'ADMIN' })
      .expect(201);

    const body = res.body as Record<string, unknown>;
    expect(body.email).toBe('new_admin@example.com');
    expect(body.role).toBe('ADMIN');
    expect(body.isActive).toBe(true);
  });

  it('/api/admin/admin-users (POST) - rejects duplicate email', () => {
    return request(app.getHttpServer() as Server)
      .post('/api/admin/admin-users')
      .set('Origin', testAppOrigin)
      .set('Cookie', [`vip_admin_session=${superAdminSessionToken}`])
      .send({ email: 'new_admin@example.com', role: 'SUPER_ADMIN' })
      .expect(400);
  });
});
