import {
  ADMIN_SESSION_COOKIE_NAME,
  DEFAULT_ADMIN_SESSION_TTL_DAYS,
  getAdminSessionTtlDays,
  getAdminSessionCookieOptions,
  getAdminSessionClearCookieOptions,
  getOAuthStateCookieOptions,
  getOAuthStateClearCookieOptions,
} from './auth.constants';

describe('Auth Constants and Cookie Options', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = { ...originalEnv };
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it('should have standard cookie name', () => {
    expect(ADMIN_SESSION_COOKIE_NAME).toBe('vip_admin_session');
    expect(DEFAULT_ADMIN_SESSION_TTL_DAYS).toBe(7);
  });

  describe('getAdminSessionTtlDays', () => {
    it('should return configured TTL days when valid', () => {
      process.env.ADMIN_SESSION_TTL_DAYS = '10';
      expect(getAdminSessionTtlDays()).toBe(10);
    });

    it('should fall back to default when unset or invalid', () => {
      delete process.env.ADMIN_SESSION_TTL_DAYS;
      expect(getAdminSessionTtlDays()).toBe(7);

      process.env.ADMIN_SESSION_TTL_DAYS = '-5';
      expect(getAdminSessionTtlDays()).toBe(7);

      process.env.ADMIN_SESSION_TTL_DAYS = 'abc';
      expect(getAdminSessionTtlDays()).toBe(7);
    });
  });

  describe('getAdminSessionCookieOptions', () => {
    it('should return standard session cookie options in development', () => {
      process.env.NODE_ENV = 'development';
      process.env.ADMIN_SESSION_TTL_DAYS = '7';

      const options = getAdminSessionCookieOptions();
      expect(options).toEqual({
        httpOnly: true,
        secure: false,
        sameSite: 'lax',
        path: '/',
        maxAge: 7 * 24 * 60 * 60 * 1000,
      });
    });

    it('should enable secure flag in production', () => {
      process.env.NODE_ENV = 'production';
      process.env.ADMIN_SESSION_TTL_DAYS = '7';

      const options = getAdminSessionCookieOptions();
      expect(options.secure).toBe(true);
      expect(options.httpOnly).toBe(true);
      expect(options.sameSite).toBe('lax');
    });
  });

  describe('getAdminSessionClearCookieOptions', () => {
    it('should return clear cookie options with matching path and flags', () => {
      process.env.NODE_ENV = 'production';
      const options = getAdminSessionClearCookieOptions();
      expect(options).toEqual({
        httpOnly: true,
        secure: true,
        sameSite: 'lax',
        path: '/',
      });
    });
  });

  describe('getOAuthStateCookieOptions', () => {
    it('should return 10-minute state cookie options for /api/auth path', () => {
      process.env.NODE_ENV = 'development';
      const options = getOAuthStateCookieOptions();
      expect(options).toEqual({
        httpOnly: true,
        secure: false,
        sameSite: 'lax',
        path: '/api/auth',
        maxAge: 10 * 60 * 1000,
      });
    });

    it('should enable secure flag in production for state cookie', () => {
      process.env.NODE_ENV = 'production';
      const options = getOAuthStateCookieOptions();
      expect(options.secure).toBe(true);
      expect(options.path).toBe('/api/auth');
    });
  });

  describe('getOAuthStateClearCookieOptions', () => {
    it('should return clear state cookie options targeting /api/auth path', () => {
      process.env.NODE_ENV = 'production';
      const options = getOAuthStateClearCookieOptions();
      expect(options).toEqual({
        httpOnly: true,
        secure: true,
        sameSite: 'lax',
        path: '/api/auth',
      });
    });
  });
});
