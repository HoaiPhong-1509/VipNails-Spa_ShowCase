import { assertSafeTestDatabaseUrl } from '../../../backend/test/helpers/test-database-guard.cjs';

/**
 * Strict Playwright-only database guard.
 *
 * Executes synchronously before any Playwright webServer starts.
 * Enforces:
 * 1. NODE_ENV !== 'production'
 * 2. Missing or empty TEST_DATABASE_URL is rejected (never falls back to DATABASE_URL)
 * 3. Shared structural guard (PostgreSQL protocol, local host allowlist, port)
 * 4. Database name must be strictly 'vipnails_test' (staging is forbidden for browser E2E)
 */
export function assertPlaywrightTestDatabase(rawUrl?: string | null): string {
  if (process.env.NODE_ENV === 'production') {
    throw new Error(
      '[PLAYWRIGHT GUARD] NODE_ENV=production is strictly forbidden for browser E2E.',
    );
  }

  if (!rawUrl || typeof rawUrl !== 'string' || !rawUrl.trim()) {
    throw new Error(
      '[PLAYWRIGHT GUARD] TEST_DATABASE_URL is required and cannot be empty.',
    );
  }

  assertSafeTestDatabaseUrl(rawUrl, 'Playwright E2E');

  const parsed = new URL(rawUrl.trim());
  const dbName = parsed.pathname.replace(/^\/+/, '').split('/')[0].split('?')[0];
  if (dbName !== 'vipnails_test') {
    throw new Error(
      `[PLAYWRIGHT GUARD] Database '${dbName}' rejected. Browser E2E requires strictly 'vipnails_test'.`,
    );
  }

  return rawUrl.trim();
}

