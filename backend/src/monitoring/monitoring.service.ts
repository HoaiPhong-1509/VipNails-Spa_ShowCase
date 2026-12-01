import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import * as os from 'os';
import * as fs from 'fs/promises';
import * as path from 'path';

export interface MemoryMetrics {
  total: number;
  free: number;
  available: number;
  usedPercent: number;
  processUsed: number;
  source: 'procfs' | 'os_fallback';
}

export interface BackupStatusResponse {
  configured: boolean;
  remoteConfigured: boolean;
  remoteUploaded: boolean;
  remoteVerified: boolean;
  restoreTested: boolean;
  status: string;
  latestRunStatus: string;
  latestRunAt: string | null;
  lastSuccessAt: string | null;
  lastFailureAt: string | null;
  lastBackupSize: number;
  lastBackupType: string | null;
  freshness: 'FRESH' | 'STALE' | 'MISSING' | 'INVALID';
  isStale: boolean;
  isFresh: boolean;
  ageSeconds: number | null;
  error: string | null;
  message?: string;
}

@Injectable()
export class MonitoringService {
  private readonly logger = new Logger(MonitoringService.name);

  constructor(private prisma: PrismaService) {}

  async getHealth() {
    let dbStatus = 'down';
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      dbStatus = 'up';
    } catch (error: unknown) {
      const rawMsg =
        error instanceof Error ? error.message : 'Unknown database error';
      // Sanitize: strip connection URI passwords if any (e.g., :password@)
      const sanitized = rawMsg.replace(
        /(:\/\/)([^:@\s]+)(:[^@\s]+)?@/g,
        '$1$2:***@',
      );
      this.logger.error(`Database health check failed: ${sanitized}`);
    }

