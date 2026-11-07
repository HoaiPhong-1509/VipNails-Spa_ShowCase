import { spawnSync } from 'child_process';
import * as path from 'path';
import { createRequire } from 'module';
import {
  ALLOWED_TEST_DB_NAMES,
  ALLOWED_TEST_HOSTS,
  DEFAULT_TEST_DATABASE_URL,
  TestDatabaseSecurityError,
  parseDatabaseUrlSafe,
  assertSafeTestDatabaseUrl,
  getSafeTestDatabaseUrl,
  sanitizeUrl,
} from '../../test/helpers/test-database-guard';

interface CjsDatabaseGuard {
  ALLOWED_TEST_DB_NAMES: readonly string[];
  ALLOWED_TEST_HOSTS: readonly string[];
  DEFAULT_TEST_DATABASE_URL: string;
  TestDatabaseSecurityError: typeof TestDatabaseSecurityError;
  sanitizeUrl: (rawUrl: string | null | undefined) => string;
  parseDatabaseUrlSafe: (rawUrl: string | null | undefined) => {
    ok: boolean;
    error?: string;
    code?: string;
    dbName?: string;
    host?: string;
    port?: number;
    sanitizedUrl?: string;
  };
  assertSafeTestDatabaseUrl: (urlStr?: string | null, caller?: string) => void;
  getSafeTestDatabaseUrl: () => string;
}

const req = createRequire(__filename);
const cjs = req(
  '../../test/helpers/test-database-guard.cjs',
) as unknown as CjsDatabaseGuard;

