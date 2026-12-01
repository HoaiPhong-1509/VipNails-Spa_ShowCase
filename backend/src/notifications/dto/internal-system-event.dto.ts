import {
  IsIn,
  IsString,
  IsNotEmpty,
  MaxLength,
  Matches,
  IsOptional,
  IsObject,
  IsISO8601,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export const ALLOWED_INTERNAL_SYSTEM_EVENTS = [
  'SYSTEM_BACKUP_FAILED',
  'SYSTEM_BACKUP_VERIFY_FAILED',
] as const;

export type AllowedInternalSystemEventType =
  (typeof ALLOWED_INTERNAL_SYSTEM_EVENTS)[number];

export class InternalSystemEventDto {
  @ApiProperty({
    description:
      'Internal system event type (only backup/verify failure events allowed)',
    enum: ALLOWED_INTERNAL_SYSTEM_EVENTS,
    example: 'SYSTEM_BACKUP_FAILED',
  })
  @IsIn(ALLOWED_INTERNAL_SYSTEM_EVENTS, {
    message:
      'eventType must be either SYSTEM_BACKUP_FAILED or SYSTEM_BACKUP_VERIFY_FAILED',
  })
  eventType: AllowedInternalSystemEventType;

  @ApiProperty({
    description: 'Unique execution identifier for the backup/verify run',
    maxLength: 128,
    example: 'backup-1763866800000-a1b2',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  @Matches(/^[A-Za-z0-9._:-]+$/, {
    message:
      'runId must only contain alphanumeric characters, dots, underscores, colons, or hyphens',
  })
  runId: string;

  @ApiPropertyOptional({
    description: 'Summary or reason for the failure',
    maxLength: 1000,
  })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  reason?: string;

  @ApiPropertyOptional({
    description: 'Alternative alias for reason',
    maxLength: 1000,
  })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  errorSummary?: string;

  @ApiPropertyOptional({
    description: 'ISO-8601 timestamp when failure occurred',
  })
  @IsOptional()
  @IsISO8601()
  occurredAt?: string;

  @ApiPropertyOptional({
    description: 'Alternative alias for occurredAt',
  })
  @IsOptional()
  @IsISO8601()
  failedAt?: string;

  @ApiPropertyOptional({
    description: 'Optional metadata details for failure diagnostics',
  })
  @IsOptional()
  @IsObject()
  metadata?: Record<string, unknown>;

  @ApiPropertyOptional({
    description: 'Alternative alias for metadata',
  })
  @IsOptional()
  @IsObject()
  details?: Record<string, unknown>;
}
