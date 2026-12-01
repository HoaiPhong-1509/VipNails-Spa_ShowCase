import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsString, MaxLength, MinLength } from 'class-validator';

export class AcknowledgeDeliveryDto {
  @ApiProperty({
    description:
      'Operator inspection reason acknowledging ambiguous push delivery risk (5-300 chars trimmed).',
    minLength: 5,
    maxLength: 300,
  })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MinLength(5)
  @MaxLength(300)
  reason!: string;
}
