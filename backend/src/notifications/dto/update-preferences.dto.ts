import {
  IsEnum,
  IsBoolean,
  IsArray,
  ArrayMinSize,
  ValidateNested,
  IsOptional,
  IsString,
  Matches,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { NotificationCategory } from '@prisma/client';

export class NotificationPreferenceItemDto {
  @ApiProperty({
    description: 'Notification category to configure',
    enum: NotificationCategory,
  })
  @IsEnum(NotificationCategory)
  category: NotificationCategory;

  @ApiProperty({
    description: 'Whether in-app notification is enabled for this category',
  })
  @IsBoolean()
  inAppEnabled: boolean;

  @ApiProperty({
    description: 'Whether push notification is enabled for this category',
  })
  @IsBoolean()
  pushEnabled: boolean;

  @ApiPropertyOptional({
    description: 'Quiet hours start time (HH:mm format, 24-hour)',
    example: '22:00',
  })
  @IsOptional()
  @IsString()
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/, {
    message: 'quietHoursStart must be in HH:mm 24-hour format (e.g. 22:00)',
  })
  quietHoursStart?: string | null;

  @ApiPropertyOptional({
    description: 'Quiet hours end time (HH:mm format, 24-hour)',
    example: '08:00',
  })
  @IsOptional()
  @IsString()
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/, {
    message: 'quietHoursEnd must be in HH:mm 24-hour format (e.g. 08:00)',
  })
  quietHoursEnd?: string | null;
}

export class UpdatePreferencesDto {
  @ApiProperty({
    description: 'Array of category preferences to update',
    type: [NotificationPreferenceItemDto],
  })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => NotificationPreferenceItemDto)
  preferences: NotificationPreferenceItemDto[];
}

export class MarkAllReadDto {
  @ApiPropertyOptional({
    description: 'Optionally mark all read only within a specific category',
    enum: NotificationCategory,
  })
  @IsOptional()
  @IsEnum(NotificationCategory)
  category?: NotificationCategory;
}
