import { Test, TestingModule } from '@nestjs/testing';
import { MonitoringService } from './monitoring.service';
import { PrismaService } from '../prisma/prisma.service';
import * as os from 'os';
import * as fs from 'fs/promises';

jest.mock('os');
jest.mock('fs/promises');

describe('MonitoringService', () => {
  let service: MonitoringService;
  let prisma: PrismaService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        MonitoringService,
        {
          provide: PrismaService,
          useValue: {
            $queryRaw: jest.fn(),
          },
        },
      ],
    }).compile();

    service = module.get<MonitoringService>(MonitoringService);
    prisma = module.get<PrismaService>(PrismaService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('getHealth', () => {
    it('should return up when database is connected', async () => {
      (prisma.$queryRaw as jest.Mock).mockResolvedValue([{ '?column?': 1 }]);
      const result = await service.getHealth();
      expect(result.status).toBe('up');
      expect(result.components.database).toBe('up');
    });

    it('should return down and sanitize error when database fails', async () => {
      (prisma.$queryRaw as jest.Mock).mockRejectedValue(
        new Error('FATAL: password authentication failed'),
      );
      const result = await service.getHealth();
      expect(result.status).toBe('down');
      expect(result.components.database).toBe('down');
      expect(result).not.toHaveProperty('error'); // Ensure secret error isn't returned
    });

    it('should sanitize database health-check logger without dumping raw credentials or error objects', async () => {
      const loggerSpy = jest
        .spyOn(service['logger'], 'error')
        .mockImplementation(() => {});
      (prisma.$queryRaw as jest.Mock).mockRejectedValue(
        new Error(
          'connect failed to postgresql://postgres:supersecret@127.0.0.1:5432/vipnails',
        ),
      );
      await service.getHealth();
      expect(loggerSpy).toHaveBeenCalledTimes(1);
      const loggedMsg = String(loggerSpy.mock.calls[0][0]);
      expect(loggedMsg).toContain(
        'Database health check failed: connect failed to postgresql://postgres:***@127.0.0.1:5432/vipnails',
      );
      expect(loggedMsg).not.toContain('supersecret');
      loggerSpy.mockRestore();
    });
  });

  describe('getResources and RAM metrics', () => {
    it('should return accurate host and container scopes with os_fallback when procfs is unavailable', async () => {
      (os.totalmem as jest.Mock).mockReturnValue(2048 * 1024 * 1024);
      (os.freemem as jest.Mock).mockReturnValue(1024 * 1024 * 1024);
      (os.loadavg as jest.Mock).mockReturnValue([1, 1, 1]);
      (os.cpus as jest.Mock).mockReturnValue([1, 2]);
      (os.uptime as jest.Mock).mockReturnValue(100);

      (fs.statfs as jest.Mock).mockResolvedValue({
        blocks: 1000,
        bsize: 1024,
        bavail: 500,
      });

      // fs.readFile for /proc/meminfo fails (e.g. on Windows or non-Linux)
      (fs.readFile as jest.Mock).mockRejectedValue(
        Object.assign(new Error('ENOENT: no such file or directory'), {
          code: 'ENOENT',
        }),
      );

      const result = await service.getResources();
      expect(result.memory.total).toBe(2147483648); // Host memory
      expect(result.memory.free).toBe(1073741824);
      expect(result.memory.available).toBe(1073741824);
      expect(result.memory.usedPercent).toBe(50);
      expect(result.memory.source).toBe('os_fallback');
      expect(result.cpu.loadavg).toEqual([1, 1, 1]); // Host loadavg
      expect(result.disk.total).toBe(1024000); // Container storage
      expect(result.disk.free).toBe(512000);
      expect(result.disk.usedPercent).toBe(50);
    });

    it('should use MemAvailable from /proc/meminfo when available on Linux', async () => {
      (os.totalmem as jest.Mock).mockReturnValue(2048 * 1024 * 1024);
      (os.freemem as jest.Mock).mockReturnValue(100 * 1024 * 1024); // Low raw free due to page cache
      (os.loadavg as jest.Mock).mockReturnValue([0.5, 0.4, 0.3]);
      (os.cpus as jest.Mock).mockReturnValue([1, 2]);
      (os.uptime as jest.Mock).mockReturnValue(500);

      (fs.statfs as jest.Mock).mockResolvedValue({
        blocks: 1000,
        bsize: 1024,
        bavail: 500,
      });

      const mockMemInfo = [
        'MemTotal:        2097152 kB', // 2048 MB
        'MemFree:          102400 kB', // 100 MB
        'MemAvailable:    1572864 kB', // 1536 MB available (cache reclaimable)
        'Buffers:           51200 kB',
        'Cached:          1420264 kB',
      ].join('\n');

      (fs.readFile as jest.Mock).mockImplementation((filePath: string) => {
        if (filePath === '/proc/meminfo') {
          return Promise.resolve(mockMemInfo);
        }
        return Promise.reject(new Error('ENOENT'));
      });

      const result = await service.getResources();
      expect(result.memory.source).toBe('procfs');
      expect(result.memory.total).toBe(2097152 * 1024); // 2147483648
      expect(result.memory.available).toBe(1572864 * 1024); // 1610612736
      expect(result.memory.free).toBe(102400 * 1024); // 104857600
      // usedPercent = Math.round((2048 - 1536) / 2048 * 100) = Math.round(512 / 2048 * 100) = 25%
      expect(result.memory.usedPercent).toBe(25);
    });

    it('should handle fs.statfs failure cleanly', async () => {
      (fs.statfs as jest.Mock).mockRejectedValue(
        new Error('Permission denied'),
      );
      (fs.readFile as jest.Mock).mockRejectedValue(new Error('ENOENT'));

      const result = await service.getResources();
      expect(result.disk.total).toBe(0);
      expect(result.disk.usedPercent).toBe(0);
    });

    describe('parseMemInfoContent unit tests', () => {
      it('should parse valid /proc/meminfo with MemTotal and MemAvailable', () => {
        const meminfo = `
MemTotal:        2000000 kB
MemFree:          100000 kB
MemAvailable:    1500000 kB
Buffers:           50000 kB
Cached:          1350000 kB
`;
        const parsed = service.parseMemInfoContent(meminfo);
        expect(parsed).toEqual({
          total: 2000000 * 1024,
          available: 1500000 * 1024,
          free: 100000 * 1024,
        });
      });

      it('should return null when MemAvailable is missing from /proc/meminfo', () => {
        const meminfo = `
MemTotal:        2000000 kB
MemFree:          100000 kB
Buffers:           50000 kB
Cached:          1350000 kB
`;
        const parsed = service.parseMemInfoContent(meminfo);
        expect(parsed).toBeNull();
      });

      it('should return null when MemTotal is missing or non-positive', () => {
        const missingTotal = 'MemAvailable: 1500000 kB';
        expect(service.parseMemInfoContent(missingTotal)).toBeNull();

        const zeroTotal = 'MemTotal: 0 kB\nMemAvailable: 1000 kB';
        expect(service.parseMemInfoContent(zeroTotal)).toBeNull();
      });

      it('should return null on empty, malformed, or non-string input', () => {
        expect(service.parseMemInfoContent('')).toBeNull();
        expect(
          service.parseMemInfoContent('invalid content without kb'),
        ).toBeNull();
        expect(
          service.parseMemInfoContent(null as unknown as string),
        ).toBeNull();
        expect(
          service.parseMemInfoContent(undefined as unknown as string),
        ).toBeNull();
      });

      it('should clamp available to total if MemAvailable exceeds MemTotal', () => {
        const meminfo = `
MemTotal:        1000000 kB
MemAvailable:    2000000 kB
`;
        const parsed = service.parseMemInfoContent(meminfo);
        expect(parsed).toEqual({
          total: 1000000 * 1024,
          available: 1000000 * 1024,
          free: 1000000 * 1024,
        });
      });

      it('should return bounded usedPercent between 0 and 100 for extreme memory conditions', async () => {
        // Condition A: 100% available (0% used)
        const fullAvailable = `MemTotal: 2000000 kB\nMemAvailable: 2000000 kB`;
        (fs.readFile as jest.Mock).mockResolvedValue(fullAvailable);
        (fs.statfs as jest.Mock).mockResolvedValue({
          blocks: 100,
          bsize: 100,
          bavail: 50,
        });
        (os.loadavg as jest.Mock).mockReturnValue([0, 0, 0]);
        (os.cpus as jest.Mock).mockReturnValue([1]);
        (os.uptime as jest.Mock).mockReturnValue(10);

        let res = await service.getResources();
        expect(res.memory.usedPercent).toBe(0);

        // Condition B: 0 available (100% used)
        const zeroAvailable = `MemTotal: 2000000 kB\nMemAvailable: 0 kB`;
        (fs.readFile as jest.Mock).mockResolvedValue(zeroAvailable);
        res = await service.getResources();
        expect(res.memory.usedPercent).toBe(100);

        // Condition C: Corrupt / NaN line values
        const corruptMemInfo = `MemTotal: abc kB\nMemAvailable: def kB`;
        (fs.readFile as jest.Mock).mockResolvedValue(corruptMemInfo);
        (os.totalmem as jest.Mock).mockReturnValue(1000);
        (os.freemem as jest.Mock).mockReturnValue(500);
        res = await service.getResources();
        expect(res.memory.source).toBe('os_fallback');
        expect(res.memory.usedPercent).toBe(50);
      });
    });
  });

  describe('getBackupStatus', () => {
    it('should sanitize credentials and parse valid backup status', async () => {
      const mockJson = JSON.stringify({
        status: 'SUCCESS',
        last_success_at: '2026-09-20T00:00:00.000Z',
        last_backup_size: 1024,
        B2_APPLICATION_KEY: 'secret123',
        DATABASE_URL: 'postgres://root:password@localhost:5432/db',
      });
      (fs.readFile as jest.Mock).mockResolvedValue(mockJson);

      const result = await service.getBackupStatus();
      expect(result.configured).toBe(true);
      expect(result.status).toBe('SUCCESS');
      expect(result).not.toHaveProperty('B2_APPLICATION_KEY');
      expect(result).not.toHaveProperty('DATABASE_URL');
      expect(Object.keys(result)).not.toContain('B2_APPLICATION_KEY');
      expect(result.remoteVerified).toBe(false);
      expect(result.restoreTested).toBe(false);
    });

    it('should handle missing backup status file', async () => {
      (fs.readFile as jest.Mock).mockRejectedValue(
        Object.assign(new Error('ENOENT'), { code: 'ENOENT' }),
      );
      const result = await service.getBackupStatus();
      expect(result.configured).toBe(false);
      expect(result.status).toBe('UNKNOWN');
      expect(result.message).toBe('Not configured');
      expect(result.isStale).toBe(true);
      expect(result.isFresh).toBe(false);
      expect(result.freshness).toBe('MISSING');
    });

    it('should handle malformed json cleanly', async () => {
      (fs.readFile as jest.Mock).mockResolvedValue('invalid{json');
      const result = await service.getBackupStatus();
      expect(result.configured).toBe(false);
      expect(result.status).toBe('UNKNOWN');
      expect(result.isStale).toBe(true);
    });

    it('should calculate FRESH when last backup is within 30 hours', async () => {
      const twoHoursAgo = new Date(Date.now() - 2 * 3600 * 1000).toISOString();
      const mockJson = JSON.stringify({
        status: 'OK',
        remote_configured: true,
        remote_uploaded: true,
        last_successful_remote_backup_at: twoHoursAgo,
        last_successful_remote_backup_size: 5000000,
        last_successful_remote_backup_type: 'daily',
      });
      (fs.readFile as jest.Mock).mockResolvedValue(mockJson);

      const result = await service.getBackupStatus();
      expect(result.configured).toBe(true);
      expect(result.remoteConfigured).toBe(true);
      expect(result.remoteUploaded).toBe(true);
      expect(result.freshness).toBe('FRESH');
      expect(result.isFresh).toBe(true);
      expect(result.isStale).toBe(false);
      expect(result.ageSeconds).toBeGreaterThanOrEqual(7100);
      expect(result.ageSeconds).toBeLessThanOrEqual(7300);
    });

    it('should calculate STALE when last backup is older than 30 hours', async () => {
      const thirtyFiveHoursAgo = new Date(
        Date.now() - 35 * 3600 * 1000,
      ).toISOString();
      const mockJson = JSON.stringify({
        status: 'OK',
        remote_configured: true,
        remote_uploaded: true,
        last_successful_remote_backup_at: thirtyFiveHoursAgo,
      });
      (fs.readFile as jest.Mock).mockResolvedValue(mockJson);

      const result = await service.getBackupStatus();
      expect(result.freshness).toBe('STALE');
      expect(result.isFresh).toBe(false);
      expect(result.isStale).toBe(true);
      expect(result.ageSeconds).toBeGreaterThan(34 * 3600);
    });

    it('should safely treat invalid date string and future timestamps as INVALID', async () => {
      // Invalid date string
      (fs.readFile as jest.Mock).mockResolvedValue(
        JSON.stringify({ status: 'OK', last_success_at: 'not-a-valid-date' }),
      );
      let result = await service.getBackupStatus();
      expect(result.freshness).toBe('INVALID');
      expect(result.isFresh).toBe(false);
      expect(result.isStale).toBe(true);

      // Future date
      const futureDate = new Date(Date.now() + 24 * 3600 * 1000).toISOString();
      (fs.readFile as jest.Mock).mockResolvedValue(
        JSON.stringify({ status: 'OK', last_success_at: futureDate }),
      );
      result = await service.getBackupStatus();
      expect(result.freshness).toBe('INVALID');
      expect(result.isFresh).toBe(false);
      expect(result.isStale).toBe(true);
    });

    it('should distinguish local-only runs and never mark unconfigured remote backup as verified success', async () => {
      const mockJson = JSON.stringify({
        status: 'LOCAL_ONLY',
        latest_run_status: 'LOCAL_ONLY',
        remote_configured: false,
        remote_uploaded: false,
        remote_verified: false,
        restore_tested: false,
      });
      (fs.readFile as jest.Mock).mockResolvedValue(mockJson);

      const result = await service.getBackupStatus();
      expect(result.configured).toBe(false);
      expect(result.remoteConfigured).toBe(false);
      expect(result.remoteUploaded).toBe(false);
      expect(result.remoteVerified).toBe(false);
      expect(result.restoreTested).toBe(false);
      expect(result.status).toBe('LOCAL_ONLY');
      expect(result.message).toContain('not configured');
    });

    it('should preserve previous successful remote backup metadata when latest run failed', async () => {
      const confirmedDate = new Date(
        Date.now() - 5 * 3600 * 1000,
      ).toISOString();
      const mockJson = JSON.stringify({
        status: 'FAILED',
        latest_run_status: 'FAILED',
        last_failure_at: new Date().toISOString(),
        last_successful_remote_backup_at: confirmedDate,
        last_successful_remote_backup_size: 4096000,
        last_successful_remote_backup_type: 'daily',
        error: 'S3 Network Timeout',
      });
      (fs.readFile as jest.Mock).mockResolvedValue(mockJson);

      const result = await service.getBackupStatus();
      expect(result.status).toBe('FAILED');
      expect(result.latestRunStatus).toBe('FAILED');
      expect(result.lastSuccessAt).toBe(confirmedDate);
      expect(result.lastBackupSize).toBe(4096000);
      expect(result.error).toBe('S3 Network Timeout');
      expect(result.freshness).toBe('FRESH'); // confirmed backup was 5h ago
      expect(result.isFresh).toBe(true);
      expect(result.isStale).toBe(false);
    });
  });
});
