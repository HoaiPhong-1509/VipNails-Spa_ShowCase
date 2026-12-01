import { Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'crypto';
import type { WorkerName } from '../contracts/worker-health.contract';
import {
  OperationalErrorCategory,
  redactSensitiveString,
  sanitizeOperationalContext,
} from '../utils/operational-error-sanitizer';

export const OPS_EVENT_BUFFER_MAX_SIZE = 200;

export type OperationalEventName =
  | 'worker.started'
  | 'worker.stopped'
  | 'worker.disabled'
  | 'worker.poll.started'
  | 'worker.poll.completed'
  | 'worker.poll.failed'
  | 'worker.batch.completed'
  | 'worker.batch.partial_failure'
  | 'worker.batch.failed'
  | 'worker.health.degraded'
  | 'worker.health.recovered'
  | 'retention.run.started'
  | 'retention.run.completed'
  | 'retention.run.failed'
  | 'retention.batch_limit_reached'
  | 'push.delivery.failed'
  | 'push.delivery.ambiguous_quarantined'
  | 'push.delivery.late_ack_after_lease_loss'
  | 'push.vapid.auth_error'
  | 'push.subscription.expired'
  | 'ops.manual.ambiguous_acknowledged';

export type OperationalEventSeverity = 'DEBUG' | 'INFO' | 'WARN' | 'ERROR';

export interface OperationalEventRecord {
  id: string;
  event: OperationalEventName;
  severity: OperationalEventSeverity;
  workerName: WorkerName;
  correlationId: string;
  timestamp: string;
  durationMs: number | null;
  claimedCount: number | null;
  succeededCount: number | null;
  failedCount: number | null;
  errorCategory: OperationalErrorCategory | null;
  errorCode: string | null;
  targetId: string | null;
  details: Record<string, string | number | boolean | null>;
}

export interface RecordOperationalEventInput {
  event: OperationalEventName;
  severity: OperationalEventSeverity;
  workerName: WorkerName;
  correlationId?: string;
  durationMs?: number | null;
  claimedCount?: number | null;
  succeededCount?: number | null;
  failedCount?: number | null;
  errorCategory?: OperationalErrorCategory | null;
  errorCode?: string | null;
  targetId?: string | null;
  details?: Record<string, unknown>;
  /** Set false for high-frequency idle poll ticks so they do not evict actionable operational events. */
  storeInRingBuffer?: boolean;
  /** Optional NestJS Logger instance from calling worker so per-worker log context and spies work cleanly. */
  logger?: Logger;
  /** Optional human-readable text tag preserved inside structured JSON log payload. */
  message?: string;
}

export interface OperationalEventsSnapshot {
  events: OperationalEventRecord[];
  capacity: number;
  currentCount: number;
  totalRecordedSinceBoot: number;
  /** In-memory buffer clears on container/process restart; durable history lives in container stdout JSON logs. */
  persistence: 'IN_MEMORY_SINCE_BOOT';
}

const UUID_REGEX =
  /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

/**
 * Centralized sanitized structured logger and bounded 200-event in-memory ring buffer
 * for notification background workers (Phase H2).
 *
 * Limitation: Ring buffer contents are volatile across backend restarts. Durable multi-day logs
 * are emitted to container stdout/stderr via NestJS Logger without database persistence.
 */
@Injectable()
export class NotificationOpsEventsService {
  private readonly defaultLogger = new Logger(
    NotificationOpsEventsService.name,
  );
  readonly capacity = OPS_EVENT_BUFFER_MAX_SIZE;

  private readonly ring: Array<OperationalEventRecord | undefined> = new Array<
    OperationalEventRecord | undefined
  >(OPS_EVENT_BUFFER_MAX_SIZE);
  private writeIndex = 0;
  private count = 0;
  private totalRecordedSinceBoot = 0;

  recordEvent(input: RecordOperationalEventInput): OperationalEventRecord {
    const safeTargetId =
      typeof input.targetId === 'string' &&
      UUID_REGEX.test(input.targetId.trim())
        ? input.targetId.trim()
        : null;

    const safeCorrelationId = input.correlationId?.trim()
      ? redactSensitiveString(input.correlationId.trim(), 64)
      : randomUUID();
    const safeErrorCode =
      typeof input.errorCode === 'string' && input.errorCode.trim().length > 0
        ? redactSensitiveString(input.errorCode.trim(), 64)
        : null;
    const safeMessage =
      typeof input.message === 'string' && input.message.trim().length > 0
        ? redactSensitiveString(input.message.trim(), 160)
        : undefined;

    const record: OperationalEventRecord = {
      id: randomUUID(),
      event: input.event,
      severity: input.severity,
      workerName: input.workerName,
      correlationId: safeCorrelationId || randomUUID(),
      timestamp: new Date().toISOString(),
      durationMs:
        typeof input.durationMs === 'number' &&
        Number.isFinite(input.durationMs)
          ? Math.max(0, Math.round(input.durationMs))
          : null,
      claimedCount:
        typeof input.claimedCount === 'number' &&
        Number.isFinite(input.claimedCount)
          ? Math.max(0, Math.floor(input.claimedCount))
          : null,
      succeededCount:
        typeof input.succeededCount === 'number' &&
        Number.isFinite(input.succeededCount)
          ? Math.max(0, Math.floor(input.succeededCount))
          : null,
      failedCount:
        typeof input.failedCount === 'number' &&
        Number.isFinite(input.failedCount)
          ? Math.max(0, Math.floor(input.failedCount))
          : null,
      errorCategory: input.errorCategory ?? null,
      errorCode: safeErrorCode,
      targetId: safeTargetId,
      details: sanitizeOperationalContext(input.details),
    };

    const shouldStore = input.storeInRingBuffer ?? true;
    if (shouldStore) {
      this.ring[this.writeIndex] = record;
      this.writeIndex = (this.writeIndex + 1) % this.capacity;
      if (this.count < this.capacity) {
        this.count++;
      }
      this.totalRecordedSinceBoot++;
    }

    const logTarget = input.logger ?? this.defaultLogger;
    const serialized = JSON.stringify({
      event: record.event,
      severity: record.severity,
      workerName: record.workerName,
      correlationId: record.correlationId,
      timestamp: record.timestamp,
      ...(record.durationMs !== null ? { durationMs: record.durationMs } : {}),
      ...(record.claimedCount !== null
        ? { claimedCount: record.claimedCount }
        : {}),
      ...(record.succeededCount !== null
        ? { succeededCount: record.succeededCount }
        : {}),
      ...(record.failedCount !== null
        ? { failedCount: record.failedCount }
        : {}),
      ...(record.errorCategory ? { errorCategory: record.errorCategory } : {}),
      ...(record.errorCode ? { errorCode: record.errorCode } : {}),
      ...(record.targetId ? { targetId: record.targetId } : {}),
      ...(Object.keys(record.details).length > 0
        ? { details: record.details }
        : {}),
      ...(input.message ? { message: safeMessage } : {}),
    });

    switch (record.severity) {
      case 'ERROR':
        logTarget.error(serialized);
        break;
      case 'WARN':
        logTarget.warn(serialized);
        break;
      case 'INFO':
        logTarget.log(serialized);
        break;
      case 'DEBUG':
      default:
        logTarget.debug(serialized);
        break;
    }

    return {
      ...record,
      details: { ...record.details },
    };
  }

  /**
   * Read-only snapshot of stored operational events, ordered newest-first.
   */
  getRecentEvents(limit = 50): OperationalEventsSnapshot {
    const safeLimit = Math.max(
      1,
      Math.min(this.capacity, Math.floor(limit || 50)),
    );
    const events: OperationalEventRecord[] = [];

    for (let i = 0; i < this.count && events.length < safeLimit; i++) {
      const idx = (this.writeIndex - 1 - i + this.capacity) % this.capacity;
      const item = this.ring[idx];
      if (item) {
        events.push({
          ...item,
          details: { ...item.details },
        });
      }
    }

    return {
      events,
      capacity: this.capacity,
      currentCount: this.count,
      totalRecordedSinceBoot: this.totalRecordedSinceBoot,
      persistence: 'IN_MEMORY_SINCE_BOOT',
    };
  }
}
