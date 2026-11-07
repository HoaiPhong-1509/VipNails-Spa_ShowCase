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
} from 'class-validator';
import { Type, Transform } from 'class-transformer';
import { ApiPropertyOptional } from '@nestjs/swagger';

export function isValidCalendarDate(dateStr: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  const [y, m, d] = dateStr.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return (
    date.getUTCFullYear() === y &&
    date.getUTCMonth() === m - 1 &&
    date.getUTCDate() === d
  );
}

@ValidatorConstraint({ name: 'isValidCheckInDate', async: false })
export class IsValidCheckInDateConstraint
  implements ValidatorConstraintInterface
{
  validate(value: unknown) {
    if (value === undefined || value === null || value === '') return true;
    if (typeof value !== 'string') return false;
    const upper = value.trim().toUpperCase();
    if (upper === 'ALL' || upper === 'TODAY' || upper === 'TOMORROW') {
      return true;
    }
    return isValidCalendarDate(value.trim());
  }

  defaultMessage(args: ValidationArguments) {
    return `${args.property} must be ALL, TODAY, TOMORROW, or a valid calendar date in YYYY-MM-DD format.`;
  }
}

export class GetCheckInsQueryDto {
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
    description: 'Filter by date (YYYY-MM-DD, TODAY, TOMORROW, or ALL)',
  })
  @IsOptional()
  @IsString()
  @Validate(IsValidCheckInDateConstraint)
  @Transform(({ value }: { value: unknown }): string | undefined =>
    typeof value === 'string' ? value.trim() : undefined,
  )
  date?: string;

  @ApiPropertyOptional({
    description: 'Filter by appointment source (ONLINE, WALK_IN, or ALL)',
  })
  @IsOptional()
  @IsString()
  @Transform(({ value }: { value: unknown }): string | undefined =>
    typeof value === 'string' ? value.trim().toUpperCase() : undefined,
  )
  source?: string;

  @ApiPropertyOptional({
    description: 'Filter by appointment status or ALL',
  })
  @IsOptional()
  @IsString()
  @Transform(({ value }: { value: unknown }): string | undefined =>
    typeof value === 'string' ? value.trim().toUpperCase() : undefined,
  )
  status?: string;

  @ApiPropertyOptional({
    description:
      'Search term across customer name, phone, email, notes, or service',
  })
  @IsOptional()
  @IsString()
  @Transform(({ value }: { value: unknown }): string | undefined =>
    typeof value === 'string' ? value.trim() : undefined,
  )
  search?: string;
}
