import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { Server } from 'http';
import { AppModule } from '../src/app.module';
import { assertSafeTestDatabaseUrl } from './helpers/test-database-guard';

describe('ThrottlerGuard (e2e)', () => {
  let app: INestApplication;
  const testAppOrigin = 'http://localhost';

  beforeAll(async () => {
    // Fail-closed: Enforce isolated test database before bootstrap
    assertSafeTestDatabaseUrl(process.env.DATABASE_URL, 'throttler.e2e-spec');

    process.env.APP_ORIGIN = testAppOrigin;

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, transform: true }),
    );
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('should rate limit requests exceeding limit', async () => {
    // The public availability endpoint is configured for 30 requests / min.
    // Auth login is configured for 5 requests / min.

    // First 5 requests should get 400 (Bad Request because missing body), but NOT 429.
    for (let i = 0; i < 5; i++) {
      await request(app.getHttpServer() as Server)
        .post('/api/auth/login')
        .set('Origin', testAppOrigin)
        .send({})
        .expect(400);
    }

    // The 6th request should be rate limited (429)
    await request(app.getHttpServer() as Server)
      .post('/api/auth/login')
      .set('Origin', testAppOrigin)
      .send({})
      .expect(429);
  });
  it('should rate limit public booking endpoint specifically', async () => {
    // We send 5 booking requests to hit the 5/min limit.
    // They can be invalid payloads, they still count towards throttling.
    for (let i = 0; i < 5; i++) {
      await request(app.getHttpServer() as Server)
        .post('/api/public/appointments')
        .set('Origin', testAppOrigin)
        .send({})
        .expect(400); // 400 Bad Request due to validation pipe
    }

    // The 6th request should hit the 429 Too Many Requests limit
    await request(app.getHttpServer() as Server)
      .post('/api/public/appointments')
      .set('Origin', testAppOrigin)
      .send({})
      .expect(429);
  });
});
