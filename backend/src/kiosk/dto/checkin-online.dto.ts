import {
  IsBoolean,
  IsDefined,
  IsOptional,
  IsString,
  ValidateIf,
  IsNotEmpty,
} from 'class-validator';

export class CheckInOnlineDto {
  @IsBoolean()
  @IsOptional()
  acceptedTerms?: boolean;

  @ValidateIf((o: CheckInOnlineDto) => o.acceptedTerms === true)
  @IsDefined({
    message: 'clientPolicyVersion is required when acceptedTerms is true',
  })
  @IsString({
    message: 'clientPolicyVersion must be a string when acceptedTerms is true',
  })
  @IsNotEmpty({
    message:
      'clientPolicyVersion is required and must not be empty when acceptedTerms is true',
  })
  clientPolicyVersion?: string;
}
