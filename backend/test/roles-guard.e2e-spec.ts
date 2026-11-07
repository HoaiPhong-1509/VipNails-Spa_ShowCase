import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { Server } from 'http';
import { AppModule } from '../src/app.module';
import { PrismaClient, Role } from '@prisma/client';
import * as crypto from 'crypto';
import cookieParser from 'cookie-parser';
import { assertSafeTestDatabaseUrl } from './helpers/test-database-guard';

describe('RBAC RolesGuard (e2e) — Showcase Version', () => {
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
  let settingsId: string;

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
      where: { email: 'owner-test@example.test' },
      update: { role: Role.SUPER_ADMIN },
      create: {
        email: 'owner-test@example.test',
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
    ownerCookie = 'vip_admin_session=' + ownerSessionToken;

    // 2. Create ADMIN
    const dev = await prisma.adminUser.upsert({
      where: { email: 'dev-test@example.test' },
      update: { role: Role.ADMIN },
      create: {
        email: 'dev-test@example.test',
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
    devCookie = 'vip_admin_session=' + devSessionToken;

    // 3. Create MANAGER
    const manager = await prisma.adminUser.upsert({
      where: { email: 'manager-test@example.test' },
      update: { role: Role.MANAGER },
      create: {
        email: 'manager-test@example.test',
        passwordHash: 'dummy',
        role: Role.MANAGER,
      },
    });
    managerId = manager.id;
    managerSessionToken = crypto.randomBytes(32).toString('hex');
    await prisma.session.create({
      data: {
        adminUserId: manager.id,
        tokenHash: crypto
          .createHash('sha256')
          .update(managerSessionToken)
          .digest('hex'),
        expiresAt: new Date(Date.now() + 1000 * 60 * 60),
      },
    });
    managerCookie = 'vip_admin_session=' + managerSessionToken;

    // 4. Ensure dedicated BusinessSettings exists for role authorization testing
    const settings = await prisma.businessSettings.upsert({
      where: { isSingleton: true },
      update: {},
      create: {
        businessName: 'Roles Guard Test Business',
        timezone: 'America/New_York',
        isSingleton: true,
      },
    });
    settingsId = settings.id;
  });

  afterAll(async () => {
    try {
      if (prisma) {
        await prisma.session.deleteMany({
          where: { adminUserId: { in: [ownerId, devId, managerId] } },
        });
        await prisma.adminUser.deleteMany({
          where: { id: { in: [ownerId, devId, managerId] } },
        });
        if (settingsId) {
          await prisma.businessSettings.deleteMany({
            where: { id: settingsId },
          });
        }
      }
    } finally {
      await prisma?.$disconnect();
      if (app) {
        await app.close();
      }
    }
  });

  it('unauthenticated request is rejected with 401', () => {
    return request(app.getHttpServer() as Server)
      .get('/api/admin/business-settings')
      .expect(401);
  });

  it('SUPER_ADMIN authenticated can access business settings (200)', () => {
    return request(app.getHttpServer() as Server)
      .get('/api/admin/business-settings')
      .set('Cookie', ownerCookie)
      .expect(200);
  });

  it('ADMIN authenticated can access business settings (200)', () => {
    return request(app.getHttpServer() as Server)
      .get('/api/admin/business-settings')
      .set('Cookie', devCookie)
      .expect(200);
  });

  it('MANAGER authenticated is forbidden from business settings (403)', () => {
    return request(app.getHttpServer() as Server)
      .get('/api/admin/business-settings')
      .set('Cookie', managerCookie)
      .expect(403);
  });
});
