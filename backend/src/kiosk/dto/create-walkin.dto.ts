import {
  IsString,
  IsNotEmpty,
  IsUUID,
  MaxLength,
  IsOptional,
  IsInt,
  Min,
  ValidateNested,
  IsBoolean,
} from 'class-validator';
import { Type } from 'class-transformer';

export class CreateWalkInGuestDto {
  @IsInt()
  @Min(1)
  guestIndex: number;
}

export class CreateWalkInDto {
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

  @IsInt()
  @Min(1)
  partySize: number;

  @ValidateNested({ each: true })
  @Type(() => CreateWalkInGuestDto)
  @IsOptional()
  guests?: CreateWalkInGuestDto[];
}
