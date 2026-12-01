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
} from 'class-validator';
import { Type, Transform } from 'class-transformer';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { NotificationCategory } from '@prisma/client';
import { IsValidNotificationCursorConstraint } from '../utils/push-endpoint-validator';

export class ListNotificationsQueryDto {
  @ApiPropertyOptional({
    description: 'Base64url encoded keyset cursor (createdAt + id)',
  })
  @IsOptional()
  @IsString()
  @MaxLength(512)
  @Validate(IsValidNotificationCursorConstraint)
  cursor?: string;

  @ApiPropertyOptional({
    description: 'Number of notifications to return (1-50, default 20)',
    default: 20,
    minimum: 1,
    maximum: 50,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit: number = 20;

  @ApiPropertyOptional({
    description: 'Filter by notification category',
    enum: NotificationCategory,
  })
  @IsOptional()
  @IsEnum(NotificationCategory)
  category?: NotificationCategory;

  @ApiPropertyOptional({
    description: 'Filter unread notifications only',
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => {
    if (value === 'true' || value === true || value === '1' || value === 1) {
      return true;
    }
    if (value === 'false' || value === false || value === '0' || value === 0) {
      return false;
    }
    return undefined;
  })
  @IsBoolean()
  unreadOnly?: boolean;
}
