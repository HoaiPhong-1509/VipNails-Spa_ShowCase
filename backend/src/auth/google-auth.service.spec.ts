/* eslint-disable @typescript-eslint/unbound-method */
import { Test, TestingModule } from '@nestjs/testing';
import { GoogleAuthService } from './google-auth.service';
import { PrismaService } from '../prisma/prisma.service';
import { AuthService } from './auth.service';
import { ServiceUnavailableException } from '@nestjs/common';
import { OAuth2Client } from 'google-auth-library';
import { Role } from '@prisma/client';

describe('GoogleAuthService', () => {
  let service: GoogleAuthService;
  let prisma: PrismaService;
  let authService: AuthService;
  let mockOAuthClient: jest.Mocked<OAuth2Client>;
  const originalEnv = process.env;

  beforeEach(async () => {
    process.env = {
      ...originalEnv,
      GOOGLE_CLIENT_ID: 'test-client-id.apps.googleusercontent.com',
      GOOGLE_CLIENT_SECRET: 'test-client-secret',
      GOOGLE_CALLBACK_URL: 'http://localhost/api/auth/google/callback',
    };

    mockOAuthClient = {
      generateAuthUrl: jest
        .fn()
        .mockReturnValue(
          'https://accounts.google.com/o/oauth2/v2/auth?mock=true',
        ),
      getToken: jest.fn(),
      verifyIdToken: jest.fn(),
    } as unknown as jest.Mocked<OAuth2Client>;

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        {
          provide: GoogleAuthService,
          useFactory: (p: PrismaService, a: AuthService) =>
            new GoogleAuthService(p, a, mockOAuthClient),
          inject: [PrismaService, AuthService],
        },
        {
          provide: PrismaService,
          useValue: {
            adminUser: {
              findUnique: jest.fn(),
              update: jest.fn(),
              updateMany: jest.fn(),
            },
          },
        },
        {
          provide: AuthService,
          useValue: {
            issueSession: jest.fn().mockResolvedValue({
              sessionToken: 'test-session-token-64-hex',
              expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
            }),
          },
        },
      ],
    }).compile();

    service = module.get<GoogleAuthService>(GoogleAuthService);
    prisma = module.get<PrismaService>(PrismaService);
    authService = module.get<AuthService>(AuthService);
  });

  afterEach(() => {
    process.env = originalEnv;
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('Configuration validation', () => {
    it('should return true when all Google OAuth env variables are set', () => {
      expect(service.isConfigured()).toBe(true);
    });

    it('should return false if any required env variable is missing or blank', () => {
      delete process.env.GOOGLE_CLIENT_ID;
      expect(service.isConfigured()).toBe(false);

      process.env.GOOGLE_CLIENT_ID = '   ';
      expect(service.isConfigured()).toBe(false);

      process.env.GOOGLE_CLIENT_ID = 'test-id';
      delete process.env.GOOGLE_CLIENT_SECRET;
      expect(service.isConfigured()).toBe(false);

      process.env.GOOGLE_CLIENT_SECRET = 'test-secret';
      delete process.env.GOOGLE_CALLBACK_URL;
      expect(service.isConfigured()).toBe(false);
    });

    it('should throw ServiceUnavailableException if OAuth client requested when unconfigured', () => {
      delete process.env.GOOGLE_CLIENT_ID;
      const unconfiguredService = new GoogleAuthService(prisma, authService);
      expect(() => unconfiguredService.getOAuthClient()).toThrow(
        ServiceUnavailableException,
      );
    });

    it('should resolve via NestJS DI without an OAuth2Client provider', async () => {
      const diModule: TestingModule = await Test.createTestingModule({
        providers: [
          GoogleAuthService,
          {
            provide: PrismaService,
            useValue: { adminUser: { findUnique: jest.fn() } },
          },
          {
            provide: AuthService,
            useValue: { issueSession: jest.fn() },
          },
        ],
      }).compile();

      const resolvedService =
        diModule.get<GoogleAuthService>(GoogleAuthService);
      expect(resolvedService).toBeDefined();
      expect(resolvedService.getOAuthClient()).toBeDefined();
    });

    it('should lazily instantiate default OAuth2Client when customClient is not provided', () => {
      const defaultService = new GoogleAuthService(prisma, authService);
      const client = defaultService.getOAuthClient();
      expect(client).toBeDefined();
      expect(typeof client.generateAuthUrl).toBe('function');
    });
  });

  describe('OAuth State Lifecycle & CSRF Protection', () => {
    it('should generate unpredictable 32-byte hex state and base64 cookie', () => {
      const { state, stateCookieValue } = service.createOAuthState();
      expect(state).toHaveLength(64); // 32 bytes hex = 64 chars
      expect(typeof stateCookieValue).toBe('string');

      const decoded = JSON.parse(
        Buffer.from(stateCookieValue, 'base64').toString('utf-8'),
      ) as Array<{ state: string; createdAt: number }>;
      expect(Array.isArray(decoded)).toBe(true);
      expect(decoded[0].state).toBe(state);
      expect(decoded[0].createdAt).toBeCloseTo(Date.now(), -3);
    });

    it('should support parallel OAuth attempts without clobbering existing valid states', () => {
      const first = service.createOAuthState();
      const second = service.createOAuthState(first.stateCookieValue);

      expect(second.state).not.toEqual(first.state);

      const decoded = JSON.parse(
        Buffer.from(second.stateCookieValue, 'base64').toString('utf-8'),
      ) as Array<{ state: string; createdAt: number }>;
      expect(decoded).toHaveLength(2);
      expect(decoded.map((d) => d.state)).toEqual([first.state, second.state]);

      // Both states should be valid
      const validateFirst = service.validateAndConsumeState(
        first.state,
        second.stateCookieValue,
      );
      expect(validateFirst.isValid).toBe(true);
      expect(validateFirst.remainingStateCookie).toBeDefined();

      // Second state is still valid after first is consumed
      const validateSecond = service.validateAndConsumeState(
        second.state,
        validateFirst.remainingStateCookie!,
      );
      expect(validateSecond.isValid).toBe(true);
      expect(validateSecond.remainingStateCookie).toBeNull(); // Empty now
    });

    it('should reject replayed state after it has been consumed', () => {
      const { state, stateCookieValue } = service.createOAuthState();
      const firstValidation = service.validateAndConsumeState(
        state,
        stateCookieValue,
      );
      expect(firstValidation.isValid).toBe(true);

      // Replaying with the returned remaining cookie must fail
      const secondValidation = service.validateAndConsumeState(
        state,
        firstValidation.remainingStateCookie ?? undefined,
      );
      expect(secondValidation.isValid).toBe(false);
    });

    it('should atomically reject concurrent state consumption even if identical cookie is presented', () => {
      const { state, stateCookieValue } = service.createOAuthState();

      // First request arrives and consumes state
      const first = service.validateAndConsumeState(state, stateCookieValue);
      expect(first.isValid).toBe(true);

      // Concurrent second request arrives with the SAME un-cleared cookie header
      const concurrent = service.validateAndConsumeState(
        state,
        stateCookieValue,
      );
      expect(concurrent.isValid).toBe(false);
      expect(concurrent.remainingStateCookie).toBeNull();
    });

    it('should prevent parallel-tab state generation from restoring already-consumed states', () => {
      const tab1 = service.createOAuthState();
      // Tab 1 consumes its state
      service.validateAndConsumeState(tab1.state, tab1.stateCookieValue);

      // A slow Tab 2 later opens using the stale cookie that still had Tab 1's state
      const tab2 = service.createOAuthState(tab1.stateCookieValue);

      // The new cookie from Tab 2 must NOT contain tab1's consumed state
      const decoded = JSON.parse(
        Buffer.from(tab2.stateCookieValue, 'base64').toString('utf-8'),
      ) as Array<{ state: string }>;
      expect(decoded.map((d) => d.state)).not.toContain(tab1.state);
      expect(decoded.map((d) => d.state)).toContain(tab2.state);
    });

    it('should reject expired state (> 10 minutes)', () => {
      const expiredTime = Date.now() - 11 * 60 * 1000;
      const expiredCookie = Buffer.from(
        JSON.stringify([
          { state: 'expired-state-token', createdAt: expiredTime },
        ]),
      ).toString('base64');

      const result = service.validateAndConsumeState(
        'expired-state-token',
        expiredCookie,
      );
      expect(result.isValid).toBe(false);
    });

    it('should reject mismatched state', () => {
      const { stateCookieValue } = service.createOAuthState();
      const result = service.validateAndConsumeState(
        'tampered-state-token-1234567890',
        stateCookieValue,
      );
      expect(result.isValid).toBe(false);
    });

    it('should reject missing state or missing cookie', () => {
      expect(service.validateAndConsumeState('', 'some-cookie').isValid).toBe(
        false,
      );
      expect(
        service.validateAndConsumeState('some-state', undefined).isValid,
      ).toBe(false);
    });

    it('should generate Google authorization URL with minimum required scopes', () => {
      const { url, stateCookieValue } = service.generateAuthorizationUrl();

      expect(url).toBe(
        'https://accounts.google.com/o/oauth2/v2/auth?mock=true',
      );
      expect(mockOAuthClient.generateAuthUrl).toHaveBeenCalledWith(
        expect.objectContaining({
          access_type: 'online',
          scope: ['openid', 'email', 'profile'],
          prompt: 'select_account',
          state: expect.any(String) as unknown as string,
        }),
      );
      expect(stateCookieValue).toBeDefined();
    });
  });

  describe('Token Exchange & ID Token Verification', () => {
    it('should exchange code and verify payload with required claims', async () => {
      mockOAuthClient.getToken.mockResolvedValue({
        tokens: { id_token: 'valid-id-token' },
      } as never);

      mockOAuthClient.verifyIdToken.mockResolvedValue({
        getPayload: () => ({
          sub: 'google-sub-123',
          email: 'admin@vipnails.com',
          email_verified: true,
          name: 'Jane Doe',
        }),
      } as never);

      const payload = await service.exchangeCodeAndVerifyToken('auth-code-123');

      expect(mockOAuthClient.getToken).toHaveBeenCalledWith('auth-code-123');
      expect(mockOAuthClient.verifyIdToken).toHaveBeenCalledWith({
        idToken: 'valid-id-token',
        audience: 'test-client-id.apps.googleusercontent.com',
      });
      expect(payload.sub).toBe('google-sub-123');
      expect(payload.email).toBe('admin@vipnails.com');
      expect(payload.email_verified).toBe(true);
    });

    it('should throw if Google returns no id_token', async () => {
      mockOAuthClient.getToken.mockResolvedValue({
        tokens: {},
      } as never);

      await expect(service.exchangeCodeAndVerifyToken('code')).rejects.toThrow(
        'Google did not return an ID token',
      );
    });

    it('should throw if Google ID token signature or claims verification fails', async () => {
      mockOAuthClient.getToken.mockResolvedValue({
        tokens: { id_token: 'invalid-id-token' },
      } as never);

      mockOAuthClient.verifyIdToken.mockRejectedValue(
        new Error('Token signature invalid') as never,
      );

      await expect(service.exchangeCodeAndVerifyToken('code')).rejects.toThrow(
        'Token signature invalid',
      );
    });

    it('should throw if email_verified is not true (account takeover defense)', async () => {
      mockOAuthClient.getToken.mockResolvedValue({
        tokens: { id_token: 'token' },
      } as never);

      mockOAuthClient.verifyIdToken.mockResolvedValue({
        getPayload: () => ({
          sub: '123',
          email: 'admin@vipnails.com',
          email_verified: false,
        }),
      } as never);

      await expect(service.exchangeCodeAndVerifyToken('code')).rejects.toThrow(
        'Google email is not verified',
      );
    });

    it('should throw if sub or email claim is missing or empty', async () => {
      mockOAuthClient.getToken.mockResolvedValue({
        tokens: { id_token: 'token' },
      } as never);

      mockOAuthClient.verifyIdToken.mockResolvedValue({
        getPayload: () => ({
          sub: '',
          email: 'admin@vipnails.com',
          email_verified: true,
        }),
      } as never);

      await expect(service.exchangeCodeAndVerifyToken('code')).rejects.toThrow(
        'Invalid or missing Google subject ID',
      );
    });

    it('should throw if Google ID token issuer is not recognized', async () => {
      mockOAuthClient.getToken.mockResolvedValue({
        tokens: { id_token: 'fake' },
      } as never);
      mockOAuthClient.verifyIdToken.mockResolvedValue({
        getPayload: () => ({
          iss: 'https://attacker-issuer.com',
          sub: '123',
          email: 'admin@vipnails.com',
          email_verified: true,
        }),
      } as never);

      await expect(service.exchangeCodeAndVerifyToken('code')).rejects.toThrow(
        'Invalid Google token issuer',
      );
    });

    it('should throw if Google ID token audience does not match configured client ID', async () => {
      mockOAuthClient.getToken.mockResolvedValue({
        tokens: { id_token: 'fake' },
      } as never);
      mockOAuthClient.verifyIdToken.mockResolvedValue({
        getPayload: () => ({
          iss: 'https://accounts.google.com',
          aud: 'different-client-id.apps.googleusercontent.com',
          sub: '123',
          email: 'admin@vipnails.com',
          email_verified: true,
        }),
      } as never);

      await expect(service.exchangeCodeAndVerifyToken('code')).rejects.toThrow(
        'Invalid Google token audience',
      );
    });

    it('should throw if Google ID token has expired', async () => {
      mockOAuthClient.getToken.mockResolvedValue({
        tokens: { id_token: 'fake' },
      } as never);
      mockOAuthClient.verifyIdToken.mockResolvedValue({
        getPayload: () => ({
          iss: 'https://accounts.google.com',
          aud: 'test-client-id.apps.googleusercontent.com',
          exp: Math.floor(Date.now() / 1000) - 300,
          sub: '123',
          email: 'admin@vipnails.com',
          email_verified: true,
        }),
      } as never);

      await expect(service.exchangeCodeAndVerifyToken('code')).rejects.toThrow(
        'Google ID token has expired',
      );
    });
  });

  describe('Admin Allowlisting & Identity Linking (authenticateWithGoogle)', () => {
    beforeEach(() => {
      mockOAuthClient.getToken.mockResolvedValue({
        tokens: { id_token: 'valid-token' },
      } as never);
    });

    it('should successfully authenticate an already-linked active AdminUser', async () => {
      mockOAuthClient.verifyIdToken.mockResolvedValue({
        getPayload: () => ({
          sub: 'google-sub-already-linked',
          email: 'admin@vipnails.com',
          email_verified: true,
        }),
      } as never);

      const existingAdmin = {
        id: 'admin-1',
        email: 'admin@vipnails.com',
        googleSubjectId: 'google-sub-already-linked',
        role: Role.ADMIN,
        isActive: true,
        lockedUntil: null,
      };

      (prisma.adminUser.findUnique as jest.Mock).mockResolvedValue(
        existingAdmin,
      );
      (prisma.adminUser.update as jest.Mock).mockResolvedValue(existingAdmin);

      const result = await service.authenticateWithGoogle('valid-code', {
        ipAddress: '10.0.0.1',
        userAgent: 'Agent/1',
      });

      expect(result.success).toBe(true);
      expect(result.sessionToken).toBe('test-session-token-64-hex');

      expect(prisma.adminUser.findUnique).toHaveBeenCalledWith({
        where: { googleSubjectId: 'google-sub-already-linked' },
      });

      expect(prisma.adminUser.update).toHaveBeenCalledWith({
        where: { id: 'admin-1' },
        data: {
          lastLoginAt: expect.any(Date) as unknown as Date,
          failedLoginAttempts: 0,
          lockedUntil: null,
        },
      });

      expect(authService.issueSession).toHaveBeenCalledWith('admin-1', {
        ipAddress: '10.0.0.1',
        userAgent: 'Agent/1',
      });
    });

    it('should atomically link a pre-provisioned Admin matching email on first login', async () => {
      mockOAuthClient.verifyIdToken.mockResolvedValue({
        getPayload: () => ({
          sub: 'new-google-sub-999',
          email: 'NEW.ADMIN@VIPNAILS.COM ', // test normalization
          email_verified: true,
        }),
      } as never);

      // 1. First lookup by googleSubjectId: not found
      (prisma.adminUser.findUnique as jest.Mock)
        .mockResolvedValueOnce(null)
        // 2. Second lookup by normalized email: found pre-provisioned admin
        .mockResolvedValueOnce({
          id: 'admin-pre-provisioned',
          email: 'new.admin@vipnails.com',
          googleSubjectId: null,
          role: Role.ADMIN,
          isActive: true,
          lockedUntil: null,
        });

      (prisma.adminUser.updateMany as jest.Mock).mockResolvedValue({
        count: 1,
      });

      const result = await service.authenticateWithGoogle('code-new');

      expect(result.success).toBe(true);
      expect(result.sessionToken).toBeDefined();

      expect(prisma.adminUser.findUnique).toHaveBeenNthCalledWith(1, {
        where: { googleSubjectId: 'new-google-sub-999' },
      });
      expect(prisma.adminUser.findUnique).toHaveBeenNthCalledWith(2, {
        where: { email: 'new.admin@vipnails.com' },
      });

      expect(prisma.adminUser.updateMany).toHaveBeenCalledWith({
        where: { id: 'admin-pre-provisioned', googleSubjectId: null },
        data: {
          googleSubjectId: 'new-google-sub-999',
          lastLoginAt: expect.any(Date) as unknown as Date,
          failedLoginAttempts: 0,
          lockedUntil: null,
        },
      });
    });

    it('should reject unknown email not pre-provisioned in database (strict allowlist)', async () => {
      mockOAuthClient.verifyIdToken.mockResolvedValue({
        getPayload: () => ({
          sub: 'unknown-sub',
          email: 'hacker@outside.com',
          email_verified: true,
        }),
      } as never);

      (prisma.adminUser.findUnique as jest.Mock).mockResolvedValue(null);

      const result = await service.authenticateWithGoogle('code');

      expect(result.success).toBe(false);
      expect(result.error).toBe('unauthorized');
      expect(prisma.adminUser.update).not.toHaveBeenCalled();
      expect(authService.issueSession).not.toHaveBeenCalled();
    });

    it('should never link a Google identity to an existing placeholder account with a different email', async () => {
      mockOAuthClient.verifyIdToken.mockResolvedValue({
        getPayload: () => ({
          sub: 'google-sub-nhp',
          email: 'nhp299@gmail.com',
          email_verified: true,
        }),
      } as never);

      (prisma.adminUser.findUnique as jest.Mock).mockImplementation(
        ({
          where,
        }: {
          where: { googleSubjectId?: string; email?: string };
        }) => {
          if (where.email === 'admin@vipnails.com') {
            return Promise.resolve({
              id: 'local-super-admin-id',
              email: 'admin@vipnails.com',
              role: Role.SUPER_ADMIN,
              isActive: true,
              googleSubjectId: null,
            });
          }
          return Promise.resolve(null);
        },
      );

      const result = await service.authenticateWithGoogle('code');

      expect(result.success).toBe(false);
      expect(result.error).toBe('unauthorized');
      expect(prisma.adminUser.update).not.toHaveBeenCalled();
      expect(prisma.adminUser.updateMany).not.toHaveBeenCalled();
      expect(authService.issueSession).not.toHaveBeenCalled();
    });

    it('should reject if pre-provisioned admin already linked to a different googleSubjectId (identity conflict)', async () => {
      mockOAuthClient.verifyIdToken.mockResolvedValue({
        getPayload: () => ({
          sub: 'attacker-google-sub',
          email: 'victim@vipnails.com',
          email_verified: true,
        }),
      } as never);

      // Not found by sub
      (prisma.adminUser.findUnique as jest.Mock)
        .mockResolvedValueOnce(null)
        // Found by email, but already linked to a legitimate sub!
        .mockResolvedValueOnce({
          id: 'victim-id',
          email: 'victim@vipnails.com',
          googleSubjectId: 'legitimate-sub-111',
          isActive: true,
        });

      const result = await service.authenticateWithGoogle('code');

      expect(result.success).toBe(false);
      expect(result.error).toBe('identity_conflict');
      expect(prisma.adminUser.update).not.toHaveBeenCalled();
      expect(authService.issueSession).not.toHaveBeenCalled();
    });

    it('should reject inactive admin account', async () => {
      mockOAuthClient.verifyIdToken.mockResolvedValue({
        getPayload: () => ({
          sub: 'sub-inactive',
          email: 'disabled@vipnails.com',
          email_verified: true,
        }),
      } as never);

      (prisma.adminUser.findUnique as jest.Mock).mockResolvedValue({
        id: 'disabled-user',
        email: 'disabled@vipnails.com',
        googleSubjectId: 'sub-inactive',
        isActive: false, // Inactive!
      });
      (prisma.adminUser.update as jest.Mock).mockResolvedValue({
        id: 'disabled-user',
        isActive: false,
      });

      const result = await service.authenticateWithGoogle('code');

      expect(result.success).toBe(false);
      expect(result.error).toBe('account_disabled');
      expect(authService.issueSession).not.toHaveBeenCalled();
    });

    it('should reject locked admin account', async () => {
      mockOAuthClient.verifyIdToken.mockResolvedValue({
        getPayload: () => ({
          sub: 'sub-locked',
          email: 'locked@vipnails.com',
          email_verified: true,
        }),
      } as never);

      (prisma.adminUser.findUnique as jest.Mock).mockResolvedValue({
        id: 'locked-user',
        email: 'locked@vipnails.com',
        googleSubjectId: 'sub-locked',
        isActive: true,
        lockedUntil: new Date(Date.now() + 10 * 60 * 1000), // locked for 10m
      });
      (prisma.adminUser.update as jest.Mock).mockResolvedValue({
        id: 'locked-user',
      });

      const result = await service.authenticateWithGoogle('code');

      expect(result.success).toBe(false);
      expect(result.error).toBe('account_locked');
      expect(authService.issueSession).not.toHaveBeenCalled();
    });

    it('should handle concurrent linking race condition safely when updateMany count is 0', async () => {
      mockOAuthClient.verifyIdToken.mockResolvedValue({
        getPayload: () => ({
          sub: 'race-sub',
          email: 'race@vipnails.com',
          email_verified: true,
        }),
      } as never);

      (prisma.adminUser.findUnique as jest.Mock)
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({
          id: 'race-id',
          email: 'race@vipnails.com',
          googleSubjectId: null,
          isActive: true,
        });

      // Simultaneous request already linked it, causing CAS update to match 0 rows
      (prisma.adminUser.updateMany as jest.Mock).mockResolvedValue({
        count: 0,
      });

      const result = await service.authenticateWithGoogle('code');

      expect(result.success).toBe(false);
      expect(result.error).toBe('identity_conflict');
      expect(authService.issueSession).not.toHaveBeenCalled();
    });

    it('should handle unique constraint violation on googleSubjectId during linking', async () => {
      mockOAuthClient.verifyIdToken.mockResolvedValue({
        getPayload: () => ({
          sub: 'race-sub',
          email: 'race@vipnails.com',
          email_verified: true,
        }),
      } as never);

      (prisma.adminUser.findUnique as jest.Mock)
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({
          id: 'race-id',
          email: 'race@vipnails.com',
          googleSubjectId: null,
          isActive: true,
        });

      (prisma.adminUser.updateMany as jest.Mock).mockRejectedValue(
        new Error(
          'Unique constraint failed on the fields: (`googleSubjectId`)',
        ),
      );

      const result = await service.authenticateWithGoogle('code');

      expect(result.success).toBe(false);
      expect(result.error).toBe('identity_conflict');
      expect(authService.issueSession).not.toHaveBeenCalled();
    });

    it('should return session_creation_failed if issueSession throws', async () => {
      mockOAuthClient.verifyIdToken.mockResolvedValue({
        getPayload: () => ({
          sub: 'sub-ok',
          email: 'admin@vipnails.com',
          email_verified: true,
        }),
      } as never);

      (prisma.adminUser.findUnique as jest.Mock).mockResolvedValue({
        id: 'admin-1',
        email: 'admin@vipnails.com',
        googleSubjectId: 'sub-ok',
        isActive: true,
        lockedUntil: null,
      });
      (prisma.adminUser.update as jest.Mock).mockResolvedValue({
        id: 'admin-1',
      });

      (authService.issueSession as jest.Mock).mockRejectedValue(
        new Error('Database error during session creation'),
      );

      const result = await service.authenticateWithGoogle('code');

      expect(result.success).toBe(false);
      expect(result.error).toBe('session_creation_failed');
    });

    it('should return unverified_email error if Google email is not verified', async () => {
      mockOAuthClient.verifyIdToken.mockResolvedValue({
        getPayload: () => ({
          sub: 'sub-unverified',
          email: 'admin@vipnails.com',
          email_verified: false,
        }),
      } as never);

      const result = await service.authenticateWithGoogle('code');

      expect(result.success).toBe(false);
      expect(result.error).toBe('unverified_email');
    });
  });
});