    return {
      status: dbStatus === 'up' ? 'up' : 'down',
      timestamp: new Date().toISOString(),
      components: {
        backend: 'up',
        database: dbStatus,
        nginx: 'up', // Assumed up if request reached backend
      },
    };
  }

  /**
   * Safely parses /proc/meminfo content to extract MemTotal, MemAvailable, and MemFree.
   * Returns parsed byte values if valid, or null if unreadable/missing/corrupt.
   */
  parseMemInfoContent(
    content: string,
  ): { total: number; available: number; free: number } | null {
    if (!content || typeof content !== 'string') return null;

    let totalKb: number | null = null;
    let availableKb: number | null = null;
    let freeKb: number | null = null;

    const lines = content.split('\n');
    for (const line of lines) {
      const match = line.match(/^([A-Za-z0-9_()]+):\s*(\d+)\s*kB/i);
      if (match) {
        const key = match[1];
        const val = parseInt(match[2], 10);
        if (Number.isSafeInteger(val) && val >= 0) {
          if (key === 'MemTotal') totalKb = val;
          else if (key === 'MemAvailable') availableKb = val;
          else if (key === 'MemFree') freeKb = val;
        }
      }
    }

    if (
      totalKb === null ||
      totalKb <= 0 ||
      availableKb === null ||
      availableKb < 0
    ) {
      return null;
    }

    const total = totalKb * 1024;
    const available = Math.min(total, availableKb * 1024);
    const free = freeKb !== null ? Math.min(total, freeKb * 1024) : available;

    if (!Number.isSafeInteger(total) || !Number.isSafeInteger(available)) {
      return null;
    }

    return { total, available, free };
  }

  /**
   * Reads and parses /proc/meminfo on Linux environments.
   * Returns null on Windows, macOS, missing file, or read failure without throwing.
   */
  async getLinuxMemInfo(): Promise<{
    total: number;
    available: number;
    free: number;
  } | null> {
    try {
      const content = await fs.readFile('/proc/meminfo', 'utf8');
      return this.parseMemInfoContent(content);
    } catch {
      return null;
    }
  }

  async getResources() {
    let disk = { total: 0, free: 0, usedPercent: 0 };
    try {
      // In Docker, statfs on '/' gives the container's overlay fs usage
      const stats = await fs.statfs('/');
      const total = stats.blocks * stats.bsize;
      const free = stats.bavail * stats.bsize;
      disk = {
        total,
        free,
        usedPercent: total > 0 ? Math.round(((total - free) / total) * 100) : 0,
      };
    } catch (e) {
      this.logger.error('Failed to read disk stats', e);
    }

    const memInfo = await this.getLinuxMemInfo();
    let memory: MemoryMetrics;
    const processUsed = process.memoryUsage().rss;

    if (memInfo && memInfo.total > 0) {
      const usedBytes = Math.max(0, memInfo.total - memInfo.available);
      const usedPercent = Math.min(
        100,
        Math.max(0, Math.round((usedBytes / memInfo.total) * 100)),
      );
      memory = {
        total: memInfo.total,
        free: memInfo.free,
        available: memInfo.available,
        usedPercent,
        processUsed,
        source: 'procfs',
      };
    } else {
      const total = os.totalmem();
      const free = os.freemem();
      const usedBytes = Math.max(0, total - free);
      const usedPercent =
        total > 0
          ? Math.min(100, Math.max(0, Math.round((usedBytes / total) * 100)))
          : 0;
      memory = {
        total,
        free,
        available: free, // Fallback when MemAvailable is unavailable (e.g. Windows/macOS)
        usedPercent,
        processUsed,
        source: 'os_fallback',
      };
    }

    return {
      memory,
      cpu: {
        loadavg: os.loadavg(), // [1, 5, 15] minute load averages
        cores: os.cpus().length,
      },
      disk,
      uptime: os.uptime(), // Host uptime
      processUptime: process.uptime(),
    };
  }

  async getBackupStatus(): Promise<BackupStatusResponse> {
    const candidatePaths = [
      process.env.BACKUP_STATUS_PATH,
      '/app/scripts/backup/backup-status.json',
      path.resolve(process.cwd(), '../scripts/backup/backup-status.json'),
      path.resolve(process.cwd(), 'scripts/backup/backup-status.json'),
    ].filter(Boolean) as string[];

    for (const filePath of candidatePaths) {
      try {
        const data = await fs.readFile(filePath, 'utf8');
        const parsed = JSON.parse(data) as Record<string, unknown>;

        const rawStatus =
          (parsed.status as string) ||
          (parsed.latest_run_status as string) ||
          'UNKNOWN';
        const isLocalOnly = rawStatus === 'LOCAL_ONLY';
        const isOkOrSuccess = rawStatus === 'OK' || rawStatus === 'SUCCESS';
        const isFailed = rawStatus === 'FAILED';

        const lastSuccessAt =
          (parsed.last_successful_remote_backup_at as string) ||
          (parsed.last_success_at as string) ||
          null;

        const hasRemoteConfigured = parsed.remote_configured !== undefined;
        const remoteConfigured = hasRemoteConfigured
          ? Boolean(parsed.remote_configured)
          : !isLocalOnly && (isOkOrSuccess || Boolean(lastSuccessAt));

        const remoteUploaded = Boolean(parsed.remote_uploaded);
        // Truthful: always false unless explicitly recorded by verification probe
        const remoteVerified = Boolean(parsed.remote_verified);
        const restoreTested = Boolean(parsed.restore_tested);

        const lastFailureAt = (parsed.last_failure_at as string) || null;
        const lastBackupSize =
          (parsed.last_successful_remote_backup_size as number) ||
          (parsed.last_backup_size as number) ||
          0;
        const lastBackupType =
          (parsed.last_successful_remote_backup_type as string) ||
          (parsed.last_backup_type as string) ||
          null;

        const latestRunAt =
          (parsed.latest_run_at as string) ||
          (parsed.last_failure_at as string) ||
          lastSuccessAt;
        const latestRunStatus =
          (parsed.latest_run_status as string) || rawStatus;

        // Freshness evaluation (30-hour threshold)
        let freshness: 'FRESH' | 'STALE' | 'MISSING' | 'INVALID' = 'MISSING';
        let isStale = true;
        let isFresh = false;
        let ageSeconds: number | null = null;

        if (lastSuccessAt && typeof lastSuccessAt === 'string') {
          const timestampMs = Date.parse(lastSuccessAt);
          const nowMs = Date.now();
          if (Number.isNaN(timestampMs)) {
            freshness = 'INVALID';
          } else if (timestampMs > nowMs + 60 * 1000) {
            // Future timestamp beyond 1m clock skew
            freshness = 'INVALID';
          } else {
            const ageMs = nowMs - timestampMs;
            ageSeconds = Math.max(0, Math.floor(ageMs / 1000));
            const THIRTY_HOURS_MS = 30 * 60 * 60 * 1000;
            if (ageMs <= THIRTY_HOURS_MS) {
              freshness = 'FRESH';
              isFresh = true;
              isStale = false;
            } else {
              freshness = 'STALE';
              isFresh = false;
              isStale = true;
            }
          }
        }

        // Cleanse output: only return whitelist of safe fields
        let effectiveStatus = rawStatus;
        if (isLocalOnly) {
          effectiveStatus = 'LOCAL_ONLY';
        } else if (!remoteConfigured && !isFailed && !isOkOrSuccess) {
          effectiveStatus = 'UNCONFIGURED';
        }

        return {
          configured: remoteConfigured,
          remoteConfigured,
          remoteUploaded,
          remoteVerified,
          restoreTested,
          status: effectiveStatus,
          latestRunStatus,
          latestRunAt,
          lastSuccessAt,
          lastFailureAt,
          lastBackupSize,
          lastBackupType,
          freshness,
          isStale,
          isFresh,
          ageSeconds,
          error: (parsed.error as string) || null,
          message: !remoteConfigured
            ? 'Remote backup is not configured (Local dump only).'
            : undefined,
        };
      } catch {
        // Continue searching in fallback locations
      }
    }

    // If the file is not found, it means backups haven't run or volume is not mounted
    return {
      configured: false,
      remoteConfigured: false,
      remoteUploaded: false,
      remoteVerified: false,
      restoreTested: false,
      status: 'UNKNOWN',
      latestRunStatus: 'NONE',
      latestRunAt: null,
      lastSuccessAt: null,
      lastFailureAt: null,
      lastBackupSize: 0,
      lastBackupType: null,
      freshness: 'MISSING',
      isStale: true,
      isFresh: false,
      ageSeconds: null,
      message: 'Not configured',
      error: null,
    };
  }
}
