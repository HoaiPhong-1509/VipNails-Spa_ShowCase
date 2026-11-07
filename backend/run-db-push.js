/**
 * VIP NAILS & SPA — Showcase Safe Database Push Launcher
 *
 * Enforces a single fail-closed execution boundary for Prisma schema push:
 * 1. Prohibits caller command-line arguments (preventing --force-reset, --accept-data-loss, or --schema override).
 * 2. Fully redacts user input by never logging argument values or tokens (logs only argument count).
 * 3. Pins the exact absolute Showcase schema path (backend/prisma/schema.prisma) and validates its datasource.
 * 4. Resolves effective DATABASE_URL with strict precedence and rejects explicitly empty parent variables.
 * 5. Strictly validates that protocol is postgresql:/postgres:, host is loopback, and database name is 'vipnails_test'.
 * 6. Aborts immediately (exit 1) if any validation fails — Prisma is NEVER spawned.
 * 7. Resolves the locally installed Prisma CLI from backend/node_modules (never global, never npx).
 * 8. Normalizes environment variables for Windows: removes all case-insensitive variations of DATABASE_URL
 *    and TEST_DATABASE_URL, injecting exactly one authoritative DATABASE_URL into the child environment.
 * 9. Spawns Prisma CLI via process.execPath with shell: false, fixed arguments, and the sanitized child environment.
 * 10. Implements strict exit-code and signal propagation: checks result.error first, then result.signal,
 *     then result.status; never translates a null or undefined status into exit code 0.
 */

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const {
  resolveEffectiveDatabaseUrl,
  validateDatabaseUrl,
  sanitizeDatabaseUrl,
} = require('./scripts/preflight-db');

console.log('======================================================');
console.log('VIP NAILS & SPA — Showcase Safe Database Push Launcher');
console.log('======================================================');

const backendDir = __dirname;

// 1. Close CLI Argument Boundary: Prohibit any caller-supplied arguments (complete redaction)
const userArgs = process.argv.slice(2);
if (userArgs.length > 0) {
  console.error('\n======================================================');
  console.error('FATAL: Command-line arguments are prohibited for db:push.');
  console.error(`Received ${userArgs.length} unexpected argument(s).`);
  console.error('Caller-supplied options (flags, switches, schemas, or overrides) are not permitted.');
  console.error('The Showcase schema push launcher executes strictly with internal hardened parameters.');
  console.error('======================================================\n');
  process.exit(1);
}

// 2. Pin and Validate Showcase Schema Path
const schemaPath = path.resolve(backendDir, 'prisma', 'schema.prisma');
if (!fs.existsSync(schemaPath)) {
  console.error('\nFATAL: Showcase schema file was not found at expected path: ' + schemaPath);
  process.exit(1);
}

const schemaContent = fs.readFileSync(schemaPath, 'utf8');
if (
  !schemaContent.includes('provider = "postgresql"') ||
  !schemaContent.includes('url      = env("DATABASE_URL")')
) {
  console.error('\nFATAL: Showcase schema does not conform to required postgresql datasource definition.');
  process.exit(1);
}

// 3. Resolve Effective DATABASE_URL with Strict Precedence
const resolved = resolveEffectiveDatabaseUrl(backendDir);
if (!resolved.ok) {
  console.error('\n======================================================');
  console.error('FATAL: Failed to resolve DATABASE_URL.');
  console.error('Reason: ' + resolved.error);
  console.error('Please configure .env with DATABASE_URL="postgresql://postgres:postgres@localhost:5432/vipnails_test?schema=public"');
  console.error('======================================================\n');
  process.exit(1);
}

// 4. Fail-Closed Target Validation
const validation = validateDatabaseUrl(resolved.url);
if (!validation.ok) {
  console.error('\n======================================================');
  console.error('FATAL: Database preflight validation failed.');
  console.error('Reason: ' + validation.error);
  console.error('Resolved Source: ' + resolved.source);
  console.error('Sanitized URL: ' + sanitizeDatabaseUrl(resolved.url));
  console.error('======================================================\n');
  process.exit(1);
}

const validatedUrl = validation.validatedUrl;
console.log(`✓ Safe database target verified: ${validation.sanitizedUrl}`);
console.log(`  Source: ${resolved.source}`);
console.log(`  Pinned Schema: ${schemaPath}`);

// 5. Resolve Local Prisma CLI
function resolveLocalPrismaCli(dir) {
  const candidates = [
    path.resolve(dir, 'node_modules', 'prisma', 'build', 'index.js'),
    path.resolve(dir, '..', 'node_modules', 'prisma', 'build', 'index.js'),
  ];

  for (const c of candidates) {
    if (fs.existsSync(c)) {
      return c;
    }
  }

  try {
    const resolvedPath = require.resolve('prisma/build/index.js', { paths: [dir] });
    if (resolvedPath && fs.existsSync(resolvedPath)) {
      return resolvedPath;
    }
  } catch {
    // Continue
  }

  return null;
}

const prismaCliPath = resolveLocalPrismaCli(backendDir);
if (!prismaCliPath) {
  console.error('\n======================================================');
  console.error('FATAL: Local Prisma CLI not found in backend/node_modules.');
  console.error("Please run 'npm ci' inside the backend directory first.");
  console.error('Showcase strictly prohibits global Prisma or downloading via npx.');
  console.error('======================================================\n');
  process.exit(1);
}

console.log(`✓ Local Prisma CLI resolved: ${prismaCliPath}`);
console.log('Executing Prisma db push with fixed parameters...\n');

// 6. Construct Child Environment (Windows case-insensitive normalization)
const childEnv = {};
for (const [key, val] of Object.entries(process.env)) {
  const upperKey = key.toUpperCase();
  if (upperKey !== 'DATABASE_URL' && upperKey !== 'TEST_DATABASE_URL') {
    childEnv[key] = val;
  }
}
childEnv.DATABASE_URL = validatedUrl;

// 7. Spawn Local Prisma CLI with Fixed Argument List (No user args, shell: false)
const spawnArgs = [prismaCliPath, 'db', 'push', '--schema', schemaPath];

const result = spawnSync(process.execPath, spawnArgs, {
  cwd: backendDir,
  stdio: 'inherit',
  shell: false,
  env: childEnv,
});

// 8. Strict Exit and Failure Handling:
// Case C: Spawn failure (result.error is present)
if (result.error) {
  console.error('\nFATAL: Failed to spawn Prisma child process: ' + result.error.message);
  process.exit(1);
}

// Case D: Terminated by signal (result.signal is present)
if (result.signal) {
  console.error(`\nFATAL: Prisma child process terminated by signal: ${result.signal}`);
  try {
    process.kill(process.pid, result.signal);
  } catch {
    process.exit(1);
  }
  // If still running after process.kill, force non-zero exit
  process.exit(1);
}

// Case A & B: Valid integer exit status
if (typeof result.status === 'number') {
  process.exit(result.status);
}

// Indeterminate completion state fallback: never exit 0
console.error('\nFATAL: Prisma process completed with indeterminate status.');
process.exit(1);
