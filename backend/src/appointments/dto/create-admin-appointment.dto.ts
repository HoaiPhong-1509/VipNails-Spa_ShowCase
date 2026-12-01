import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsInt,
  Min,
  IsArray,
  IsUUID,
  IsDateString,
  IsEnum,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { AppointmentSource, AppointmentStatus } from '@prisma/client';

export class CreateAdminAppointmentDto {
  @ApiProperty({ description: 'Customer full name', example: 'Jane Smith' })
  @IsString()
  @IsNotEmpty()
  customerName: string;

  @ApiProperty({
    description: 'Customer phone number',
    example: '(555) 234-5678',
  })
  @IsString()
  @IsNotEmpty()
  customerPhone: string;

  @ApiPropertyOptional({ description: 'Customer email' })
  @IsOptional()
  @IsString()
  customerEmail?: string;

  @ApiPropertyOptional({ description: 'Party size', default: 1 })
  @IsOptional()
  @IsInt()
  @Min(1)
  partySize?: number;

  @ApiPropertyOptional({
    description: 'Selected service UUIDs',
    type: [String],
  })
  @IsOptional()
  @IsArray()
  @IsUUID('4', { each: true })
  serviceIds?: string[];

  @ApiProperty({
    description: 'Start time in ISO string',
    example: '2026-11-20T14:30:00Z',
  })
  @IsDateString()
  @IsNotEmpty()
  startAt: string;

  @ApiPropertyOptional({
    description: 'Appointment status',
    enum: AppointmentStatus,
    default: AppointmentStatus.CONFIRMED,
  })
  @IsOptional()
  @IsEnum(AppointmentStatus)
  status?: AppointmentStatus;

  @ApiPropertyOptional({
    description: 'Appointment source',
    enum: AppointmentSource,
    default: AppointmentSource.ONLINE,
  })
  @IsOptional()
  @IsEnum(AppointmentSource)
  source?: AppointmentSource;

  @ApiPropertyOptional({ description: 'Optional receptionist notes' })
  @IsOptional()
  @IsString()
  notes?: string;
}
