import { IsOptional, IsIn } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

export type DashboardStatsRange = '7d' | '30d' | '90d';

export class GetDashboardStatsQueryDto {
  @ApiPropertyOptional({
    enum: ['7d', '30d', '90d'],
    default: '30d',
    description: 'Overview reporting window (7d, 30d, or 90d)',
  })
  @IsOptional()
  @IsIn(['7d', '30d', '90d'])
  range?: DashboardStatsRange;
}
