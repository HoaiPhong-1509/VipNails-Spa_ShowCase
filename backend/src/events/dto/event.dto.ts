import {
  IsString,
  IsOptional,
  IsEnum,
  IsNumber,
  IsBoolean,
  Min,
} from 'class-validator';
import { EventRewardType, EventTriggerType } from '@prisma/client';

export class CreateEventDto {
  @IsString()
  name!: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsEnum(EventTriggerType)
  triggerType?: EventTriggerType;

  @IsOptional()
  @IsNumber()
  @Min(1)
  targetVisits?: number;

  @IsOptional()
  @IsEnum(EventRewardType)
  rewardType?: EventRewardType;

  @IsOptional()
  @IsNumber()
  @Min(0)
  rewardValue?: number;

  @IsString()
  rewardTitle!: string;

  @IsOptional()
  @IsString()
  customMessage?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsString()
  startDate?: string;

  @IsOptional()
  @IsString()
  endDate?: string;
}

export class UpdateEventDto {
  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsEnum(EventTriggerType)
  triggerType?: EventTriggerType;

  @IsOptional()
  @IsNumber()
  @Min(1)
  targetVisits?: number;

  @IsOptional()
  @IsEnum(EventRewardType)
  rewardType?: EventRewardType;

  @IsOptional()
  @IsNumber()
  @Min(0)
  rewardValue?: number;

  @IsOptional()
  @IsString()
  rewardTitle?: string;

  @IsOptional()
  @IsString()
  customMessage?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsString()
  startDate?: string;

  @IsOptional()
  @IsString()
  endDate?: string;
}
