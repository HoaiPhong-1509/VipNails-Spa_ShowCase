import * as path from 'node:path';
import { createRequire } from 'node:module';
import { assertPlaywrightTestDatabase } from './playwright-db-guard';
import type { E2ePrismaLike } from './e2e-lifecycle';

export interface E2ePrismaClient extends E2ePrismaLike {
  $disconnect: () => Promise<void>;
}

/**
 * Creates a PrismaClient bound strictly to the validated TEST_DATABASE_URL.
 * Never falls back to DATABASE_URL.
 */
export function createValidatedE2ePrismaClient(): E2ePrismaClient {
  const validatedUrl = assertPlaywrightTestDatabase(process.env.TEST_DATABASE_URL);
  const backendPrismaPath = path.resolve(
    __dirname,
    '../../../backend/node_modules/@prisma/client',
  );
  const localRequire = createRequire(__filename);
  const { PrismaClient } = localRequire(backendPrismaPath) as {
    PrismaClient: new (opts: {
      datasources: { db: { url: string } };
    }) => E2ePrismaClient;
  };

  return new PrismaClient({
    datasources: { db: { url: validatedUrl } },
  });
}

