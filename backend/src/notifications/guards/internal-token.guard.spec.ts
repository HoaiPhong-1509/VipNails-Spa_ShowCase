import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { InternalTokenGuard } from './internal-token.guard';

describe('InternalTokenGuard', () => {
  let guard: InternalTokenGuard;
  const originalEnv = process.env;
  const VALID_TOKEN = 'secret-token-super-secure-32-chars-long';

  beforeEach(() => {
    guard = new InternalTokenGuard();
    process.env = { ...originalEnv };
    process.env.INTERNAL_SYSTEM_EVENT_TOKEN = VALID_TOKEN;
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  function createMockContext(
    headers: Record<string, string | undefined>,
  ): ExecutionContext {
    return {
      switchToHttp: () => ({
        getRequest: () => ({
          headers,
        }),
      }),
    } as unknown as ExecutionContext;
  }

  describe('Fail-Closed Token Configuration', () => {
    it('should throw UnauthorizedException if INTERNAL_SYSTEM_EVENT_TOKEN is missing', () => {
      delete process.env.INTERNAL_SYSTEM_EVENT_TOKEN;
      const ctx = createMockContext({ 'x-internal-token': VALID_TOKEN });
      expect(() => guard.canActivate(ctx)).toThrow(UnauthorizedException);
    });

    it('should throw UnauthorizedException if INTERNAL_SYSTEM_EVENT_TOKEN is empty string', () => {
      process.env.INTERNAL_SYSTEM_EVENT_TOKEN = '';
      const ctx = createMockContext({ 'x-internal-token': '' });
      expect(() => guard.canActivate(ctx)).toThrow(UnauthorizedException);
    });

    it('should throw UnauthorizedException if INTERNAL_SYSTEM_EVENT_TOKEN is shorter than 16 characters', () => {
      process.env.INTERNAL_SYSTEM_EVENT_TOKEN = 'short-15-chars-';
      const ctx = createMockContext({ 'x-internal-token': 'short-15-chars-' });
      expect(() => guard.canActivate(ctx)).toThrow(UnauthorizedException);
    });
  });

  describe('Request Authentication', () => {
    it('should throw UnauthorizedException if X-Internal-Token header is missing', () => {
      const ctx = createMockContext({});
      expect(() => guard.canActivate(ctx)).toThrow(UnauthorizedException);
    });

    it('should throw UnauthorizedException if X-Internal-Token header is empty string', () => {
      const ctx = createMockContext({ 'x-internal-token': '   ' });
      expect(() => guard.canActivate(ctx)).toThrow(UnauthorizedException);
    });

    it('should throw UnauthorizedException if X-Internal-Token is incorrect', () => {
      const ctx = createMockContext({
        'x-internal-token': 'wrong-token-value-with-32-characters!',
      });
      expect(() => guard.canActivate(ctx)).toThrow(UnauthorizedException);
    });

    it('should safely reject tokens with different lengths without 500 error (SHA-256 fixed length before timingSafeEqual)', () => {
      // 1 char token vs 32 char expected token
      const ctxShort = createMockContext({ 'x-internal-token': 'x' });
      expect(() => guard.canActivate(ctxShort)).toThrow(UnauthorizedException);

      // 1000 char token vs 32 char expected token
      const ctxLong = createMockContext({
        'x-internal-token': 'a'.repeat(1000),
      });
      expect(() => guard.canActivate(ctxLong)).toThrow(UnauthorizedException);
    });

    it('should allow request when X-Internal-Token matches exactly', () => {
      const ctx = createMockContext({ 'x-internal-token': VALID_TOKEN });
      expect(guard.canActivate(ctx)).toBe(true);
    });

    it('should allow request when token has leading/trailing whitespace (trimmed)', () => {
      const ctx = createMockContext({
        'x-internal-token': `  ${VALID_TOKEN}  `,
      });
      expect(guard.canActivate(ctx)).toBe(true);
    });
  });
});
