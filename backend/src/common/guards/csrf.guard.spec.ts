import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { CsrfGuard, validateAppOrigin } from './csrf.guard';

describe('CsrfGuard & validateAppOrigin', () => {
  let guard: CsrfGuard;
  const originalEnv = process.env;

  beforeEach(() => {
    guard = new CsrfGuard();
    process.env = { ...originalEnv };
    process.env.APP_ORIGIN = 'http://localhost';
    process.env.NODE_ENV = 'development';
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  function createMockContext(
    method: string,
    headers: Record<string, string>,
    path: string = '/api/appointments',
  ): ExecutionContext {
    return {
      switchToHttp: () => ({
        getRequest: () => ({
          method,
          headers,
          path,
          url: path,
          originalUrl: path,
        }),
      }),
    } as unknown as ExecutionContext;
  }

  describe('validateAppOrigin', () => {
    describe('Production (NODE_ENV=production)', () => {
      it('should throw if APP_ORIGIN is undefined', () => {
        expect(() => validateAppOrigin(undefined, 'production')).toThrow(
          'FATAL: APP_ORIGIN environment variable is required in production',
        );
      });

      it('should throw if APP_ORIGIN is empty or whitespace', () => {
        expect(() => validateAppOrigin('   ', 'production')).toThrow(
          'FATAL: APP_ORIGIN environment variable is required in production',
        );
      });

      it('should throw if APP_ORIGIN is not a valid URL', () => {
        expect(() => validateAppOrigin('invalid-url', 'production')).toThrow(
          'FATAL: APP_ORIGIN is not a valid URL',
        );
      });

      it('should throw if APP_ORIGIN uses HTTP instead of HTTPS in production', () => {
        expect(() =>
          validateAppOrigin('http://example.com', 'production'),
        ).toThrow('FATAL: APP_ORIGIN must use HTTPS in production');
      });

      it('should throw if APP_ORIGIN contains credentials', () => {
        expect(() =>
          validateAppOrigin(
            'https://user:pass@example.com',
            'production',
          ),
        ).toThrow(
          'FATAL: APP_ORIGIN must not contain credentials (username/password)',
        );
      });

      it('should throw if APP_ORIGIN contains a non-root path', () => {
        expect(() =>
          validateAppOrigin('https://example.com/api', 'production'),
        ).toThrow('FATAL: APP_ORIGIN must not contain a path other than root');
      });

      it('should throw if APP_ORIGIN contains a query string', () => {
        expect(() =>
          validateAppOrigin('https://example.com?foo=bar', 'production'),
        ).toThrow('FATAL: APP_ORIGIN must not contain a query string');
      });

      it('should throw if APP_ORIGIN contains a hash fragment', () => {
        expect(() =>
          validateAppOrigin('https://example.com#section', 'production'),
        ).toThrow('FATAL: APP_ORIGIN must not contain a URL hash/fragment');
      });

      it('should return normalized origin for valid HTTPS URL', () => {
        expect(
          validateAppOrigin('https://example.com', 'production'),
        ).toBe('https://example.com');
      });

      it('should strip trailing slash and normalize origin', () => {
        expect(
          validateAppOrigin('https://example.com/', 'production'),
        ).toBe('https://example.com');
      });
    });

    describe('Development / Test (NODE_ENV=development)', () => {
      it('should return undefined when APP_ORIGIN is missing in development', () => {
        expect(validateAppOrigin(undefined, 'development')).toBeUndefined();
        expect(validateAppOrigin('', 'development')).toBeUndefined();
      });

      it('should allow HTTP in development', () => {
        expect(validateAppOrigin('http://localhost', 'development')).toBe(
          'http://localhost',
        );
        expect(validateAppOrigin('http://localhost:3000', 'development')).toBe(
          'http://localhost:3000',
        );
      });

      it('should normalize trailing slash in development', () => {
        expect(validateAppOrigin('http://localhost:3000/', 'development')).toBe(
          'http://localhost:3000',
        );
      });

      it('should reject invalid URL in development', () => {
        expect(() => validateAppOrigin('not-a-url', 'development')).toThrow(
          'FATAL: APP_ORIGIN is not a valid URL',
        );
      });

      it('should reject credentials in development', () => {
        expect(() =>
          validateAppOrigin('http://admin:secret@localhost', 'development'),
        ).toThrow(
          'FATAL: APP_ORIGIN must not contain credentials (username/password)',
        );
      });
    });
  });

  describe('CsrfGuard.canActivate', () => {
    describe('Safe HTTP methods', () => {
      it('should allow GET requests unconditionally', () => {
        const ctx = createMockContext('GET', {});
        expect(guard.canActivate(ctx)).toBe(true);
      });

      it('should allow HEAD requests unconditionally', () => {
        const ctx = createMockContext('HEAD', {});
        expect(guard.canActivate(ctx)).toBe(true);
      });

      it('should allow OPTIONS requests unconditionally', () => {
        const ctx = createMockContext('OPTIONS', {});
        expect(guard.canActivate(ctx)).toBe(true);
      });

      it('should allow GET even with mismatched origin', () => {
        const ctx = createMockContext('GET', { origin: 'http://evil.com' });
        expect(guard.canActivate(ctx)).toBe(true);
      });
    });

    describe('State-changing HTTP methods (POST, PUT, PATCH, DELETE)', () => {
      it('should reject if both origin and referer are missing', () => {
        const ctx = createMockContext('POST', {});
        expect(() => guard.canActivate(ctx)).toThrow(ForbiddenException);
      });

      it('should allow matching origin', () => {
        const ctx = createMockContext('POST', { origin: 'http://localhost' });
        expect(guard.canActivate(ctx)).toBe(true);
      });

      it('should allow matching origin even if APP_ORIGIN has a trailing slash', () => {
        process.env.APP_ORIGIN = 'http://localhost/';
        const ctx = createMockContext('POST', { origin: 'http://localhost' });
        expect(guard.canActivate(ctx)).toBe(true);
      });

      it('should reject mismatched origin', () => {
        const ctx = createMockContext('POST', { origin: 'http://evil.com' });
        expect(() => guard.canActivate(ctx)).toThrow(ForbiddenException);
      });

      it('should fallback to referer if origin is missing and match origin', () => {
        const ctx = createMockContext('POST', {
          referer: 'http://localhost/appointments/new',
        });
        expect(guard.canActivate(ctx)).toBe(true);
      });

      it('should reject mismatched referer', () => {
        const ctx = createMockContext('POST', {
          referer: 'http://evil.com/phishing',
        });
        expect(() => guard.canActivate(ctx)).toThrow(ForbiddenException);
      });

      it('should reject invalid referer URL', () => {
        const ctx = createMockContext('POST', {
          referer: 'not_a_valid_url',
        });
        expect(() => guard.canActivate(ctx)).toThrow(ForbiddenException);
      });

      it('should protect PATCH and DELETE methods similarly', () => {
        const patchCtx = createMockContext('PATCH', {
          origin: 'http://localhost',
        });
        expect(guard.canActivate(patchCtx)).toBe(true);

        const deleteMismatch = createMockContext('DELETE', {
          origin: 'http://evil.com',
        });
        expect(() => guard.canActivate(deleteMismatch)).toThrow(
          ForbiddenException,
        );
      });
    });

    describe('Production Fail-Closed Enforcement', () => {
      beforeEach(() => {
        process.env.NODE_ENV = 'production';
      });

      it('should fail closed (throw ForbiddenException) when APP_ORIGIN is missing in production', () => {
        delete process.env.APP_ORIGIN;
        const ctx = createMockContext('POST', {
          origin: 'https://example.com',
        });
        expect(() => guard.canActivate(ctx)).toThrow(ForbiddenException);
      });

      it('should fail closed when APP_ORIGIN is empty string in production', () => {
        process.env.APP_ORIGIN = '';
        const ctx = createMockContext('POST', {
          origin: 'https://example.com',
        });
        expect(() => guard.canActivate(ctx)).toThrow(ForbiddenException);
      });

      it('should fail closed when APP_ORIGIN is invalid in production (e.g. HTTP)', () => {
        process.env.APP_ORIGIN = 'http://example.com';
        const ctx = createMockContext('POST', {
          origin: 'http://example.com',
        });
        expect(() => guard.canActivate(ctx)).toThrow(ForbiddenException);
      });

      it('should allow valid HTTPS origin matching production APP_ORIGIN', () => {
        process.env.APP_ORIGIN = 'https://example.com';
        const ctx = createMockContext('POST', {
          origin: 'https://example.com',
        });
        expect(guard.canActivate(ctx)).toBe(true);
      });
    });

    describe('Internal System Events Exemption', () => {
      it('should allow POST /api/internal/system-events without origin or referer in development', () => {
        const ctx = createMockContext(
          'POST',
          {},
          '/api/internal/system-events',
        );
        expect(guard.canActivate(ctx)).toBe(true);
      });

      it('should allow POST /api/internal/system-events without origin or referer in production', () => {
        process.env.NODE_ENV = 'production';
        process.env.APP_ORIGIN = 'https://example.com';
        const ctx = createMockContext(
          'POST',
          {},
          '/api/internal/system-events',
        );
        expect(guard.canActivate(ctx)).toBe(true);
      });

      it('should allow POST /internal/system-events without origin or referer', () => {
        process.env.NODE_ENV = 'production';
        process.env.APP_ORIGIN = 'https://example.com';
        const ctx = createMockContext('POST', {}, '/internal/system-events');
        expect(guard.canActivate(ctx)).toBe(true);
      });

      it('should strictly reject other routes (e.g. /api/admin/notifications) when missing origin and referer in production', () => {
        process.env.NODE_ENV = 'production';
        process.env.APP_ORIGIN = 'https://example.com';
        const ctx = createMockContext(
          'POST',
          {},
          '/api/admin/notifications/mark-all-read',
        );
        expect(() => guard.canActivate(ctx)).toThrow(ForbiddenException);
      });

      it('should strictly reject other routes (e.g. /api/appointments) when origin is mismatched', () => {
        process.env.NODE_ENV = 'production';
        process.env.APP_ORIGIN = 'https://example.com';
        const ctx = createMockContext(
          'POST',
          { origin: 'https://evil.com' },
          '/api/appointments',
        );
        expect(() => guard.canActivate(ctx)).toThrow(ForbiddenException);
      });
    });

    describe('Development Fallback', () => {
      it('should allow state-changing requests when APP_ORIGIN is unset in development', () => {
        delete process.env.APP_ORIGIN;
        process.env.NODE_ENV = 'development';
        const ctx = createMockContext('POST', {});
        expect(guard.canActivate(ctx)).toBe(true);
      });
    });
  });
});
