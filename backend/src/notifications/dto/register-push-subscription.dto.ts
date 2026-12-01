import {
  IsUrl,
  IsString,
  IsNotEmpty,
  IsOptional,
  MaxLength,
  Validate,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsTrustedPushEndpointConstraint } from '../utils/push-endpoint-validator';

export class PushSubscriptionKeysDto {
  @ApiProperty({
    description: 'P-256 elliptic curve public key (base64url)',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  p256dh: string;

  @ApiProperty({
    description: 'Authentication secret (base64url)',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  auth: string;
}

export class RegisterPushSubscriptionDto {
  @ApiProperty({
    description: 'Web Push subscription endpoint URL (HTTPS required)',
    example: 'https://fcm.googleapis.com/fcm/send/...',
  })
  @IsUrl(
    { protocols: ['https'], require_protocol: true },
    { message: 'Endpoint must be a valid HTTPS URL' },
  )
  @Validate(IsTrustedPushEndpointConstraint)
  @MaxLength(2048)
  endpoint: string;

  @ApiProperty({
    description: 'Cryptographic keys for payload encryption',
    type: PushSubscriptionKeysDto,
  })
  @ValidateNested()
  @Type(() => PushSubscriptionKeysDto)
  keys: PushSubscriptionKeysDto;

  @ApiPropertyOptional({
    description: 'Optional human-readable device label',
    maxLength: 100,
    example: 'Admin iPad',
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  deviceLabel?: string;

  @ApiPropertyOptional({
    description: 'Optional client user agent override',
    maxLength: 500,
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  userAgent?: string;
}
