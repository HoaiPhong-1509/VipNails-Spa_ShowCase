import {
  ValidatorConstraint,
  ValidatorConstraintInterface,
  ValidationArguments,
  Validate,
  IsOptional,
  IsInt,
  Min,
  Max,
  IsString,
  MaxLength,
  IsEnum,
} from 'class-validator';
import { Type, Transform } from 'class-transformer';
import { ApiPropertyOptional } from '@nestjs/swagger';

export enum ClaimStatusFilter {
  ALL = 'ALL',
  PENDING = 'PENDING',
  REDEEMED = 'REDEEMED',
}

@ValidatorConstraint({ name: 'isValidEventId', async: false })
export class IsValidEventIdConstraint implements ValidatorConstraintInterface {
  validate(value: unknown) {
    if (value === undefined || value === null || value === '') return true;
    if (typeof value !== 'string') return false;
    const trimmed = value.trim();
    if (trimmed.toUpperCase() === 'ALL') return true;
    const uuidRegex =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    return uuidRegex.test(trimmed);
  }

  defaultMessage(args: ValidationArguments) {
    return `${args.property} must be a valid UUID or ALL.`;
  }
}

export class GetClaimsQueryDto {
  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({ default: 10, minimum: 1, maximum: 50 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit?: number = 10;

  @ApiPropertyOptional({
    enum: ClaimStatusFilter,
    default: ClaimStatusFilter.ALL,
    description: 'Filter by claim redemption status (ALL, PENDING, REDEEMED)',
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }): ClaimStatusFilter | undefined => {
    if (typeof value !== 'string') return undefined;
    const upper = value.trim().toUpperCase();
    return upper in ClaimStatusFilter
      ? (upper as ClaimStatusFilter)
      : (value as unknown as ClaimStatusFilter);
  })
  @IsEnum(ClaimStatusFilter)
  status?: ClaimStatusFilter = ClaimStatusFilter.ALL;

  @ApiPropertyOptional({
    description: 'Filter by event/campaign UUID or ALL',
  })
  @IsOptional()
  @IsString()
  @Validate(IsValidEventIdConstraint)
  @Transform(({ value }: { value: unknown }): string | undefined =>
    typeof value === 'string' ? value.trim() : undefined,
  )
  eventId?: string;

  @ApiPropertyOptional({
    description:
      'Search term across client name, phone, claim code, reward summary, or campaign name',
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  @Transform(({ value }: { value: unknown }): string | undefined =>
    typeof value === 'string' ? value.trim() : undefined,
  )
  search?: string;

  @ApiPropertyOptional({
    description:
      'Legacy compatibility parameter: isRedeemed (true, false, or all)',
  })
  @IsOptional()
  @IsString()
  @Transform(({ value }: { value: unknown }): string | undefined =>
    typeof value === 'string' ? value.trim().toLowerCase() : undefined,
  )
  isRedeemed?: string;
}
