import { Test, TestingModule } from '@nestjs/testing';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { GoogleAuthService } from './google-auth.service';
import type { Request, Response } from 'express';
import type { RequestWithUser } from './guards/admin-auth.guard';
import { Role } from '@prisma/client';
import type { AuthenticatedAdmin } from './types/authenticated-admin';
import { AdminAuthGuard } from './guards/admin-auth.guard';
import {
  ADMIN_SESSION_COOKIE_NAME,
  OAUTH_STATE_COOKIE_NAME,
} from './constants/auth.constants';

describe('AuthController', () => {
  let controller: AuthController;
  let authService: AuthService;
  let googleAuthService: GoogleAuthService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [
        {
          provide: AuthService,
          useValue: {
            login: jest.fn(),
            logout: jest.fn(),
            validateSession: jest.fn(),
          },
        },
        {
          provide: GoogleAuthService,
          useValue: {
            isConfigured: jest.fn().mockReturnValue(true),
            generateAuthorizationUrl: jest.fn().mockReturnValue({
              url: 'https://accounts.google.com/o/oauth2/v2/auth?mock=true',
              stateCookieValue: 'mock-encoded-state-cookie',
            }),
            validateAndConsumeState: jest.fn().mockReturnValue({
              isValid: true,
              remainingStateCookie: null,
            }),
            authenticateWithGoogle: jest.fn().mockResolvedValue({
              success: true,
              sessionToken: 'issued-sso-token',
            }),
          },
        },
      ],
    })
      .overrideGuard(AdminAuthGuard)
      .useValue({ canActivate: () => true })
      .compile();

    controller = module.get<AuthController>(AuthController);
    authService = module.get<AuthService>(AuthService);
    googleAuthService = module.get<GoogleAuthService>(GoogleAuthService);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  describe('Password Login & Logout', () => {
    it('should login and set cookie with request metadata', async () => {
      (authService.login as jest.Mock).mockResolvedValue({
        user: { id: '1' },
        sessionToken: 'token',
      });
      const res = { cookie: jest.fn() } as unknown as Response;
      const req = {
        ip: '1.2.3.4',
        headers: {
          'x-forwarded-for': '203.0.113.195, 70.41.3.18',
          'user-agent': 'Chrome/120',
        },
      } as unknown as Request;

      const result = await controller.login(
        { email: 'x@x.com', password: '123' },
        res,
        req,
      );
      expect(result.user.id).toBe('1');
      expect(authService.login).toHaveBeenCalledWith(
        { email: 'x@x.com', password: '123' },
        { ipAddress: '1.2.3.4', userAgent: 'Chrome/120' },
      );
      expect(res.cookie).toHaveBeenCalledWith(
        ADMIN_SESSION_COOKIE_NAME,
        'token',
        expect.objectContaining({
          httpOnly: true,
          path: '/',
          sameSite: 'lax',
        }),
      );
    });

    it('should logout and clear cookie', async () => {
      const req = {
        cookies: { [ADMIN_SESSION_COOKIE_NAME]: 'token' },
      } as unknown as RequestWithUser;
      const res = { clearCookie: jest.fn() } as unknown as Response;
      const result = await controller.logout(req, res);
      expect(authService.logout).toHaveBeenCalledWith('token', undefined);
      expect(res.clearCookie).toHaveBeenCalledWith(
        ADMIN_SESSION_COOKIE_NAME,
        expect.objectContaining({
          httpOnly: true,
          path: '/',
          sameSite: 'lax',
        }),
      );
      expect(result.message).toBe('Logged out');
    });

    it('should get me', () => {
      const user: AuthenticatedAdmin = {
        id: '1',
        email: 'x@x.com',
        role: Role.ADMIN,
      };
      expect(controller.getMe(user)).toEqual({ user });
    });
  });

  describe('GET /auth/google (Initiation)', () => {
    it('should redirect to login with error when Google OAuth is unconfigured', () => {
      (googleAuthService.isConfigured as jest.Mock).mockReturnValue(false);

      const req = { cookies: {} } as unknown as Request;
      const res = {
        redirect: jest.fn(),
        cookie: jest.fn(),
      } as unknown as Response;

      controller.googleAuth(req, res);

      expect(res.redirect).toHaveBeenCalledWith(
        '/admin/login?error=missing_configuration',
      );
      expect(res.cookie).not.toHaveBeenCalled();
    });

    it('should set state cookie and redirect to Google consent when configured', () => {
      const req = {
        cookies: { [OAUTH_STATE_COOKIE_NAME]: 'existing-state-cookie' },
      } as unknown as Request;
      const res = {
        redirect: jest.fn(),
        cookie: jest.fn(),
      } as unknown as Response;

      controller.googleAuth(req, res);

      expect(googleAuthService.generateAuthorizationUrl).toHaveBeenCalledWith(
        'existing-state-cookie',
      );
      expect(res.cookie).toHaveBeenCalledWith(
        OAUTH_STATE_COOKIE_NAME,
        'mock-encoded-state-cookie',
        expect.objectContaining({
          httpOnly: true,
          path: '/api/auth',
          sameSite: 'lax',
        }),
      );
      expect(res.redirect).toHaveBeenCalledWith(
        'https://accounts.google.com/o/oauth2/v2/auth?mock=true',
      );
    });
  });

  describe('GET /auth/google/callback', () => {
    it('should handle Google denial response by clearing state cookie and redirecting', async () => {
      const req = {
        query: { error: 'access_denied' },
        cookies: { [OAUTH_STATE_COOKIE_NAME]: 'cookie-val' },
      } as unknown as Request;
      const res = {
        clearCookie: jest.fn(),
        redirect: jest.fn(),
      } as unknown as Response;

      await controller.googleCallback(req, res);

      expect(res.clearCookie).toHaveBeenCalledWith(
        OAUTH_STATE_COOKIE_NAME,
        expect.objectContaining({ path: '/api/auth' }),
      );
      expect(res.redirect).toHaveBeenCalledWith(
        '/admin/login?error=access_denied',
      );
    });

    it('should handle missing code or state parameters', async () => {
      const req = {
        query: { code: 'code-only' }, // missing state!
        cookies: {},
      } as unknown as Request;
      const res = {
        clearCookie: jest.fn(),
        redirect: jest.fn(),
      } as unknown as Response;

      await controller.googleCallback(req, res);

      expect(res.clearCookie).toHaveBeenCalledWith(
        OAUTH_STATE_COOKIE_NAME,
        expect.objectContaining({ path: '/api/auth' }),
      );
      expect(res.redirect).toHaveBeenCalledWith(
        '/admin/login?error=missing_parameters',
      );
    });

    it('should reject invalid or mismatched state', async () => {
      (googleAuthService.validateAndConsumeState as jest.Mock).mockReturnValue({
        isValid: false,
        remainingStateCookie: null,
      });

      const req = {
        query: { code: 'valid-code', state: 'bad-state' },
        cookies: { [OAUTH_STATE_COOKIE_NAME]: 'some-state-cookie' },
      } as unknown as Request;
      const res = {
        clearCookie: jest.fn(),
        redirect: jest.fn(),
      } as unknown as Response;

      await controller.googleCallback(req, res);

      expect(res.clearCookie).toHaveBeenCalledWith(
        OAUTH_STATE_COOKIE_NAME,
        expect.objectContaining({ path: '/api/auth' }),
      );
      expect(res.redirect).toHaveBeenCalledWith(
        '/admin/login?error=invalid_state',
      );
      expect(googleAuthService.authenticateWithGoogle).not.toHaveBeenCalled();
    });

    it('should redirect with error when authentication fails (e.g., unauthorized / unlisted email)', async () => {
      (googleAuthService.validateAndConsumeState as jest.Mock).mockReturnValue({
        isValid: true,
        remainingStateCookie: null,
      });
      (googleAuthService.authenticateWithGoogle as jest.Mock).mockResolvedValue(
        {
          success: false,
          error: 'unauthorized',
        },
      );

      const req = {
        query: { code: 'valid-code', state: 'valid-state' },
        cookies: { [OAUTH_STATE_COOKIE_NAME]: 'state-cookie' },
        headers: {},
      } as unknown as Request;
      const res = {
        clearCookie: jest.fn(),
        cookie: jest.fn(),
        redirect: jest.fn(),
      } as unknown as Response;

      await controller.googleCallback(req, res);

      expect(res.redirect).toHaveBeenCalledWith(
        '/admin/login?error=unauthorized',
      );
      expect(res.cookie).not.toHaveBeenCalledWith(
        ADMIN_SESSION_COOKIE_NAME,
        expect.anything(),
        expect.anything(),
      );
    });

    it('should set session cookie and redirect to dashboard when authentication succeeds', async () => {
      (googleAuthService.validateAndConsumeState as jest.Mock).mockReturnValue({
        isValid: true,
        remainingStateCookie: null,
      });
      (googleAuthService.authenticateWithGoogle as jest.Mock).mockResolvedValue(
        {
          success: true,
          sessionToken: 'valid-sso-session-token',
        },
      );

      const req = {
        query: { code: 'valid-code', state: 'valid-state' },
        cookies: { [OAUTH_STATE_COOKIE_NAME]: 'state-cookie' },
        ip: '10.0.0.1',
        headers: { 'user-agent': 'Browser/1.0' },
      } as unknown as Request;
      const res = {
        clearCookie: jest.fn(),
        cookie: jest.fn(),
        redirect: jest.fn(),
      } as unknown as Response;

      await controller.googleCallback(req, res);

      expect(googleAuthService.authenticateWithGoogle).toHaveBeenCalledWith(
        'valid-code',
        { ipAddress: '10.0.0.1', userAgent: 'Browser/1.0' },
      );
      expect(res.cookie).toHaveBeenCalledWith(
        ADMIN_SESSION_COOKIE_NAME,
        'valid-sso-session-token',
        expect.objectContaining({
          httpOnly: true,
          path: '/',
          sameSite: 'lax',
        }),
      );
      expect(res.redirect).toHaveBeenCalledWith('/admin/business-settings');
    });
  });

  describe('Throttle configuration (global guard only)', () => {
    type Handler = keyof Pick<
      AuthController,
      'login' | 'googleAuth' | 'googleCallback'
    >;

    const handlers: Array<{ name: Handler; limit: number; ttl: number }> = [
      { name: 'login', limit: 5, ttl: 60000 },
      { name: 'googleAuth', limit: 10, ttl: 60000 },
      { name: 'googleCallback', limit: 10, ttl: 60000 },
    ];

    it.each(handlers)(
      'keeps $name route metadata at $limit/$ttl without a local guard',
      ({ name, limit, ttl }) => {
        const handler = (
          AuthController.prototype as unknown as Record<string, object>
        )[name];

        expect(Reflect.getMetadata('__guards__', handler)).toBeUndefined();
        expect(Reflect.getMetadata('THROTTLER:LIMITdefault', handler)).toBe(
          limit,
        );
        expect(Reflect.getMetadata('THROTTLER:TTLdefault', handler)).toBe(ttl);
      },
    );
  });
});