describe('TestDatabaseGuard — E2E Database Safety Hardening (Phase 4A.2)', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = { ...originalEnv };
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  describe('URL Sanitization (zero password/credential leakage)', () => {
    it('masks username and password in connection strings', () => {
      const sanitized = sanitizeUrl(
        'postgresql://admin:super_secret_password_123@localhost:5432/vipnails_test?schema=public',
      );
      expect(sanitized).not.toContain('super_secret_password_123');
      expect(sanitized).not.toContain('admin:');
      expect(sanitized).toContain('***:***@localhost:5432/vipnails_test');
    });

    it('handles non-string or malformed inputs without throwing', () => {
      expect(sanitizeUrl(null)).toBe('[INVALID_URL]');
      expect(sanitizeUrl(undefined)).toBe('[INVALID_URL]');
      expect(sanitizeUrl('not a valid url')).toBe('[UNPARSEABLE_URL]');
    });
  });

  describe('Protocol Enforcement', () => {
    it('accepts postgresql: protocol', () => {
      const res = parseDatabaseUrlSafe(
        'postgresql://postgres:postgres@localhost:5432/vipnails_test',
      );
      expect(res.ok).toBe(true);
    });

    it('accepts postgres: protocol alias', () => {
      const res = parseDatabaseUrlSafe(
        'postgres://postgres:postgres@localhost:5432/vipnails_test',
      );
      expect(res.ok).toBe(true);
    });

    it('rejects non-postgres protocols', () => {
      const protocols = ['mysql', 'mariadb', 'mongodb', 'redis', 'http'];
      for (const proto of protocols) {
        const res = parseDatabaseUrlSafe(
          `${proto}://localhost:5432/vipnails_test`,
        );
        expect(res.ok).toBe(false);
        expect(res.code).toBe('INVALID_PROTOCOL');
      }
    });
  });

  describe('Host and Environment Allowlist', () => {
    it('accepts localhost', () => {
      const res = parseDatabaseUrlSafe(
        'postgresql://postgres:postgres@localhost:5432/vipnails_test',
      );
      expect(res.ok).toBe(true);
      expect(res.host).toBe('localhost');
    });

    it('accepts 127.0.0.1 and IPv6 loopback', () => {
      const res1 = parseDatabaseUrlSafe(
        'postgresql://postgres:postgres@127.0.0.1:5432/vipnails_test',
      );
      expect(res1.ok).toBe(true);
      expect(res1.host).toBe('127.0.0.1');

      const res2 = parseDatabaseUrlSafe(
        'postgresql://postgres:postgres@[::1]:5432/vipnails_test',
      );
      expect(res2.ok).toBe(true);
    });

    it('accepts isolated docker container hostnames', () => {
      const dockerHosts = [
        'postgres',
        'staging-postgres',
        'vipnails_staging_pg',
      ];
      for (const host of dockerHosts) {
        const res = parseDatabaseUrlSafe(
          `postgresql://postgres:postgres@${host}:5432/vipnails_test`,
        );
        expect(res.ok).toBe(true);
        expect(res.host).toBe(host);
      }
    });

    it('strictly REJECTS production domains and remote hostnames', () => {
      const forbiddenHosts = [
        'vipnailsshelby.com',
        'db.internal.vipnails.local',
        'prod.db.vipnails.com',
        'aws.rds.amazonaws.com',
        'supabase.co',
        'neon.tech',
        '10.0.0.1',
        '192.168.1.100',
        '203.0.113.1',
      ];

      for (const host of forbiddenHosts) {
        const res = parseDatabaseUrlSafe(
          `postgresql://postgres:postgres@${host}:5432/vipnails_test`,
        );
        expect(res.ok).toBe(false);
        expect(res.code).toBe('DISALLOWED_HOST');
        expect(res.error).toContain(
          'Remote and production hosts are strictly prohibited',
        );
      }
    });
  });

  describe('Exact Database Name Allowlist', () => {
    it('accepts vipnails_test', () => {
      const res = parseDatabaseUrlSafe(
        'postgresql://postgres:postgres@localhost:5432/vipnails_test',
      );
      expect(res.ok).toBe(true);
      expect(res.dbName).toBe('vipnails_test');
    });

    it('accepts vipnails_staging', () => {
      const res = parseDatabaseUrlSafe(
        'postgresql://postgres:postgres@localhost:5433/vipnails_staging?schema=public',
      );
      expect(res.ok).toBe(true);
      expect(res.dbName).toBe('vipnails_staging');
    });

    it('strictly REJECTS production database names', () => {
      const forbiddenDbs = [
        'vipnails',
        'vipnails_prod',
        'vipnails_production',
        'postgres',
        'production',
      ];

      for (const db of forbiddenDbs) {
        const res = parseDatabaseUrlSafe(
          `postgresql://postgres:postgres@localhost:5432/${db}`,
        );
        expect(res.ok).toBe(false);
        expect(res.code).toBe('DISALLOWED_DB_NAME');
      }
    });

    it('does NOT permit partial matches or substrings containing test/staging', () => {
      const partialMatches = [
        'vipnails_test_production',
        'production_test',
        'my_test_db',
        'staging_vipnails_live',
        'test',
        'staging',
      ];

      for (const db of partialMatches) {
        const res = parseDatabaseUrlSafe(
          `postgresql://postgres:postgres@localhost:5432/${db}`,
        );
        expect(res.ok).toBe(false);
        expect(res.code).toBe('DISALLOWED_DB_NAME');
      }
    });
  });

  describe('Port Validation', () => {
    it('accepts standard 5432 and alternate staging port 5433', () => {
      const res1 = parseDatabaseUrlSafe(
        'postgresql://postgres:postgres@localhost:5432/vipnails_test',
      );
      expect(res1.ok).toBe(true);
      expect(res1.port).toBe(5432);

      const res2 = parseDatabaseUrlSafe(
        'postgresql://postgres:postgres@localhost:5433/vipnails_staging',
      );
      expect(res2.ok).toBe(true);
      expect(res2.port).toBe(5433);
    });

    it('defaults to 5432 when port is omitted', () => {
      const res = parseDatabaseUrlSafe(
        'postgresql://postgres:postgres@localhost/vipnails_test',
      );
      expect(res.ok).toBe(true);
      expect(res.port).toBe(5432);
    });

    it('rejects invalid ports', () => {
      const res = parseDatabaseUrlSafe(
        'postgresql://postgres:postgres@localhost:99999/vipnails_test',
      );
      expect(res.ok).toBe(false);
      expect(['INVALID_PORT', 'INVALID_URL_FORMAT']).toContain(res.code);
    });
  });

  describe('assertSafeTestDatabaseUrl (Fail-Closed Gate)', () => {
    it('does not throw on valid test database URL', () => {
      expect(() =>
        assertSafeTestDatabaseUrl(
          'postgresql://postgres:postgres@localhost:5432/vipnails_test',
        ),
      ).not.toThrow();
    });

    it('throws TestDatabaseSecurityError without leaking raw password', () => {
      const badUrl =
        'postgresql://root:supersecret12345@production.vipnails.com:5432/vipnails';

      try {
        assertSafeTestDatabaseUrl(badUrl, 'Test Unit');
        fail('Should have thrown TestDatabaseSecurityError');
      } catch (err) {
        expect(err).toBeInstanceOf(TestDatabaseSecurityError);
        const securityErr = err as TestDatabaseSecurityError;
        expect(securityErr.message).toContain('[SECURITY REJECTION]');
        expect(securityErr.message).not.toContain('supersecret12345');
        expect(securityErr.message).toContain(
          '***:***@production.vipnails.com:5432/vipnails',
        );
      }
    });

    it('fails closed on empty string or null', () => {
      expect(() => assertSafeTestDatabaseUrl('')).toThrow(
        TestDatabaseSecurityError,
      );
      expect(() => assertSafeTestDatabaseUrl(null)).toThrow(
        TestDatabaseSecurityError,
      );
    });
  });

  describe('getSafeTestDatabaseUrl (Resolver Precedence)', () => {
    it('uses TEST_DATABASE_URL when safely provided', () => {
      process.env.TEST_DATABASE_URL =
        'postgresql://postgres:postgres@localhost:5433/vipnails_staging?schema=public';
      process.env.DATABASE_URL =
        'postgresql://user:pass@remote:5432/vipnails_production';

      const url = getSafeTestDatabaseUrl();
      expect(url).toBe(process.env.TEST_DATABASE_URL);
    });

    it('throws immediately if TEST_DATABASE_URL is unsafe and does NOT silently fallback', () => {
      process.env.TEST_DATABASE_URL =
        'postgresql://user:pass@remote.domain.com:5432/vipnails_prod';
      process.env.DATABASE_URL = DEFAULT_TEST_DATABASE_URL;

      expect(() => getSafeTestDatabaseUrl()).toThrow(TestDatabaseSecurityError);
    });

    it('uses validated DATABASE_URL when TEST_DATABASE_URL is unset and DATABASE_URL is safe', () => {
      delete process.env.TEST_DATABASE_URL;
      process.env.DATABASE_URL =
        'postgresql://postgres:postgres@localhost:5432/vipnails_test?schema=public';

      const url = getSafeTestDatabaseUrl();
      expect(url).toBe(process.env.DATABASE_URL);
    });

    it('rejects if DATABASE_URL is unsafe and falls back to nothing', () => {
      delete process.env.TEST_DATABASE_URL;
      process.env.DATABASE_URL =
        'postgresql://user:pass@remote:5432/vipnails_production';

      expect(() => getSafeTestDatabaseUrl()).toThrow(TestDatabaseSecurityError);
    });

    it('uses DEFAULT_TEST_DATABASE_URL when both env vars are unset', () => {
      delete process.env.TEST_DATABASE_URL;
      delete process.env.DATABASE_URL;

      const url = getSafeTestDatabaseUrl();
      expect(url).toBe(DEFAULT_TEST_DATABASE_URL);
    });
  });

  describe('TypeScript and CommonJS Parity Verification (No Policy Drift)', () => {
    it('has identical allowed database names in TS and CJS', () => {
      expect(cjs.ALLOWED_TEST_DB_NAMES).toEqual(ALLOWED_TEST_DB_NAMES);
    });

    it('has identical allowed test hosts in TS and CJS', () => {
      expect(cjs.ALLOWED_TEST_HOSTS).toEqual(ALLOWED_TEST_HOSTS);
    });

    it('has identical default test database URL', () => {
      expect(cjs.DEFAULT_TEST_DATABASE_URL).toBe(DEFAULT_TEST_DATABASE_URL);
    });

    it('produces identical parseDatabaseUrlSafe results across 10 diverse test cases', () => {
      const testCases = [
        'postgresql://postgres:postgres@localhost:5432/vipnails_test',
        'postgres://postgres:postgres@127.0.0.1:5433/vipnails_staging?schema=public',
        'postgresql://postgres:pass@staging-postgres:5432/vipnails_test',
        'mysql://localhost:5432/vipnails_test',
        'postgresql://admin:secret@production.com:5432/vipnails_test',
        'postgresql://postgres:pass@localhost:5432/vipnails_production',
        'postgresql://postgres:pass@localhost:99999/vipnails_test',
        '',
        'not-a-valid-url',
        'postgresql://user:secret@localhost:5432/vipnails_test_production',
      ];

      for (const tc of testCases) {
        const tsRes = parseDatabaseUrlSafe(tc);
        const cjsRes = cjs.parseDatabaseUrlSafe(tc);

        expect(tsRes.ok).toBe(cjsRes.ok);
        expect(tsRes.code).toBe(cjsRes.code);
        expect(tsRes.dbName).toBe(cjsRes.dbName);
        expect(tsRes.host).toBe(cjsRes.host);
        expect(tsRes.port).toBe(cjsRes.port);
        expect(tsRes.sanitizedUrl).toBe(cjsRes.sanitizedUrl);
      }
    });

    it('sanitizes credentials identically in TS and CJS', () => {
      const sensitiveUrl =
        'postgresql://audit_user:top_secret_pass_999@localhost:5432/vipnails_test';
      expect(cjs.sanitizeUrl(sensitiveUrl)).toBe(sanitizeUrl(sensitiveUrl));
    });
  });

  describe('Migration Runner Fail-Closed Proof (run-e2e.js rejects URL before migration)', () => {
    it('aborts process with exit code 1 and NEVER calls prisma migrate when URL is unsafe', () => {
      const runE2ePath = path.resolve(__dirname, '../../run-e2e.js');

      const result = spawnSync(process.execPath, [runE2ePath], {
        cwd: path.resolve(__dirname, '../..'),
        env: {
          ...process.env,
          DATABASE_URL:
            'postgresql://admin:super_secret_password@production.vipnails.com:5432/vipnails_production',
          TEST_DATABASE_URL: '',
        },
        encoding: 'utf8',
      });

      // 1. Process must fail fast with exit code 1
      expect(result.status).toBe(1);

      // 2. Error output must contain guard fatal message and security rejection
      expect(result.stderr).toContain(
        'FATAL: Test database validation failed before execution.',
      );
      expect(result.stderr).toContain('[SECURITY REJECTION]');

      // 3. Raw credentials must NEVER appear in stdout or stderr
      expect(result.stderr).not.toContain('super_secret_password');
      expect(result.stdout).not.toContain('super_secret_password');
      expect(result.stderr).toContain(
        '***:***@production.vipnails.com:5432/vipnails_production',
      );

      // 4. Migration runner must NEVER have been called
      expect(result.stdout).not.toContain(
        'Running Prisma migrations against test DB',
      );
      expect(result.stdout).not.toContain('Running Jest E2E tests');
    });

    it('aborts process when TEST_DATABASE_URL points to non-whitelisted database', () => {
      const runE2ePath = path.resolve(__dirname, '../../run-e2e.js');

      const result = spawnSync(process.execPath, [runE2ePath], {
        cwd: path.resolve(__dirname, '../..'),
        env: {
          ...process.env,
          TEST_DATABASE_URL:
            'postgresql://postgres:postgres@localhost:5432/unauthorized_db',
        },
        encoding: 'utf8',
      });

      expect(result.status).toBe(1);
      expect(result.stderr).toContain(
        'FATAL: Test database validation failed before execution.',
      );
      expect(result.stderr).toContain('DISALLOWED_DB_NAME');
      expect(result.stdout).not.toContain(
        'Running Prisma migrations against test DB',
      );
    });
  });
});
