/* eslint-disable @typescript-eslint/no-require-imports */
import { Controller, Get, INestApplication } from '@nestjs/common';
import { MODULE_METADATA } from '@nestjs/common/constants';
import { APP_GUARD } from '@nestjs/core';
import { Test, TestingModule } from '@nestjs/testing';
import { SkipThrottle, Throttle, ThrottlerModule } from '@nestjs/throttler';
import request from 'supertest';
import type { Server } from 'http';
import { AppModule } from '../../app.module';
import { AppThrottlerGuard } from './app-throttler.guard';

@Controller('probe')
class ProbeController {
  @Get('default')
  defaultRoute() {
    return { ok: true };
  }

  @Get('strict')
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  strictRoute() {
    return { ok: true };
  }

  @Get('skip')
  @SkipThrottle()
  skipRoute() {
    return { ok: true };
  }
}

async function createProbeApp(globalLimit: number): Promise<INestApplication> {
  const moduleFixture: TestingModule = await Test.createTestingModule({
    imports: [
      ThrottlerModule.forRoot([
        {
          ttl: 60000,
          limit: globalLimit,
        },
      ]),
    ],
    controllers: [ProbeController],
    providers: [
      {
        provide: APP_GUARD,
        useClass: AppThrottlerGuard,
      },
    ],
  }).compile();

  const app = moduleFixture.createNestApplication();
  await app.init();
  return app;
}

describe('Global throttler architecture', () => {
  describe('AppModule registration', () => {
    it('registers AppThrottlerGuard as the single global throttler guard', () => {
      const providers = Reflect.getMetadata(
        MODULE_METADATA.PROVIDERS,
        AppModule,
      ) as Array<{ provide: unknown; useClass: unknown }>;

      const throttlerGuards = providers.filter(
        (provider) =>
          provider.provide === APP_GUARD &&
          provider.useClass === AppThrottlerGuard,
      );

      expect(throttlerGuards).toHaveLength(1);
    });

    it('reads GLOBAL_RATE_LIMIT/GLOBAL_RATE_WINDOW_SECONDS with 100/60 defaults', () => {
      const originalLimit = process.env.GLOBAL_RATE_LIMIT;
      const originalWindow = process.env.GLOBAL_RATE_WINDOW_SECONDS;

      const readThrottlerOptions = (): Array<{
        ttl: number;
        limit: number;
      }> => {
        let options: Array<{ ttl: number; limit: number }> | undefined;

        jest.isolateModules(() => {
          const fresh =
            require('../../app.module') as typeof import('../../app.module');
          const imports = Reflect.getMetadata(
            MODULE_METADATA.IMPORTS,
            fresh.AppModule,
          ) as Array<{
            module?: { name?: string };
            providers?: Array<{ provide: unknown; useValue?: unknown }>;
          }>;

          const throttlerModule = imports.find(
            (entry) => entry.module?.name === 'ThrottlerModule',
          );
          const optionsProvider = throttlerModule?.providers?.find(
            (provider) => provider.provide === 'THROTTLER:MODULE_OPTIONS',
          );

          options = optionsProvider?.useValue as Array<{
            ttl: number;
            limit: number;
          }>;
        });

        if (!options) {
          throw new Error('Throttler module options were not registered');
        }
        return options;
      };

      try {
        delete process.env.GLOBAL_RATE_LIMIT;
        delete process.env.GLOBAL_RATE_WINDOW_SECONDS;
        expect(readThrottlerOptions()[0]).toEqual({ ttl: 60000, limit: 100 });

        process.env.GLOBAL_RATE_LIMIT = '7';
        process.env.GLOBAL_RATE_WINDOW_SECONDS = '120';
        expect(readThrottlerOptions()[0]).toEqual({ ttl: 120000, limit: 7 });
      } finally {
        if (originalLimit === undefined) {
          delete process.env.GLOBAL_RATE_LIMIT;
        } else {
          process.env.GLOBAL_RATE_LIMIT = originalLimit;
        }
        if (originalWindow === undefined) {
          delete process.env.GLOBAL_RATE_WINDOW_SECONDS;
        } else {
          process.env.GLOBAL_RATE_WINDOW_SECONDS = originalWindow;
        }
      }
    });
  });

  describe('global fallback limit', () => {
    let app: INestApplication;

    beforeAll(async () => {
      app = await createProbeApp(100);
    });

    afterAll(async () => {
      await app.close();
    });

    it('allows 100 requests and returns 429 on the 101st for an undecorated handler', async () => {
      const server = app.getHttpServer() as Server;

      const first = await request(server).get('/probe/default');
      expect(first.status).toBe(200);
      expect(first.headers['x-ratelimit-limit']).toBe('100');

      for (let i = 1; i < 100; i++) {
        const res = await request(server).get('/probe/default');
        expect(res.status).toBe(200);
      }

      const throttled = await request(server).get('/probe/default');
      expect(throttled.status).toBe(429);
    }, 15000);
  });

  describe('route-level @Throttle overrides', () => {
    let app: INestApplication;

    beforeAll(async () => {
      app = await createProbeApp(100);
    });

    afterAll(async () => {
      await app.close();
    });

    it('enforces 5/60s for @Throttle(5) with a single guard and no double counting', async () => {
      const server = app.getHttpServer() as Server;

      const first = await request(server).get('/probe/strict');
      expect(first.status).toBe(200);
      expect(first.headers['x-ratelimit-limit']).toBe('5');

      // If the global and a local guard both counted the request, the third
      // call would already be throttled. The fifth call must still succeed.
      for (let i = 1; i < 5; i++) {
        const res = await request(server).get('/probe/strict');
        expect(res.status).toBe(200);
      }

      const throttled = await request(server).get('/probe/strict');
      expect(throttled.status).toBe(429);
    });
  });

  describe('@SkipThrottle behaviour', () => {
    let app: INestApplication;

    beforeAll(async () => {
      app = await createProbeApp(100);
    });

    afterAll(async () => {
      await app.close();
    });

    it('never throttles a @SkipThrottle handler even above the global limit', async () => {
      const server = app.getHttpServer() as Server;

      for (let i = 0; i < 120; i++) {
        const res = await request(server).get('/probe/skip');
        expect(res.status).toBe(200);
      }
    }, 15000);
  });
});
