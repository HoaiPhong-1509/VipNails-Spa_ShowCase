import { Controller, Get } from '@nestjs/common';
import { AppService, ReadinessResponse } from './app.service';
import { SkipThrottle } from '@nestjs/throttler';

@Controller()
export class AppController {
  constructor(private readonly appService: AppService) {}

  @Get('health')
  @SkipThrottle()
  getHealth(): { status: 'ok' } {
    return { status: 'ok' };
  }

  @Get('ready')
  @SkipThrottle()
  async getReady(): Promise<ReadinessResponse> {
    return this.appService.checkReadiness();
  }
}
