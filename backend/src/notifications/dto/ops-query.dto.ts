import {
  IsOptional,
  IsInt,
  Min,
  Max,
  IsEnum,
  IsBoolean,
  IsString,
  MaxLength,
  Validate,
  IsIn,
  IsISO8601,
} from 'class-validator';
import { Type, Transform } from 'class-transformer';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { OutboxStatus, PushDeliveryStatus } from '@prisma/client';
import { IsValidNotificationCursorConstraint } from '../utils/push-endpoint-validator';
import { NOTIFICATION_EVENT_TYPES } from '../contracts/notification-events';

const VALID_EVENT_TYPE_LIST = Object.values(NOTIFICATION_EVENT_TYPES);
const SORT_DIRECTIONS = ['asc', 'desc'] as const;
const OPS_WORKER_NAMES = ['outbox', 'push', 'retention'] as const;
const OPS_SEVERITIES = ['DEBUG', 'INFO', 'WARN', 'ERROR'] as const;
const DELIVERY_FAILURE_FILTER_TYPES = ['ALL', 'STANDARD', 'AMBIGUOUS'] as const;

function parseOptionalQueryBoolean(value: unknown): unknown {
  if (value === undefined || value === null || value === '') {
    return undefined;
  }
  if (value === true || value === 'true' || value === 1 || value === '1') {
    return true;
  }
  if (value === false || value === 'false' || value === 0 || value === '0') {
    return false;
  }
  return value;
}

export class ListOpsOutboxQueryDto {
  @ApiPropertyOptional({
    description: 'Base64url encoded keyset cursor (createdAt + id)',
  })
  @IsOptional()
  @IsString()
  @MaxLength(512)
  @Validate(IsValidNotificationCursorConstraint)
  cursor?: string;

  @ApiPropertyOptional({
    description: 'Page size (1-100, default 20)',
    default: 20,
    minimum: 1,
    maximum: 100,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit: number = 20;

  @ApiPropertyOptional({
    description: 'Filter by NotificationOutbox status',
    enum: OutboxStatus,
  })
  @IsOptional()
  @IsEnum(OutboxStatus)
  status?: OutboxStatus;

  @ApiPropertyOptional({
    description: 'Filter only expired CLAIMED leases',
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    parseOptionalQueryBoolean(value),
  )
  @IsBoolean()
  expiredLeaseOnly?: boolean;

  @ApiPropertyOptional({
    description: 'Filter only PENDING items with retryCount > 0',
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    parseOptionalQueryBoolean(value),
  )
  @IsBoolean()
  retryingOnly?: boolean;

  @ApiPropertyOptional({
    description: 'Filter by notification eventType',
    enum: VALID_EVENT_TYPE_LIST,
  })
  @IsOptional()
  @IsIn(VALID_EVENT_TYPE_LIST)
  eventType?: string;

  @ApiPropertyOptional({
    description: 'Sort order by createdAt',
    enum: SORT_DIRECTIONS,
    default: 'desc',
  })
  @IsOptional()
  @IsIn(SORT_DIRECTIONS)
  sortOrder: 'asc' | 'desc' = 'desc';

  @ApiPropertyOptional({
    description: 'Lower createdAt bound (ISO-8601)',
  })
  @IsOptional()
  @IsISO8601()
  from?: string;

  @ApiPropertyOptional({
    description: 'Upper createdAt bound (ISO-8601)',
  })
  @IsOptional()
  @IsISO8601()
  to?: string;
}

export class ListOpsDeliveriesQueryDto {
  @ApiPropertyOptional({
    description: 'Base64url encoded keyset cursor (createdAt + id)',
  })
  @IsOptional()
  @IsString()
  @MaxLength(512)
  @Validate(IsValidNotificationCursorConstraint)
  cursor?: string;

  @ApiPropertyOptional({
    description: 'Page size (1-100, default 20)',
    default: 20,
    minimum: 1,
    maximum: 100,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit: number = 20;

  @ApiPropertyOptional({
    description: 'Filter by PushDelivery status',
    enum: PushDeliveryStatus,
  })
  @IsOptional()
  @IsEnum(PushDeliveryStatus)
  status?: PushDeliveryStatus;

  @ApiPropertyOptional({
    description: 'Filter only FAILED deliveries tagged [AMBIGUOUS_DELIVERY]',
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    parseOptionalQueryBoolean(value),
  )
  @IsBoolean()
  ambiguousOnly?: boolean;

  @ApiPropertyOptional({
    description: 'Filter only unacknowledged [AMBIGUOUS_DELIVERY] failures',
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    parseOptionalQueryBoolean(value),
  )
  @IsBoolean()
  unacknowledgedAmbiguousOnly?: boolean;

  @ApiPropertyOptional({
    description: 'Filter FAILED subtype (STANDARD vs AMBIGUOUS)',
    enum: DELIVERY_FAILURE_FILTER_TYPES,
  })
  @IsOptional()
  @IsIn(DELIVERY_FAILURE_FILTER_TYPES)
  failedType?: 'ALL' | 'STANDARD' | 'AMBIGUOUS';

  @ApiPropertyOptional({
    description: 'Filter by notification eventType',
    enum: VALID_EVENT_TYPE_LIST,
  })
  @IsOptional()
  @IsIn(VALID_EVENT_TYPE_LIST)
  eventType?: string;

  @ApiPropertyOptional({
    description: 'Sort order by createdAt',
    enum: SORT_DIRECTIONS,
    default: 'desc',
  })
  @IsOptional()
  @IsIn(SORT_DIRECTIONS)
  sortOrder: 'asc' | 'desc' = 'desc';

  @ApiPropertyOptional({
    description: 'Lower createdAt bound (ISO-8601)',
  })
  @IsOptional()
  @IsISO8601()
  from?: string;

  @ApiPropertyOptional({
    description: 'Upper createdAt bound (ISO-8601)',
  })
  @IsOptional()
  @IsISO8601()
  to?: string;
}

export class ListOpsEventsQueryDto {
  @ApiPropertyOptional({
    description: 'Maximum recent events to return (1-200, default 50)',
    default: 50,
    minimum: 1,
    maximum: 200,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  limit: number = 50;

  @ApiPropertyOptional({
    description: 'Filter events by worker name',
    enum: OPS_WORKER_NAMES,
  })
  @IsOptional()
  @IsIn(OPS_WORKER_NAMES)
  workerName?: 'outbox' | 'push' | 'retention';

  @ApiPropertyOptional({
    description: 'Filter events by severity level',
    enum: OPS_SEVERITIES,
  })
  @IsOptional()
  @IsIn(OPS_SEVERITIES)
  severity?: 'DEBUG' | 'INFO' | 'WARN' | 'ERROR';
}
