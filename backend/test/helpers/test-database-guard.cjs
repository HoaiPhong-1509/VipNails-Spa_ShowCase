/**
 * VIP NAILS & SPA — Isolated Test Database Guard (CommonJS Runner Helper)
 *
 * Enforces strict fail-closed security for E2E tests and test runners.
 * Prevents accidental execution against production, remote, or non-isolated databases.
 */

const ALLOWED_TEST_DB_NAMES = Object.freeze([
  'vipnails_test',
  'vipnails_staging',
]);

const ALLOWED_TEST_HOSTS = Object.freeze([
  'localhost',
  '127.0.0.1',
  '::1',
  '[::1]',
  'postgres',
  'staging-postgres',
  'vipnails_staging_pg',
]);

const DEFAULT_TEST_DATABASE_URL =
  'postgresql://postgres:postgres@localhost:5432/vipnails_test?schema=public';

class TestDatabaseSecurityError extends Error {
  constructor(message, details = {}) {
    super(message);
    this.name = 'TestDatabaseSecurityError';
    this.details = details;
  }
}

function sanitizeUrl(rawUrl) {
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

function parseDatabaseUrlSafe(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string' || !rawUrl.trim()) {
    return {
      ok: false,
      error: 'Database URL is empty or undefined.',
      code: 'EMPTY_URL',
    };
  }

  let parsed;
  try {
    parsed = new URL(rawUrl.trim());
  } catch (err) {
    return {
      ok: false,
      error: 'Database URL cannot be parsed as a valid URL: ' + (err ? err.message : 'Syntax error'),
      code: 'INVALID_URL_FORMAT',
    };
  }

  // 1. Protocol check
  const protocol = parsed.protocol.toLowerCase();
  if (protocol !== 'postgresql:' && protocol !== 'postgres:') {
    return {
      ok: false,
      error: "Invalid database protocol '" + protocol + "'. Expected 'postgresql:' or 'postgres:'.",
      code: 'INVALID_PROTOCOL',
    };
  }

  // 2. Host check
  const hostname = parsed.hostname.toLowerCase();
  if (!hostname || !ALLOWED_TEST_HOSTS.includes(hostname)) {
    const hostDisplay = hostname || '[EMPTY]';
    return {
      ok: false,
      error: "Host '" + hostDisplay + "' is NOT in the test environment allowlist (" + ALLOWED_TEST_HOSTS.join(', ') + "). Remote and production hosts are strictly prohibited.",
      code: 'DISALLOWED_HOST',
    };
  }

  // 3. Database Name check
  const pathPart = parsed.pathname.replace(/^\/+/, '').split('/')[0].split('?')[0];
  if (!pathPart || !ALLOWED_TEST_DB_NAMES.includes(pathPart)) {
    const dbDisplay = pathPart || '[EMPTY]';
    return {
      ok: false,
      error: "Database name '" + dbDisplay + "' is NOT in the allowed test database list (" + ALLOWED_TEST_DB_NAMES.join(', ') + "). Execution halted to protect persistent/production data.",
      code: 'DISALLOWED_DB_NAME',
    };
  }

  // 4. Port check (if specified)
  const port = parsed.port ? parseInt(parsed.port, 10) : 5432;
  if (isNaN(port) || port < 1 || port > 65535) {
    return {
      ok: false,
      error: "Database port '" + parsed.port + "' is invalid.",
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

function assertSafeTestDatabaseUrl(rawUrl, context = 'E2E Test') {
  const result = parseDatabaseUrlSafe(rawUrl);
  if (!result.ok) {
    const sanitized = sanitizeUrl(rawUrl);
    const msg =
      '[SECURITY REJECTION] ' + context + ': Target database URL is rejected.\n' +
      'Reason: ' + result.error + ' (Code: ' + result.code + ')\n' +
      'Sanitized URL: ' + sanitized + '\n' +
      'Allowed Databases: ' + ALLOWED_TEST_DB_NAMES.join(', ') + '\n' +
      'Allowed Hosts: ' + ALLOWED_TEST_HOSTS.join(', ') + '\n' +
      'Safe Configuration Example: DATABASE_URL="postgresql://postgres:postgres@localhost:5432/vipnails_test?schema=public"';
    throw new TestDatabaseSecurityError(msg, {
      code: result.code,
      sanitizedUrl: sanitized,
    });
  }
  return result;
}

function getSafeTestDatabaseUrl() {
  const candidate =
    process.env.TEST_DATABASE_URL ||
    process.env.DATABASE_URL ||
    DEFAULT_TEST_DATABASE_URL;

  assertSafeTestDatabaseUrl(candidate, 'Runner/E2E Resolver');
  return candidate;
}

module.exports = {
  ALLOWED_TEST_DB_NAMES,
  ALLOWED_TEST_HOSTS,
  DEFAULT_TEST_DATABASE_URL,
  TestDatabaseSecurityError,
  sanitizeUrl,
  parseDatabaseUrlSafe,
  assertSafeTestDatabaseUrl,
  getSafeTestDatabaseUrl,
};
