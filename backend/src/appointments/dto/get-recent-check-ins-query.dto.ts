import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, Min } from 'class-validator';

export class GetRecentCheckInsQueryDto {
  @ApiPropertyOptional({
    description:
      'Opaque Base64URL keyset cursor {checkedInAt, id}. Omit to receive latestCursor anchor without historical rows.',
  })
  @IsOptional()
  @IsString()
  @Transform(({ value }: { value: unknown }): string | undefined =>
    typeof value === 'string' ? value.trim() : undefined,
  )
  after?: string;

  @ApiPropertyOptional({ default: 50, minimum: 1, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 50;

  @ApiPropertyOptional({
    default: 10,
    minimum: 0,
    maximum: 30,
    description:
      'Lookback overlap in seconds applied only on the initial catch-up request when after is provided. Pass 0 on subsequent pagination requests.',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(30)
  overlapSeconds?: number = 10;
}
