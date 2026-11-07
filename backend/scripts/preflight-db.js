/**
 * VIP NAILS & SPA — Showcase Safe Database Preflight Validator
 * 
 * Standalone verification utility to check whether DATABASE_URL conforms to
 * Showcase loopback and database name invariants.
 *
 * NOTE: As an independent Node process, preflight-db.js cannot modify or export
 * environment variables to the parent shell. For applying Prisma schema changes,
 * use the unified launcher: 'npm run db:push' (backend/run-db-push.js) which validates
 * the target and spawns the local Prisma CLI within a single execution boundary.
 */

const fs = require('fs');
const path = require('path');

const ALLOWED_LOOPBACK_HOSTS = Object.freeze(new Set(['localhost', '127.0.0.1', '::1', '[::1]']));
const REQUIRED_DB_NAME = 'vipnails_test';

/**
 * Sanitizes database connection strings for safe logging by masking credentials.
 */
function sanitizeDatabaseUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return '[INVALID_URL]';
  try {
    const u = new URL(rawUrl.trim());
    if (u.password) u.password = '***';
    if (u.username) u.username = '***';
    return u.toString();
  } catch {
    return '[UNPARSEABLE_URL]';
  }
}

/**
 * Resolves effective DATABASE_URL with deterministic precedence and strict edge-case handling:
 * 1. process.env.DATABASE_URL (if explicitly defined in parent environment):
 *    - If empty or whitespace-only -> ABORT (do NOT fall back to .env)
 *    - If non-empty -> use that exact string (do NOT read .env)
 * 2. If DATABASE_URL is NOT defined in parent environment, search candidate .env files in order:
 *    a. backend/.env
 *    b. backend/prisma/.env
 *    c. workspaceRoot/.env (../.env)
 *    - If multiple files define conflicting non-matching URLs -> ABORT (fail-safe)
 *    - If a valid URL is found -> use that value
 * 3. If neither parent env nor .env files provide a usable URL -> ABORT
 * 
 * Returns { ok: boolean, url: string | null, source: string | null, error?: string, code?: string }
 */
