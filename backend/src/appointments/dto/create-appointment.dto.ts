import {
  IsString,
  IsNotEmpty,
  IsUUID,
  MaxLength,
  IsEmail,
  IsOptional,
  IsDateString,
  IsInt,
  Min,
  ValidateNested,
  ArrayMinSize,
  IsBoolean,
} from 'class-validator';
import { Type } from 'class-transformer';

export class CreateAppointmentGuestServiceDto {
  @IsUUID()
  @IsNotEmpty()
  serviceId: string;
}

export class CreateAppointmentGuestDto {
  @IsInt()
  @Min(1)
  guestIndex: number;

  @ValidateNested({ each: true })
  @Type(() => CreateAppointmentGuestServiceDto)
  @ArrayMinSize(1)
  services: CreateAppointmentGuestServiceDto[];
}

export class CreateAppointmentDto {
  @IsDateString()
  @IsNotEmpty()
  startAt: string;

  @IsUUID()
  @IsNotEmpty()
  idempotencyKey: string;

  @IsBoolean()
  @IsNotEmpty()
  acceptedTerms: boolean;

  @IsString()
  @IsNotEmpty({
    message: 'clientPolicyVersion is required and must not be empty',
  })
  clientPolicyVersion: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  customerName: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(20)
  customerPhone: string;

  @IsEmail()
  @IsOptional()
  @MaxLength(100)
  customerEmail?: string;

  @IsString()
  @IsOptional()
  @MaxLength(500)
  notes?: string;

  @IsInt()
  @Min(1)
  partySize: number;

  @ValidateNested({ each: true })
  @Type(() => CreateAppointmentGuestDto)
  @ArrayMinSize(1)
  guests: CreateAppointmentGuestDto[];
}
