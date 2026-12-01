import { IsOptional, IsInt, Min, Max, IsString } from 'class-validator';
import { Type, Transform } from 'class-transformer';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class GetAppointmentsQueryDto {
  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({ default: 10, minimum: 1, maximum: 500 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(500)
  limit?: number = 10;

  @ApiPropertyOptional({
    description: 'Filter by date (YYYY-MM-DD, TODAY, TOMORROW, or ALL)',
  })
  @IsOptional()
  @IsString()
  @Transform(({ value }: { value: unknown }): string | undefined =>
    typeof value === 'string' ? value.trim() : undefined,
  )
  date?: string;

  @ApiPropertyOptional({
    description: 'Filter by range start date (YYYY-MM-DD)',
  })
  @IsOptional()
  @IsString()
  @Transform(({ value }: { value: unknown }): string | undefined =>
    typeof value === 'string' ? value.trim() : undefined,
  )
  startDate?: string;

  @ApiPropertyOptional({
    description: 'Filter by range end date (YYYY-MM-DD)',
  })
  @IsOptional()
  @IsString()
  @Transform(({ value }: { value: unknown }): string | undefined =>
    typeof value === 'string' ? value.trim() : undefined,
  )
  endDate?: string;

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
    description: 'Filter by appointment source (ONLINE, WALK_IN, or ALL)',
  })
  @IsOptional()
  @IsString()
  @Transform(({ value }: { value: unknown }): string | undefined =>
    typeof value === 'string' ? value.trim().toUpperCase() : undefined,
  )
  source?: string;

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
