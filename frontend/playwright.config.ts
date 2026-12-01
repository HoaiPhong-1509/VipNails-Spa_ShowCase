import * as fs from 'node:fs';
import * as path from 'node:path';
import { defineConfig, devices } from '@playwright/test';
import { assertPlaywrightTestDatabase } from './e2e/helpers/playwright-db-guard';

// Load only the root .env file relative to this config before running the DB guard.
// Node's process.loadEnvFile() preserves any existing process.env variables.
const rootEnvPath = path.resolve(__dirname, '..', '.env');
if (!fs.existsSync(rootEnvPath)) {
  throw new Error(
    '[PLAYWRIGHT CONFIG] Root .env file not found. Cannot load TEST_DATABASE_URL.',
  );
}
if (typeof process.loadEnvFile !== 'function') {
  throw new Error(
    '[PLAYWRIGHT CONFIG] process.loadEnvFile() is required (Node.js >= 20.12).',
  );
}
process.loadEnvFile(rootEnvPath);

// Fail-closed preflight: executes synchronously before any webServer starts.
const validatedTestDatabaseUrl = assertPlaywrightTestDatabase(
  process.env.TEST_DATABASE_URL,
);

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: 'list',
  use: {
    baseURL: 'http://localhost:3000',
    trace: 'on-first-retry',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: [
    {
      command: 'npm run start:dev',
      cwd: '../backend',
      url: 'http://localhost:3001/api/health',
      reuseExistingServer: false,
      timeout: 120_000,
      env: {
        DATABASE_URL: validatedTestDatabaseUrl,
        NODE_ENV: 'test',
        APP_ORIGIN: 'http://localhost:3000',
        PORT: '3001',
        AUTH_LOGIN_RATE_LIMIT: '1000',
        GLOBAL_RATE_LIMIT: '1000',
        NOTIFICATION_WORKER_ENABLED: 'true',
      },
    },
    {
      command: 'npm run dev',
      cwd: '.',
      url: 'http://localhost:3000',
      reuseExistingServer: false,
      timeout: 120_000,
      env: {
        NODE_ENV: 'test',
        API_URL: 'http://localhost:3001',
        NEXT_PUBLIC_API_URL: 'http://localhost:3001',
      },
    },
  ],
});

