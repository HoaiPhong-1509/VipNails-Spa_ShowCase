import { Test, TestingModule } from '@nestjs/testing';
import { AuthService } from './auth.service';
import { PrismaService } from '../prisma/prisma.service';
import { UnauthorizedException } from '@nestjs/common';
import { Role } from '@prisma/client';
import * as argon2 from 'argon2';
import * as crypto from 'crypto';

jest.mock('argon2');

describe('AuthService', () => {
  let service: AuthService;
  let prisma: PrismaService;
  const originalEnv = process.env;

  beforeEach(async () => {
    process.env = { ...originalEnv };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        {
          provide: PrismaService,
          useValue: {
            adminUser: {
              findUnique: jest.fn(),
              update: jest.fn().mockResolvedValue({
                id: 'test',
                email: 'test@example.com',
                isActive: true,
                passwordHash: 'hash',
                role: Role.ADMIN,
                failedLoginAttempts: 1,
                lockedUntil: null,
              }),
            },
            session: {
              create: jest.fn().mockImplementation(({ data }) =>
                Promise.resolve({
                  id: 'session-id',
                  ...data,
                  createdAt: new Date(),
                  updatedAt: new Date(),
                }),
              ),
              updateMany: jest.fn().mockResolvedValue({ count: 1 }),
              findUnique: jest.fn(),
            },
          },
        },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
    prisma = module.get<PrismaService>(PrismaService);
  });

  afterEach(() => {
    process.env = originalEnv;
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('issueSession', () => {
    it('should generate a 32-byte hex token, hash with SHA-256, and store in DB', async () => {
      const metadata = {
        ipAddress: '192.168.1.100',
        userAgent: 'Mozilla/5.0 TestBrowser',
      };

      const result = await service.issueSession('admin-1', metadata);

      expect(result.sessionToken).toBeDefined();
      expect(result.sessionToken).toHaveLength(64); // 32 bytes in hex = 64 chars
      expect(result.expiresAt).toBeInstanceOf(Date);

      const expectedHash = crypto
        .createHash('sha256')
        .update(result.sessionToken)
        .digest('hex');

      expect(prisma.session.create).toHaveBeenCalledTimes(1);
      expect(prisma.session.create).toHaveBeenCalledWith({
        data: {
          adminUserId: 'admin-1',
          tokenHash: expectedHash,
          expiresAt: expect.any(Date) as unknown as Date,
          ipAddress: '192.168.1.100',
          userAgent: 'Mozilla/5.0 TestBrowser',
        },
      });

      // Verify raw token is NEVER stored directly as tokenHash
      expect(result.sessionToken).not.toEqual(expectedHash);
    });

    it('should handle optional metadata being omitted', async () => {
      const result = await service.issueSession('admin-2');

      expect(result.sessionToken).toHaveLength(64);
      expect(prisma.session.create).toHaveBeenCalledWith({
        data: {
          adminUserId: 'admin-2',
          tokenHash: expect.any(String) as unknown as string,
          expiresAt: expect.any(Date) as unknown as Date,
          ipAddress: undefined,
          userAgent: undefined,
        },
      });
    });

    it('should calculate expiry based on ADMIN_SESSION_TTL_DAYS', async () => {
      process.env.ADMIN_SESSION_TTL_DAYS = '14';
      const before = Date.now();
      const result = await service.issueSession('admin-3');
      const after = Date.now();

      const expectedMinExpiry = before + 14 * 24 * 60 * 60 * 1000 - 1000;
      const expectedMaxExpiry = after + 14 * 24 * 60 * 60 * 1000 + 1000;

      expect(result.expiresAt.getTime()).toBeGreaterThanOrEqual(
        expectedMinExpiry,
      );
      expect(result.expiresAt.getTime()).toBeLessThanOrEqual(expectedMaxExpiry);
    });

    it('should default to 7 days if ADMIN_SESSION_TTL_DAYS is invalid or unset', async () => {
      process.env.ADMIN_SESSION_TTL_DAYS = 'invalid-number';
      const before = Date.now();
      const result = await service.issueSession('admin-4');
      const after = Date.now();

      const expectedMinExpiry = before + 7 * 24 * 60 * 60 * 1000 - 1000;
      const expectedMaxExpiry = after + 7 * 24 * 60 * 60 * 1000 + 1000;

      expect(result.expiresAt.getTime()).toBeGreaterThanOrEqual(
        expectedMinExpiry,
      );
      expect(result.expiresAt.getTime()).toBeLessThanOrEqual(expectedMaxExpiry);
    });

    it('should safely bubble up database errors when session creation fails', async () => {
      (prisma.session.create as jest.Mock).mockRejectedValue(
        new Error('Database disk full'),
      );

      await expect(service.issueSession('admin-fail')).rejects.toThrow(
        'Database disk full',
      );
    });
  });

  describe('login', () => {
    it('should throw UnauthorizedException for unknown email', async () => {
      (prisma.adminUser.findUnique as jest.Mock).mockResolvedValue(null);
      await expect(
        service.login({ email: 'x@x.com', password: '123' }),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('should throw UnauthorizedException if admin has no passwordHash', async () => {
      (prisma.adminUser.findUnique as jest.Mock).mockResolvedValue({
        id: '1',
        email: 'sso@example.com',
        isActive: true,
        passwordHash: null,
      });

      await expect(
        service.login({ email: 'sso@example.com', password: '123' }),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('should throw UnauthorizedException if account is locked', async () => {
      (prisma.adminUser.findUnique as jest.Mock).mockResolvedValue({
        id: '1',
        email: 'locked@example.com',
        isActive: true,
        passwordHash: 'hash',
        lockedUntil: new Date(Date.now() + 600000), // locked for 10 min
      });

      await expect(
        service.login({ email: 'locked@example.com', password: '123' }),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('should lock account after 5 failed attempts and NOT revoke push subscriptions', async () => {
      jest.spyOn(argon2, 'verify').mockResolvedValue(false as never);
      const adminWithFailures = {
        id: 'test',
        email: 'test@example.com',
        isActive: true,
        passwordHash: 'hash',
        role: Role.ADMIN,
        failedLoginAttempts: 5,
        lockedUntil: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        googleSubjectId: null,
        lastLoginAt: null,
      };
      (prisma.adminUser.findUnique as jest.Mock).mockResolvedValue(
        adminWithFailures,
      );
      jest
        .spyOn(prisma.adminUser, 'update')
        .mockResolvedValue(adminWithFailures);

      const mockPushService = {
        revokeAllForAdmin: jest.fn().mockResolvedValue(0),
      };
      (service as any).pushSubscriptionService = mockPushService;

      await expect(
        service.login({ email: 'test@example.com', password: 'wrong' }),
      ).rejects.toThrow(UnauthorizedException);
      expect(
        (prisma.adminUser as unknown as { update: jest.Mock }).update,
      ).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            lockedUntil: expect.any(Date) as unknown as Date,
          }) as unknown as object,
        }),
      );
      // Invariant: temporary account lockout must NOT revoke push subscriptions
      expect(mockPushService.revokeAllForAdmin).not.toHaveBeenCalled();
    });

    it('should close SSE connections for locked admin after lockout commit and ignore registry errors', async () => {
      jest.spyOn(argon2, 'verify').mockResolvedValue(false as never);
      const adminWithFailures = {
        id: 'admin-lock-sse',
        email: 'locksse@example.com',
        isActive: true,
        passwordHash: 'hash',
        role: Role.ADMIN,
        failedLoginAttempts: 4,
        lockedUntil: null,
      };
      (prisma.adminUser.findUnique as jest.Mock).mockResolvedValue(
        adminWithFailures,
      );
      const mockRegistry = { closeByAdminId: jest.fn() };
      const mockPushService = {
        revokeAllForAdmin: jest.fn().mockResolvedValue(0),
      };
      (service as any).sseConnectionRegistry = mockRegistry;
      (service as any).pushSubscriptionService = mockPushService;

      await expect(
        service.login({ email: 'locksse@example.com', password: 'wrong' }),
      ).rejects.toThrow(UnauthorizedException);

      expect(mockRegistry.closeByAdminId).toHaveBeenCalledWith(
        'admin-lock-sse',
        'account_locked',
      );
      expect(mockPushService.revokeAllForAdmin).not.toHaveBeenCalled();

      // Registry throw must not mask UnauthorizedException or alter lockout
      mockRegistry.closeByAdminId.mockImplementation(() => {
        throw new Error('registry error');
      });
      await expect(
        service.login({ email: 'locksse@example.com', password: 'wrong' }),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('should NOT close SSE connections if lockout transaction fails', async () => {
      jest.spyOn(argon2, 'verify').mockResolvedValue(false as never);
      (prisma.adminUser.findUnique as jest.Mock).mockResolvedValue({
        id: 'admin-tx-fail',
        email: 'txfail@example.com',
        isActive: true,
        passwordHash: 'hash',
        role: Role.ADMIN,
        failedLoginAttempts: 4,
        lockedUntil: null,
      });
      (prisma.adminUser.update as jest.Mock).mockRejectedValue(
        new Error('DB write failed'),
      );
      const mockRegistry = { closeByAdminId: jest.fn() };
      (service as any).sseConnectionRegistry = mockRegistry;

      await expect(
        service.login({ email: 'txfail@example.com', password: 'wrong' }),
      ).rejects.toThrow('DB write failed');
      expect(mockRegistry.closeByAdminId).not.toHaveBeenCalled();
    });

    it('should throw UnauthorizedException for invalid password', async () => {
      (prisma.adminUser.findUnique as jest.Mock).mockResolvedValue({
        id: '1',
        isActive: true,
        passwordHash: 'hash',
      });
      (argon2.verify as jest.Mock).mockResolvedValue(false);
      await expect(
        service.login({ email: 'x@x.com', password: '123' }),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('should throw UnauthorizedException if account inactive', async () => {
      (prisma.adminUser.findUnique as jest.Mock).mockResolvedValue({
        id: '1',
        isActive: false,
        passwordHash: 'hash',
      });
      await expect(
        service.login({ email: 'x@x.com', password: '123' }),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('should return session and safe user on success with metadata passed through', async () => {
      (prisma.adminUser.findUnique as jest.Mock).mockResolvedValue({
        id: 'user-1',
        email: 'admin@example.com',
        role: Role.SUPER_ADMIN,
        isActive: true,
        passwordHash: 'hash',
      });
      (argon2.verify as jest.Mock).mockResolvedValue(true);

      const metadata = {
        ipAddress: '10.0.0.1',
        userAgent: 'AdminPanel/1.0',
      };

      const res = await service.login(
        { email: 'admin@example.com', password: 'validPassword' },
        metadata,
      );

      expect(res.user.id).toBe('user-1');
      expect(res.user.email).toBe('admin@example.com');
      expect(res.user.role).toBe('SUPER_ADMIN');
      expect(res.sessionToken).toHaveLength(64);
      expect(res.expiresAt).toBeInstanceOf(Date);

      // Verify passwordHash is never leaked in the returned user object
      expect(
        (res.user as unknown as Record<string, unknown>).passwordHash,
      ).toBeUndefined();

      // Verify adminUser update resets lockout and updates lastLoginAt
      expect(prisma.adminUser.update).toHaveBeenCalledWith({
        where: { id: 'user-1' },
        data: {
          failedLoginAttempts: 0,
          lockedUntil: null,
          lastLoginAt: expect.any(Date) as unknown as Date,
        },
      });

      // Verify session was created with hashed token and metadata
      const expectedHash = crypto
        .createHash('sha256')
        .update(res.sessionToken)
        .digest('hex');

      expect(prisma.session.create).toHaveBeenCalledWith({
        data: {
          adminUserId: 'user-1',
          tokenHash: expectedHash,
          expiresAt: expect.any(Date) as unknown as Date,
          ipAddress: '10.0.0.1',
          userAgent: 'AdminPanel/1.0',
        },
      });
    });
  });

  describe('logout', () => {
    it('should soft-revoke session by setting revokedAt for matching token hash', async () => {
      const rawToken = 'my-test-token-12345';
      const expectedHash = crypto
        .createHash('sha256')
        .update(rawToken)
        .digest('hex');

      await service.logout(rawToken);

      expect(prisma.session.updateMany).toHaveBeenCalledWith({
        where: { tokenHash: expectedHash, revokedAt: null },
        data: { revokedAt: expect.any(Date) as unknown as Date },
      });
    });

    it('should revoke push subscription if endpoint is provided on logout (R3)', async () => {
      const rawToken = 'my-test-token-12345';

      (prisma.session.findUnique as jest.Mock).mockResolvedValue({
        adminUserId: 'admin-1',
      });

      const mockPushService = {
        revokeByEndpoint: jest.fn().mockResolvedValue(null),
      };
      (service as any).pushSubscriptionService = mockPushService;

      await service.logout(rawToken, 'https://push.example.com/sub-1');

      expect(mockPushService.revokeByEndpoint).toHaveBeenCalledWith(
        'admin-1',
        'https://push.example.com/sub-1',
      );
    });

    it('should do nothing if token is empty', async () => {
      await service.logout('');
      expect(prisma.session.updateMany).not.toHaveBeenCalled();
    });

    it('should close SSE connections for the session after DB revocation and ignore registry errors', async () => {
      const rawToken = 'sse-logout-token';
      (prisma.session.findUnique as jest.Mock).mockResolvedValue({
        id: 'sess-99',
        adminUserId: 'admin-1',
      });
      const mockRegistry = {
        closeBySessionId: jest.fn(),
      };
      (service as any).sseConnectionRegistry = mockRegistry;

      await service.logout(rawToken);
      expect(mockRegistry.closeBySessionId).toHaveBeenCalledWith(
        'sess-99',
        'logout',
      );

      mockRegistry.closeBySessionId.mockImplementation(() => {
        throw new Error('registry error');
      });
      await expect(service.logout(rawToken)).resolves.toBeUndefined();
    });
  });

  describe('validateSession', () => {
    it('should return null if session token is empty string', async () => {
      const res = await service.validateSession('');
      expect(res).toBeNull();
      expect(prisma.session.findUnique).not.toHaveBeenCalled();
    });

    it('should return null if session not found', async () => {
      (prisma.session.findUnique as jest.Mock).mockResolvedValue(null);
      const res = await service.validateSession('token');
      expect(res).toBeNull();
    });

    it('should return null if session expired', async () => {
      (prisma.session.findUnique as jest.Mock).mockResolvedValue({
        expiresAt: new Date(Date.now() - 10000),
        adminUser: { isActive: true },
      });
      const res = await service.validateSession('token');
      expect(res).toBeNull();
    });

    it('should return null if session revoked', async () => {
      (prisma.session.findUnique as jest.Mock).mockResolvedValue({
        expiresAt: new Date(Date.now() + 10000),
        revokedAt: new Date(),
        adminUser: { isActive: true },
      });
      const res = await service.validateSession('token');
      expect(res).toBeNull();
    });

    it('should return null if admin user is inactive', async () => {
      (prisma.session.findUnique as jest.Mock).mockResolvedValue({
        expiresAt: new Date(Date.now() + 10000),
        revokedAt: null,
        adminUser: { isActive: false },
      });
      const res = await service.validateSession('token');
      expect(res).toBeNull();
    });

    it('should return safe user if session valid with lockedUntil null', async () => {
      (prisma.session.findUnique as jest.Mock).mockResolvedValue({
        id: '1',
        expiresAt: new Date(Date.now() + 10000),
        revokedAt: null,
        adminUser: {
          id: '1',
          email: 'x@x.com',
          role: Role.ADMIN,
          isActive: true,
          lockedUntil: null,
        },
      });
      const res = await service.validateSession('token');
      expect(res).toEqual({ id: '1', email: 'x@x.com', role: Role.ADMIN });
    });

    it('should return null if admin user is currently locked', async () => {
      (prisma.session.findUnique as jest.Mock).mockResolvedValue({
        id: '1',
        expiresAt: new Date(Date.now() + 10000),
        revokedAt: null,
        adminUser: {
          id: '1',
          email: 'locked@x.com',
          role: Role.ADMIN,
          isActive: true,
          lockedUntil: new Date(Date.now() + 60_000),
        },
      });
      const res = await service.validateSession('token');
      expect(res).toBeNull();
    });

    it('should return safe user if admin lock has just expired', async () => {
      (prisma.session.findUnique as jest.Mock).mockResolvedValue({
        id: '1',
        expiresAt: new Date(Date.now() + 10000),
        revokedAt: null,
        adminUser: {
          id: '1',
          email: 'unlocked@x.com',
          role: Role.SUPER_ADMIN,
          isActive: true,
          lockedUntil: new Date(Date.now() - 1000),
        },
      });
      const res = await service.validateSessionWithId('token');
      expect(res).toEqual({
        sessionId: '1',
        user: { id: '1', email: 'unlocked@x.com', role: Role.SUPER_ADMIN },
      });
    });

    it('should return null when session expiresAt equals now (boundary)', async () => {
      const fixedNow = new Date('2026-11-26T00:00:00.000Z');
      jest.useFakeTimers().setSystemTime(fixedNow);
      try {
        (prisma.session.findUnique as jest.Mock).mockResolvedValue({
          id: '1',
          expiresAt: new Date('2026-11-26T00:00:00.000Z'),
          revokedAt: null,
          adminUser: {
            id: '1',
            email: 'boundary@x.com',
            role: Role.ADMIN,
            isActive: true,
            lockedUntil: null,
          },
        });
        const res = await service.validateSession('token');
        expect(res).toBeNull();
      } finally {
        jest.useRealTimers();
      }
    });
  });
});
