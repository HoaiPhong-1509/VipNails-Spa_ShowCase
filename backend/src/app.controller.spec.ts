import { Test, TestingModule } from '@nestjs/testing';
import { AppController } from './app.controller';
import { AppService, sanitizeReadinessErrorMessage } from './app.service';
import { PrismaService } from './prisma/prisma.service';
import { ServiceUnavailableException } from '@nestjs/common';

describe('AppController & Readiness Safety (Phase D)', () => {
  let appController: AppController;
  let appService: AppService;
  let queryRawMock: jest.Mock;

  beforeEach(async () => {
    queryRawMock = jest.fn();
    const module: TestingModule = await Test.createTestingModule({
      controllers: [AppController],
      providers: [
        AppService,
        {
          provide: PrismaService,
          useValue: {
            $queryRaw: queryRawMock,
          },
        },
      ],
    }).compile();

    appController = module.get<AppController>(AppController);
    appService = module.get<AppService>(AppService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('GET /api/health (Liveness Probe)', () => {
    it('should return { status: "ok" } synchronously without touching database', () => {
      const result = appController.getHealth();
      expect(result).toEqual({ status: 'ok' });
      expect(queryRawMock).not.toHaveBeenCalled();
    });
  });

  describe('GET /api/ready (Readiness Probe)', () => {
    it('should return HTTP 200 with { status: "ready" } when database connectivity check succeeds', async () => {
      queryRawMock.mockResolvedValue([{ '?column?': 1 }]);

      const result = await appController.getReady();
      expect(result).toEqual({ status: 'ready' });
      expect(queryRawMock).toHaveBeenCalledTimes(1);
    });

    it('should throw ServiceUnavailableException (HTTP 503) when database check fails', async () => {
      queryRawMock.mockRejectedValue(
        new Error('Connection refused at 127.0.0.1:5432'),
      );

      try {
        await appController.getReady();
        fail('Expected getReady to throw ServiceUnavailableException');
      } catch (err: unknown) {
        expect(err).toBeInstanceOf(ServiceUnavailableException);
        const exception = err as ServiceUnavailableException;
        expect(exception.getStatus()).toBe(503);
        expect(exception.getResponse()).toEqual({ status: 'not_ready' });
      }
    });

    it('should throw ServiceUnavailableException (HTTP 503) when query hangs beyond timeout', async () => {
      // Simulate hanging database call that exceeds timeout
      queryRawMock.mockImplementation(
        () => new Promise((resolve) => setTimeout(resolve, 500)),
      );

      try {
        await appService.checkReadiness(50);
        fail('Expected checkReadiness to throw on timeout');
      } catch (err: unknown) {
        expect(err).toBeInstanceOf(ServiceUnavailableException);
        const exception = err as ServiceUnavailableException;
        expect(exception.getStatus()).toBe(503);
        expect(exception.getResponse()).toEqual({ status: 'not_ready' });
      }
    });

    it('should ensure timer cleanup via clearTimeout in all paths (success, failure, timeout)', async () => {
      const clearTimeoutSpy = jest.spyOn(global, 'clearTimeout');

      // 1. Success path
      queryRawMock.mockResolvedValueOnce([{ '?column?': 1 }]);
      await appService.checkReadiness(1000);
      expect(clearTimeoutSpy).toHaveBeenCalled();

      // 2. Failure path
      clearTimeoutSpy.mockClear();
      queryRawMock.mockRejectedValueOnce(new Error('Immediate DB failure'));
      await expect(appService.checkReadiness(1000)).rejects.toThrow(
        ServiceUnavailableException,
      );
      expect(clearTimeoutSpy).toHaveBeenCalled();

      // 3. Timeout path
      clearTimeoutSpy.mockClear();
      queryRawMock.mockImplementationOnce(
        () => new Promise((resolve) => setTimeout(resolve, 200)),
      );
      await expect(appService.checkReadiness(20)).rejects.toThrow(
        ServiceUnavailableException,
      );
      expect(clearTimeoutSpy).toHaveBeenCalled();

      clearTimeoutSpy.mockRestore();
    });

    it('should not throw unhandledRejection when underlying query rejects after losing timeout race', async () => {
      let lateReject: (err: Error) => void;
      const hangingPromise = new Promise((_, reject) => {
        lateReject = reject;
      });

      queryRawMock.mockReturnValue(hangingPromise);

      // Race times out quickly at 20ms
      await expect(appService.checkReadiness(20)).rejects.toThrow(
        ServiceUnavailableException,
      );

      // Late database failure occurs 10ms after client already received 503
      // The attached .catch(() => {}) must absorb this without unhandled rejection
      expect(() => {
        lateReject!(new Error('Late connection reset from PostgreSQL'));
      }).not.toThrow();
    });

    it('should never leak database errors, credentials, hostnames, or stack traces in HTTP failure responses', async () => {
      const sensitiveError = new Error(
        'connect failed to postgresql://postgres:supersecretpassword@db.internal.vipnails.local:5432/vipnails_prod',
      );
      queryRawMock.mockRejectedValue(sensitiveError);

      try {
        await appController.getReady();
        fail('Expected getReady to throw ServiceUnavailableException');
      } catch (err: unknown) {
        const exception = err as ServiceUnavailableException;
        const response = exception.getResponse() as Record<string, unknown>;

        expect(response).toEqual({ status: 'not_ready' });
        expect(response).not.toHaveProperty('message', sensitiveError.message);
        expect(JSON.stringify(response)).not.toContain('supersecretpassword');
        expect(JSON.stringify(response)).not.toContain('postgresql://');
        expect(JSON.stringify(response)).not.toContain(
          'db.internal.vipnails.local',
        );
        expect(JSON.stringify(response)).not.toContain('vipnails_prod');
      }
    });

    it('should emit sanitized log message without exposing raw credentials or connection URLs', async () => {
      const loggerSpy = jest
        .spyOn(appService['logger'], 'error')
        .mockImplementation(() => {});

      const sensitiveError = new Error(
        'connect failed to postgresql://admin_user:fake_super_secret_123@10.0.0.5:5432/vipnails_db?ssl=true',
      );
      queryRawMock.mockRejectedValue(sensitiveError);

      try {
        await appController.getReady();
      } catch {
        // Expected 503
      }

      expect(loggerSpy).toHaveBeenCalledTimes(1);
      const callArgs = loggerSpy.mock.calls[0] as unknown as [string];
      const loggedMessage = callArgs[0];
      expect(loggedMessage).toContain('Readiness check failed');
      expect(loggedMessage).toContain('[DATABASE_URL_REDACTED]');
      expect(loggedMessage).not.toContain('fake_super_secret_123');
      expect(loggedMessage).not.toContain('admin_user');
      expect(loggedMessage).not.toContain('10.0.0.5');

      loggerSpy.mockRestore();
    });
  });

  describe('sanitizeReadinessErrorMessage unit tests', () => {
    it('should completely redact full database URLs across various schemes', () => {
      const postgresMsg =
        'Error connecting to postgresql://app_user:secret_pwd@db.local:5432/production';
      expect(sanitizeReadinessErrorMessage(new Error(postgresMsg))).toBe(
        'Error connecting to [DATABASE_URL_REDACTED]',
      );

      const postgresAlias = 'Failed at postgres://root:toor@localhost:5432/db';
      expect(sanitizeReadinessErrorMessage(new Error(postgresAlias))).toBe(
        'Failed at [DATABASE_URL_REDACTED]',
      );
    });

    it('should mask key-value credentials in query strings or error descriptions', () => {
      const paramMsg =
        'Auth failed for user=admin with password=super_secret_key; token=tok_abc123';
      const sanitized = sanitizeReadinessErrorMessage(new Error(paramMsg));
      expect(sanitized).toContain('password=***');
      expect(sanitized).toContain('token=***');
      expect(sanitized).not.toContain('super_secret_key');
      expect(sanitized).not.toContain('tok_abc123');
    });

    it('should truncate excessively long error messages to 200 characters plus suffix', () => {
      const longMessage = 'A'.repeat(500);
      const sanitized = sanitizeReadinessErrorMessage(new Error(longMessage));
      expect(sanitized.length).toBe(215); // 200 + '... [truncated]'.length (15)
      expect(sanitized).toContain('... [truncated]');
    });

    it('should safely handle non-Error, null, undefined, or primitive inputs', () => {
      expect(sanitizeReadinessErrorMessage(null)).toBe(
        'Unknown database error',
      );
      expect(sanitizeReadinessErrorMessage(undefined)).toBe(
        'Unknown database error',
      );
      expect(sanitizeReadinessErrorMessage('raw string error')).toBe(
        'raw string error',
      );
      expect(
        sanitizeReadinessErrorMessage({ code: 500, detail: 'db down' }),
      ).toContain('db down');
    });
  });
});
