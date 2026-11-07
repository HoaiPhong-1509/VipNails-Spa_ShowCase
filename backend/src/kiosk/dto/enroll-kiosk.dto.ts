import { IsString, IsNotEmpty } from 'class-validator';

export class EnrollKioskDto {
  @IsString()
  @IsNotEmpty()
  code: string;

  @IsString()
  @IsNotEmpty()
  deviceName: string;
}
