import { IsOptional, IsInt, Min, IsString, IsIn } from 'class-validator';
import { Type } from 'class-transformer';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class GetCustomerHistoryQueryDto {
  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({ enum: [10, 20, 50], default: 10 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @IsIn([10, 20, 50])
  limit?: number = 10;

  @ApiPropertyOptional({
    enum: ['bookings', 'checkins', 'claims', 'all'],
    default: 'all',
  })
  @IsOptional()
  @IsString()
  @IsIn(['bookings', 'checkins', 'claims', 'all'])
  tab?: 'bookings' | 'checkins' | 'claims' | 'all' = 'all';

  @ApiPropertyOptional({ minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  bookingPage?: number;

  @ApiPropertyOptional({ enum: [10, 20, 50] })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @IsIn([10, 20, 50])
  bookingLimit?: number;

  @ApiPropertyOptional({ minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  checkInPage?: number;

  @ApiPropertyOptional({ enum: [10, 20, 50] })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @IsIn([10, 20, 50])
  checkInLimit?: number;

  @ApiPropertyOptional({ minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  claimsPage?: number;

  @ApiPropertyOptional({ enum: [10, 20, 50] })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @IsIn([10, 20, 50])
  claimsLimit?: number;
}
