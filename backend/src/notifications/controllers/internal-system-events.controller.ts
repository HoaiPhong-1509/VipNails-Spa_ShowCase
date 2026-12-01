import {
  Controller,
  Post,
  Body,
  UseGuards,
  HttpCode,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiHeader } from '@nestjs/swagger';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationOutboxService } from '../services/notification-outbox.service';
import { InternalTokenGuard } from '../guards/internal-token.guard';
import { InternalSystemEventDto } from '../dto/internal-system-event.dto';
import {
  NOTIFICATION_EVENT_TYPES,
  EVENT_CATEGORY_MAP,
  buildSystemBackupFailedKey,
  buildSystemBackupVerifyFailedKey,
  SystemBackupFailedPayload,
  SystemBackupVerifyFailedPayload,
} from '../contracts/notification-events';

@ApiTags('internal-system-events')
@Controller('internal/system-events')
@UseGuards(InternalTokenGuard)
export class InternalSystemEventsController {
  private readonly logger = new Logger(InternalSystemEventsController.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly outboxService: NotificationOutboxService,
  ) {}

  @Post()
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({
    summary:
      'Ingest internal system backup/verify failure event from host automation script',
  })
  @ApiHeader({
    name: 'X-Internal-Token',
    description:
      'Shared secret internal token for service-to-service authentication',
    required: true,
  })
  @ApiResponse({
    status: 202,
    description: 'Event accepted and enqueued into NotificationOutbox.',
  })
  @ApiResponse({
    status: 400,
    description: 'Invalid event payload or disallowed event type.',
  })
  @ApiResponse({
    status: 401,
    description: 'Missing or invalid X-Internal-Token header.',
  })
  async handleSystemEvent(@Body() dto: InternalSystemEventDto) {
    const reason =
      dto.reason ||
      dto.errorSummary ||
      'System backup/verify operation reported failure';
    const occurredAt =
      dto.occurredAt || dto.failedAt || new Date().toISOString();
    const details = dto.details || dto.metadata || null;

    let deduplicationKey: string;
    let payload: SystemBackupFailedPayload | SystemBackupVerifyFailedPayload;

    if (dto.eventType === NOTIFICATION_EVENT_TYPES.SYSTEM_BACKUP_FAILED) {
      deduplicationKey = buildSystemBackupFailedKey(dto.runId);
      payload = {
        actorAdminId: null,
        occurredAt,
        backupRunId: dto.runId,
        reason,
        details,
      };
    } else {
      deduplicationKey = buildSystemBackupVerifyFailedKey(dto.runId);
      payload = {
        actorAdminId: null,
        occurredAt,
        verifyRunId: dto.runId,
        reason,
        details,
      };
    }

    const result = await this.prisma.$transaction(async (tx) => {
      return this.outboxService.enqueueInTransaction(tx, {
        eventType: dto.eventType,
        category: EVENT_CATEGORY_MAP[dto.eventType],
        deduplicationKey,
        payload,
      });
    });

    if (result.enqueued) {
      this.logger.log(
        `Ingested system event "${dto.eventType}" with key "${deduplicationKey}" (runId: "${dto.runId}")`,
      );
    } else {
      this.logger.warn(
        `System event "${dto.eventType}" with key "${deduplicationKey}" was already enqueued. Deduplicated safely.`,
      );
    }

    return {
      accepted: true,
      enqueued: result.enqueued,
      deduplicationKey: result.deduplicationKey,
    };
  }
}
