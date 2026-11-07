import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { PrismaService } from './prisma/prisma.service';

export interface ReadinessResponse {
  status: 'ready';
}

/**
 * Sanitizes readiness error messages before emitting to server logs.
 * Ensures connection strings, database credentials, internal hostnames,
 * and key-value secrets are completely stripped or masked.
 */
export function sanitizeReadinessErrorMessage(error: unknown): string {
  if (!error) return 'Unknown database error';
  let rawMsg = '';
  if (error instanceof Error) {
    rawMsg = error.message;
  } else if (typeof error === 'string') {
    rawMsg = error;
  } else {
    try {
      rawMsg = JSON.stringify(error);
    } catch {
      rawMsg = 'Non-serializable error';
    }
  }

  // 1. Redact database connection URLs completely (e.g. postgresql://user:pass@host:5432/db)
  let sanitized = rawMsg.replace(
    /(?:postgresql|postgres|mysql|mariadb|sqlite|mongodb):\/\/[^\s"'<>]+/gi,
    '[DATABASE_URL_REDACTED]',
  );

  // 2. Sanitize standalone URI credential patterns (e.g. ://user:secret@)
  sanitized = sanitized.replace(/(:\/\/)([^:@\s]+)(:[^@\s]+)?@/g, '$1***:***@');

  // 3. Sanitize key-value credential assignments (e.g. password=xyz, secret=xyz)
  sanitized = sanitized.replace(
    /(password|passwd|pwd|secret|key|token)=([^\s&;,]+)/gi,
    '$1=***',
  );

  // 4. Bound message length to 200 chars to prevent log flooding
  if (sanitized.length > 200) {
    sanitized = sanitized.slice(0, 200) + '... [truncated]';
  }

  return sanitized;
}

@Injectable()
export class AppService {
  private readonly logger = new Logger(AppService.name);

  constructor(private readonly prisma: PrismaService) {}

  getHello(): string {
    return 'Hello World!';
  }

  /**
   * Performs an atomic readiness check against PostgreSQL.
   *
   * Note on Promise.race:
   * Promise.race enforces a bounded client timeout (default 3000ms), but does NOT cancel
   * the underlying database query in PostgreSQL/Prisma if the timeout occurs first.
   * An empty rejection handler is attached to queryPromise to ensure that any late
   * error from a timed-out query does not cause an unhandled promise rejection.
   */
  async checkReadiness(timeoutMs = 3000): Promise<ReadinessResponse> {
    let timer: NodeJS.Timeout | undefined;
    const timeoutPromise = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        reject(new Error(`Database check timed out after ${timeoutMs}ms`));
      }, timeoutMs);
      if (typeof timer.unref === 'function') {
        timer.unref();
      }
    });

    const queryPromise = this.prisma.$queryRaw`SELECT 1`;
    // Attach an empty rejection handler to prevent unhandledRejection if the query fails after a timeout
    queryPromise.catch(() => {});

    try {
      await Promise.race([queryPromise, timeoutPromise]);
      return { status: 'ready' };
    } catch (error: unknown) {
      const sanitized = sanitizeReadinessErrorMessage(error);
      this.logger.error(`Readiness check failed: ${sanitized}`);
      throw new ServiceUnavailableException({ status: 'not_ready' });
    } finally {
      if (timer) {
        clearTimeout(timer);
      }
    }
  }
}