function resolveEffectiveDatabaseUrl(backendDir, env = process.env) {
  // 1. Explicit parent environment variable check (case-insensitive for Windows)
  const envKey = Object.keys(env).find((k) => k.toUpperCase() === 'DATABASE_URL');
  if (envKey && env[envKey] !== undefined) {
    const raw = env[envKey];
    if (typeof raw !== 'string' || raw.trim() === '') {
      return {
        ok: false,
        url: null,
        source: `process.env.${envKey}`,
        error: `${envKey} is explicitly defined in the parent environment but is empty or whitespace-only. Fallback to .env is prohibited when an explicit environment variable is set.`,
        code: 'EXPLICIT_EMPTY_URL',
      };
    }
    return {
      ok: true,
      url: raw.trim(),
      source: `process.env.${envKey}`,
    };
  }

  // 2. Resolve from candidate .env files strictly within Showcase workspace
  const baseDir = backendDir || __dirname;
  const candidateEnvPaths = [
    path.resolve(baseDir, '.env'),
    path.resolve(baseDir, 'prisma', '.env'),
    path.resolve(baseDir, '..', '.env'),
  ];

  const foundUrls = [];

  for (const envPath of candidateEnvPaths) {
    if (fs.existsSync(envPath)) {
      try {
        const content = fs.readFileSync(envPath, 'utf8');
        for (const line of content.split(/\r?\n/)) {
          const trimmed = line.trim();
          if (trimmed.startsWith('#') || !trimmed.includes('=')) continue;
          const [k, ...rest] = trimmed.split('=');
          if (k.trim() === 'DATABASE_URL') {
            const val = rest.join('=').trim().replace(/^["']|["']$/g, '');
            if (val) {
              foundUrls.push({ url: val, source: envPath });
              break;
            }
          }
        }
      } catch {
        // Continue to next candidate
      }
    }
  }

  if (foundUrls.length === 0) {
    return {
      ok: false,
      url: null,
      source: null,
      error: 'DATABASE_URL is not defined in environment and no candidate .env file contained a valid DATABASE_URL.',
      code: 'MISSING_URL',
    };
  }

  // Check for conflicting duplicate .env definitions
  const firstUrl = foundUrls[0].url;
  for (let i = 1; i < foundUrls.length; i++) {
    if (foundUrls[i].url !== firstUrl) {
      return {
        ok: false,
        url: null,
        source: null,
        error: 'Conflicting DATABASE_URL values detected across candidate .env files. Please resolve conflicting .env files.',
        code: 'CONFLICTING_ENV_FILES',
      };
    }
  }

  return {
    ok: true,
    url: foundUrls[0].url,
    source: foundUrls[0].source,
  };
}

/**
 * Validates database URL against strict Showcase invariants:
 * - Non-empty string
 * - Valid WHATWG URL
 * - postgresql: or postgres: protocol
 * - strictly loopback host (localhost, 127.0.0.1, ::1, [::1])
 * - strictly required database name 'vipnails_test'
 */
function validateDatabaseUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string' || !rawUrl.trim()) {
    return { ok: false, error: 'DATABASE_URL is missing or empty' };
  }

  let parsed;
  try {
    parsed = new URL(rawUrl.trim());
  } catch (err) {
    return {
      ok: false,
      error: 'DATABASE_URL is not a valid URL: ' + (err ? err.message : 'Syntax error'),
    };
  }

  // 1. Protocol check
  const protocol = parsed.protocol.toLowerCase();
  if (protocol !== 'postgresql:' && protocol !== 'postgres:') {
    return {
      ok: false,
      error: "Protocol '" + protocol + "' is not supported. Must be postgresql: or postgres:",
    };
  }

  // 2. Loopback Host check
  const hostname = parsed.hostname.toLowerCase();
  if (!ALLOWED_LOOPBACK_HOSTS.has(hostname)) {
    return {
      ok: false,
      error: "Host '" + hostname + "' is not allowed. Only local loopback (localhost, 127.0.0.1, ::1) is permitted.",
    };
  }

  // 3. Exact Database Name check
  const dbName = parsed.pathname.replace(/^\/+|\/+$/g, '').split('?')[0];
  if (dbName !== REQUIRED_DB_NAME) {
    return {
      ok: false,
      error: "Database name '" + dbName + "' is not allowed. Target database must be strictly '" + REQUIRED_DB_NAME + "'.",
    };
  }

  return {
    ok: true,
    validatedUrl: rawUrl.trim(),
    sanitizedUrl: sanitizeDatabaseUrl(rawUrl),
    dbName,
    hostname,
    protocol,
  };
}

// Standalone execution entry point
if (require.main === module) {
  console.log('======================================================');
  console.log('VIP NAILS & SPA — Standalone Database Target Validator');
  console.log('======================================================');

  const resolved = resolveEffectiveDatabaseUrl(__dirname);
  if (!resolved.ok) {
    console.error('\nFATAL: Failed to resolve DATABASE_URL: ' + resolved.error);
    console.error('Please configure .env with DATABASE_URL="postgresql://postgres:postgres@localhost:5432/vipnails_test?schema=public"\n');
    process.exit(1);
  }

  const result = validateDatabaseUrl(resolved.url);
  if (!result.ok) {
    console.error('\nFATAL: Database preflight validation failed.');
    console.error('Reason: ' + result.error);
    console.error('Resolved Source: ' + resolved.source);
    console.error('Sanitized URL: ' + sanitizeDatabaseUrl(resolved.url) + '\n');
    process.exit(1);
  }

  console.log('\n✓ Database preflight passed: Target is safe local database "vipnails_test" on localhost.');
  console.log('  Resolved Source: ' + resolved.source);
  console.log('  Sanitized URL:   ' + result.sanitizedUrl);
  console.log('\nNOTE: preflight-db.js is a standalone validator and does not export environment variables to the parent shell.');
  console.log('To apply schema changes safely through the single execution boundary, run:');
  console.log('  npm run db:push  (or node run-db-push.js)\n');
  process.exit(0);
}

module.exports = {
  ALLOWED_LOOPBACK_HOSTS,
  REQUIRED_DB_NAME,
  sanitizeDatabaseUrl,
  resolveEffectiveDatabaseUrl,
  validateDatabaseUrl,
};
