import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { Server } from 'http';
import { AppModule } from '../src/app.module';
import { PrismaClient, Role } from '@prisma/client';
import * as crypto from 'crypto';
import cookieParser from 'cookie-parser';
import { assertSafeTestDatabaseUrl } from './helpers/test-database-guard';

describe('RBAC RolesGuard (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let ownerSessionToken: string;
  let devSessionToken: string;
  let ownerCookie: string;
  let devCookie: string;
  let ownerId: string;
  let devId: string;

  let managerSessionToken: string;
  let managerCookie: string;
  let managerId: string;

  beforeAll(async () => {
    // 0. Fail-closed: Enforce isolated test database before any connection or compilation
    assertSafeTestDatabaseUrl(process.env.DATABASE_URL, 'roles-guard.e2e-spec');
    prisma = new PrismaClient();

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.use(cookieParser());
    app.setGlobalPrefix('api');
    await app.init();

    // 1. Create SUPER_ADMIN
    const owner = await prisma.adminUser.upsert({
      where: { email: 'owner-test@example.com' },
      update: { role: Role.SUPER_ADMIN },
      create: {
        email: 'owner-test@example.com',
        passwordHash: 'dummy',
        role: Role.SUPER_ADMIN,
      },
    });
    ownerId = owner.id;
    ownerSessionToken = crypto.randomBytes(32).toString('hex');
    await prisma.session.create({
      data: {
        adminUserId: owner.id,
        tokenHash: crypto
          .createHash('sha256')
          .update(ownerSessionToken)
          .digest('hex'),
        expiresAt: new Date(Date.now() + 1000 * 60 * 60),
      },
    });
    ownerCookie = `vip_admin_session=${ownerSessionToken}`;

    // 2. Create ADMIN
    const dev = await prisma.adminUser.upsert({
      where: { email: 'dev-test@example.com' },
      update: { role: Role.ADMIN },
      create: {
        email: 'dev-test@example.com',
        passwordHash: 'dummy',
        role: Role.ADMIN,
      },
    });
    devId = dev.id;
    devSessionToken = crypto.randomBytes(32).toString('hex');
    await prisma.session.create({
      data: {
        adminUserId: dev.id,
        tokenHash: crypto
          .createHash('sha256')
          .update(devSessionToken)
          .digest('hex'),
        expiresAt: new Date(Date.now() + 1000 * 60 * 60),
      },
    });
    devCookie = `vip_admin_session=${devSessionToken}`;

    // 3. Create MANAGER
    const mgr = await prisma.adminUser.upsert({
      where: { email: 'manager-test@example.com' },
      update: { role: Role.MANAGER },
      create: {
        email: 'manager-test@example.com',
        passwordHash: 'dummy',
        role: Role.MANAGER,
      },
    });
    managerId = mgr.id;
    managerSessionToken = crypto.randomBytes(32).toString('hex');
    await prisma.session.create({
      data: {
        adminUserId: mgr.id,
        tokenHash: crypto
          .createHash('sha256')
          .update(managerSessionToken)
          .digest('hex'),
        expiresAt: new Date(Date.now() + 1000 * 60 * 60),
      },
    });
    managerCookie = `vip_admin_session=${managerSessionToken}`;
  });

  afterAll(async () => {
    await prisma.session.deleteMany({
      where: { adminUserId: { in: [ownerId, devId, managerId] } },
    });
    await prisma.adminUser.deleteMany({
      where: { id: { in: [ownerId, devId, managerId] } },
    });
    await prisma.$disconnect();
    await app.close();
  });

  it('SUPER_ADMIN authenticated and can access monitoring', () => {
    return request(app.getHttpServer() as Server)
      .get('/api/admin/monitoring/health')
      .set('Cookie', ownerCookie)
      .expect(200)
      .expect((res: request.Response) => {
        expect((res.body as Record<string, unknown>).status).toBe('up');
      });
  });

  it('ADMIN authenticated is forbidden from monitoring (403)', () => {
    return request(app.getHttpServer() as Server)
      .get('/api/admin/monitoring/health')
      .set('Cookie', devCookie)
      .expect(403);
  });

  it('MANAGER authenticated is forbidden from monitoring (403)', () => {
    return request(app.getHttpServer() as Server)
      .get('/api/admin/monitoring/health')
      .set('Cookie', managerCookie)
      .expect(403);
  });

  it('ADMIN can access Operations (Kiosk) and Administration (Business Settings)', async () => {
    await request(app.getHttpServer() as Server)
      .get('/api/admin/kiosk/devices')
      .set('Cookie', devCookie)
      .expect(200);

    await request(app.getHttpServer() as Server)
      .get('/api/admin/business-settings')
      .set('Cookie', devCookie)
      .expect(200);
  });

  it('MANAGER is forbidden from Operations (Kiosk) (403)', () => {
    return request(app.getHttpServer() as Server)
      .get('/api/admin/kiosk/devices')
      .set('Cookie', managerCookie)
      .expect(403);
  });

  it('MANAGER is forbidden from Administration (Business Settings) (403)', () => {
    return request(app.getHttpServer() as Server)
      .get('/api/admin/business-settings')
      .set('Cookie', managerCookie)
      .expect(403);
  });

  it('MANAGER can access Workspace (Appointments)', () => {
    return request(app.getHttpServer() as Server)
      .get('/api/admin/appointments')
      .set('Cookie', managerCookie)
      .expect(200);
  });

  it('Unauthenticated user receives 401', () => {
    return request(app.getHttpServer() as Server)
      .get('/api/admin/monitoring/health')
      .expect(401);
  });
});
