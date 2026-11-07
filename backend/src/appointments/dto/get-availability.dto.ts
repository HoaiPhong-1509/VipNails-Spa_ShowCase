import {
  IsDateString,
  IsNotEmpty,
  IsInt,
  Min,
  ValidateNested,
  ArrayMinSize,
} from 'class-validator';
import { Type } from 'class-transformer';
import { CreateAppointmentGuestDto } from './create-appointment.dto';

export class GetAvailabilityDto {
  @IsDateString()
  @IsNotEmpty()
  date: string; // YYYY-MM-DD

  @IsInt()
  @Min(1)
  partySize: number;

  @ValidateNested({ each: true })
  @Type(() => CreateAppointmentGuestDto)
  @ArrayMinSize(1)
  guests: CreateAppointmentGuestDto[];
}
