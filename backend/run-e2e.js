/**
 * VIP NAILS & SPA — Showcase Safe E2E Test Launcher
 *
 * Enforces strict fail-closed safety preflight before launching Jest E2E tests:
 * 1. Resolves and validates target database URL before ANY child process starts.
 * 2. Requires postgresql: or postgres: protocol.
 * 3. Requires strictly local loopback host: localhost, 127.0.0.1, ::1, [::1].
 * 4. Requires exact database name: vipnails_test.
 * 5. Strictly rejects remote databases, staging names, production names, and malformed URLs.
 * 6. Synchronizes BOTH process.env.DATABASE_URL and process.env.TEST_DATABASE_URL to the
 *    exact validated URL so Prisma Client and TestDatabaseGuard always connect to the same target.
 * 7. Never runs migrations or db push automatically (user must push schema separately).
 * 8. If preflight fails, Jest is NEVER spawned.
 * 9. Explicitly sets working directory (cwd: __dirname) and propagates exit codes/signals cleanly.
 * 10. Hands off to Jest with validated environment, where TestDatabaseGuard acts as an independent 2nd layer.
 */

const path = require('path');
const { spawnSync } = require('child_process');
const {
  assertSafeTestDatabaseUrl,
  sanitizeUrl,
  DEFAULT_TEST_DATABASE_URL,
} = require('./test/helpers/test-database-guard.cjs');

console.log('======================================================');
console.log('VIP NAILS & SPA — Showcase E2E Test Runner Preflight');
console.log('======================================================');

// 1. Resolve target database URL (precedence: TEST_DATABASE_URL > DATABASE_URL > DEFAULT)
const rawUrl = (
  process.env.TEST_DATABASE_URL ||
  process.env.DATABASE_URL ||
  DEFAULT_TEST_DATABASE_URL
).trim();

if (!rawUrl) {
  console.error('\nFATAL: DATABASE_URL is missing or empty.');
  console.error('Please configure DATABASE_URL pointing to local "vipnails_test".\n');
  process.exit(1);
}

// 2. First Layer: Strict Fail-Closed Validation via TestDatabaseGuard
try {
  assertSafeTestDatabaseUrl(rawUrl, 'Showcase E2E Runner Preflight');
} catch (guardErr) {
  console.error('\n======================================================');
  console.error('FATAL: Test database validation failed before execution.');
  console.error(guardErr.message);
  console.error('======================================================\n');
  process.exit(1);
}

// 3. Second Layer: Showcase-Specific Strict Invariants
let parsed;
try {
  parsed = new URL(rawUrl);
} catch {
  console.error('\nFATAL: DATABASE_URL could not be parsed as a valid URL.\n');
  process.exit(1);
}

// Enforce loopback host only (disallowing remote or external docker hosts in showcase runner)
const allowedHosts = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);
if (!allowedHosts.has(parsed.hostname.toLowerCase())) {
  console.error(`\nFATAL: Host '${parsed.hostname}' is not permitted in Showcase.`);
  console.error('Only local loopback hosts (localhost, 127.0.0.1, ::1) are allowed.\n');
  process.exit(1);
}

// Enforce exact database name: vipnails_test (disallowing staging or production)
const dbName = parsed.pathname.replace(/^\/+/, '').split('/')[0].split('?')[0];
if (dbName !== 'vipnails_test') {
  console.error(`\nFATAL: Database '${dbName}' is not permitted in Showcase.`);
  console.error("Target database must be strictly and exactly 'vipnails_test'.\n");
  process.exit(1);
}

// 4. Synchronize Environment Variables
// Crucial: Overwrite BOTH DATABASE_URL and TEST_DATABASE_URL to guarantee that
// Prisma Client (which reads DATABASE_URL) and TestDatabaseGuard/E2E hooks
// (which read TEST_DATABASE_URL / DATABASE_URL) use the EXACT SAME validated URL.
process.env.DATABASE_URL = rawUrl;
process.env.TEST_DATABASE_URL = rawUrl;

console.log(`✓ Safe test database verified: ${sanitizeUrl(rawUrl)}`);
console.log('Launching Jest E2E test suite...\n');

// 5. Execute Jest Boundary
const extraArgs = process.argv.slice(2);
const jestArgs = ['--config', './test/jest-e2e.json', ...extraArgs];

const result = spawnSync('npx', ['jest', ...jestArgs], {
  cwd: __dirname,
  stdio: 'inherit',
  shell: true,
  env: process.env,
});

if (result.error) {
  console.error('\nFATAL: Failed to execute Jest child process:', result.error.message);
  process.exit(1);
}

if (result.signal) {
  process.kill(process.pid, result.signal);
}

process.exit(result.status ?? 0);
