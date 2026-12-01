import { Controller, Get, HttpCode, HttpStatus, Res } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { AdminNotificationsService } from '../services/admin-notifications.service';
import type { Response } from 'express';

@ApiTags('health')
@Controller('health/notifications')
export class NotificationHealthController {
  constructor(
    private readonly adminNotificationsService: AdminNotificationsService,
  ) {}

  @Get()
  @Throttle({ default: { limit: 60, ttl: 60000 } })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Public health check for uptime monitoring of notification queues and VAPID status',
  })
  @ApiResponse({
    status: 200,
    description: 'Notifications system healthy (empty body).',
  })
  @ApiResponse({
    status: 503,
    description: 'Notification pipeline degraded or backlogged (empty body).',
  })
  async checkHealth(@Res() res: Response): Promise<void> {
    try {
      await this.adminNotificationsService.getPublicNotificationHealth();
      res.status(HttpStatus.OK).end();
    } catch {
      res.status(HttpStatus.SERVICE_UNAVAILABLE).end();
    }
  }
}
