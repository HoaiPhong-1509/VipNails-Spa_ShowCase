/**
 * VIP NAILS & SPA — Isolated Test Database Guard
 *
 * Enforces strict fail-closed security for E2E tests and test runners.
 * Prevents accidental execution against production, remote, or non-isolated databases.
 *
 * SECURITY INVARIANTS:
 * 1. Protocol must be postgresql: or postgres:
 * 2. Hostname must be in ALLOWED_TEST_HOSTS (localhost, 127.0.0.1, ::1, or isolated docker bridge)
 * 3. Database name must EXACTLY match ALLOWED_TEST_DB_NAMES ('vipnails_test', 'vipnails_staging')
 * 4. Passwords and credentials must never be leaked or logged
 * 5. Fail-closed: Throws TestDatabaseSecurityError immediately before any DB operation
 */

export interface ParseDatabaseUrlResult {
  ok: boolean;
  error?: string;
  code?: string;
  dbName?: string;
  host?: string;
  port?: number;
  sanitizedUrl?: string;
}

export const ALLOWED_TEST_DB_NAMES: readonly string[] = Object.freeze([
  'vipnails_test',
  'vipnails_staging',
]);

export const ALLOWED_TEST_HOSTS: readonly string[] = Object.freeze([
  'localhost',
  '127.0.0.1',
  '::1',
  '[::1]',
  'postgres',
  'staging-postgres',
  'vipnails_staging_pg',
]);

export const DEFAULT_TEST_DATABASE_URL =
  'postgresql://postgres:postgres@localhost:5432/vipnails_test?schema=public';

export class TestDatabaseSecurityError extends Error {
  readonly details: Record<string, unknown>;

  constructor(message: string, details: Record<string, unknown> = {}) {
    super(message);
    this.name = 'TestDatabaseSecurityError';
    this.details = details;
  }
}

export function sanitizeUrl(rawUrl?: string | null): string {
  if (!rawUrl || typeof rawUrl !== 'string') return '[INVALID_URL]';
  try {
    const u = new URL(rawUrl);
    if (u.password) u.password = '***';
    if (u.username) u.username = '***';
    return u.toString();
  } catch {
    return '[UNPARSEABLE_URL]';
  }
}

export function parseDatabaseUrlSafe(
  rawUrl?: string | null,
): ParseDatabaseUrlResult {
  if (!rawUrl || typeof rawUrl !== 'string' || !rawUrl.trim()) {
    return {
      ok: false,
      error: 'Database URL is empty or undefined.',
      code: 'EMPTY_URL',
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Syntax error';
    return {
      ok: false,
      error: `Database URL cannot be parsed as a valid URL: ${message}`,
      code: 'INVALID_URL_FORMAT',
    };
  }

  // 1. Protocol check
  const protocol = parsed.protocol.toLowerCase();
  if (protocol !== 'postgresql:' && protocol !== 'postgres:') {
    return {
      ok: false,
      error: `Invalid database protocol '${protocol}'. Expected 'postgresql:' or 'postgres:'.`,
      code: 'INVALID_PROTOCOL',
    };
  }

  // 2. Host check
  const hostname = parsed.hostname.toLowerCase();
  if (!hostname || !ALLOWED_TEST_HOSTS.includes(hostname)) {
    const hostDisplay = hostname || '[EMPTY]';
    return {
      ok: false,
      error: `Host '${hostDisplay}' is NOT in the test environment allowlist (${ALLOWED_TEST_HOSTS.join(', ')}). Remote and production hosts are strictly prohibited.`,
      code: 'DISALLOWED_HOST',
    };
  }

  // 3. Database Name check
  const pathPart = parsed.pathname
    .replace(/^\/+/, '')
    .split('/')[0]
    .split('?')[0];
  if (!pathPart || !ALLOWED_TEST_DB_NAMES.includes(pathPart)) {
    const dbDisplay = pathPart || '[EMPTY]';
    return {
      ok: false,
      error: `Database name '${dbDisplay}' is NOT in the allowed test database list (${ALLOWED_TEST_DB_NAMES.join(', ')}). Execution halted to protect persistent/production data.`,
      code: 'DISALLOWED_DB_NAME',
    };
  }

  // 4. Port check (if specified)
  const port = parsed.port ? parseInt(parsed.port, 10) : 5432;
  if (isNaN(port) || port < 1 || port > 65535) {
    return {
      ok: false,
      error: `Database port '${parsed.port}' is invalid.`,
      code: 'INVALID_PORT',
    };
  }

  return {
    ok: true,
    dbName: pathPart,
    host: hostname,
    port,
    sanitizedUrl: sanitizeUrl(rawUrl),
  };
}

export function assertSafeTestDatabaseUrl(
  rawUrl?: string | null,
  context = 'E2E Test',
): ParseDatabaseUrlResult {
  const result = parseDatabaseUrlSafe(rawUrl);
  if (!result.ok) {
    const sanitized = sanitizeUrl(rawUrl);
    const msg =
      `[SECURITY REJECTION] ${context}: Target database URL is rejected.\n` +
      `Reason: ${result.error} (Code: ${result.code})\n` +
      `Sanitized URL: ${sanitized}\n` +
      `Allowed Databases: ${ALLOWED_TEST_DB_NAMES.join(', ')}\n` +
      `Allowed Hosts: ${ALLOWED_TEST_HOSTS.join(', ')}\n` +
      `Safe Configuration Example: DATABASE_URL="postgresql://postgres:postgres@localhost:5432/vipnails_test?schema=public"`;
    throw new TestDatabaseSecurityError(msg, {
      code: result.code,
      sanitizedUrl: sanitized,
    });
  }
  return result;
}

export function getSafeTestDatabaseUrl(): string {
  const candidate =
    process.env.TEST_DATABASE_URL ||
    process.env.DATABASE_URL ||
    DEFAULT_TEST_DATABASE_URL;

  assertSafeTestDatabaseUrl(candidate, 'Runner/E2E Resolver');
  return candidate;
}
