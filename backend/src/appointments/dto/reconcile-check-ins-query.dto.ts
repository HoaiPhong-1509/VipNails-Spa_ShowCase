import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsInt,
  IsOptional,
  IsString,
  Max,
  Min,
  Validate,
  ValidationArguments,
  ValidatorConstraint,
  ValidatorConstraintInterface,
} from 'class-validator';
import { isValidCalendarDate } from './get-check-ins-query.dto';
import { parseStrictIsoUtcTimestamp } from '../utils/check-in-cursor.util';

@ValidatorConstraint({ name: 'isValidReconcileDate', async: false })
export class IsValidReconcileDateConstraint
  implements ValidatorConstraintInterface
{
  validate(value: unknown): boolean {
    if (value === undefined || value === null || value === '') return true;
    if (typeof value !== 'string') return false;
    const trimmed = value.trim();
    if (trimmed.toUpperCase() === 'TODAY') return true;
    return isValidCalendarDate(trimmed);
  }

  defaultMessage(args: ValidationArguments): string {
    return `${args.property} must be TODAY or a valid calendar date in YYYY-MM-DD format.`;
  }
}

@ValidatorConstraint({ name: 'isValidIsoUtcTimestamp', async: false })
export class IsValidIsoUtcTimestampConstraint
  implements ValidatorConstraintInterface
{
  validate(value: unknown): boolean {
    if (value === undefined || value === null || value === '') return true;
    if (typeof value !== 'string') return false;
    return parseStrictIsoUtcTimestamp(value.trim()) !== null;
  }

  defaultMessage(args: ValidationArguments): string {
    return `${args.property} must be a valid ISO-8601 UTC timestamp.`;
  }
}

export class ReconcileCheckInsQueryDto {
  @ApiPropertyOptional({
    description: 'Business date filter: TODAY (default) or YYYY-MM-DD',
  })
  @IsOptional()
  @IsString()
  @Validate(IsValidReconcileDateConstraint)
  @Transform(({ value }: { value: unknown }): string | undefined =>
    typeof value === 'string' ? value.trim() : undefined,
  )
  date?: string;

  @ApiPropertyOptional({
    description:
      'Opaque Base64URL keyset cursor {checkedInAt, id} scoped to this reconciliation pass',
  })
  @IsOptional()
  @IsString()
  @Transform(({ value }: { value: unknown }): string | undefined =>
    typeof value === 'string' ? value.trim() : undefined,
  )
  cursor?: string;

  @ApiPropertyOptional({
    description:
      'Fixed ISO-8601 UTC upper bound returned by page 1 for consistent multi-page pagination',
  })
  @IsOptional()
  @IsString()
  @Validate(IsValidIsoUtcTimestampConstraint)
  @Transform(({ value }: { value: unknown }): string | undefined =>
    typeof value === 'string' ? value.trim() : undefined,
  )
  asOf?: string;

  @ApiPropertyOptional({ default: 100, minimum: 1, maximum: 200 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  limit?: number = 100;
}
