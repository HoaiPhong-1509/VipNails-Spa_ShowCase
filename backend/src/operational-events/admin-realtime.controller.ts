import {
  Controller,
  MessageEvent,
  Req,
  Res,
  Sse,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Role } from '@prisma/client';
import type { Response } from 'express';
import { Observable } from 'rxjs';
import { Roles } from '../auth/decorators/roles.decorator';
import {
  AdminAuthGuard,
  type RequestWithUser,
} from '../auth/guards/admin-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { SseConnectionRegistry } from './sse-connection.registry';

@ApiTags('admin-realtime')
@ApiCookieAuth('vip_admin_session')
@Controller('admin/realtime')
@UseGuards(AdminAuthGuard, RolesGuard)
@Roles(Role.SUPER_ADMIN, Role.ADMIN, Role.MANAGER)
export class AdminRealtimeController {
  constructor(private readonly sseRegistry: SseConnectionRegistry) {}

  @Sse('events')
  @Throttle({ default: { limit: 30, ttl: 60000 } })
  @ApiOperation({
    summary: 'Subscribe to admin operational realtime SSE stream',
  })
  @ApiResponse({ status: 200, description: 'SSE stream opened.' })
  @ApiResponse({ status: 401, description: 'Unauthorized.' })
  @ApiResponse({ status: 403, description: 'Forbidden.' })
  @ApiResponse({
    status: 429,
    description: 'Too many connections or rate limit exceeded.',
  })
  events(
    @Req() req: RequestWithUser,
    @Res({ passthrough: true }) res: Response,
  ): Observable<MessageEvent> {
    const user = req.user;
    if (!user) {
      throw new UnauthorizedException();
    }

    const sessionId =
      typeof req.sessionId === 'string' ? req.sessionId.trim() : '';
    if (!sessionId) {
      throw new UnauthorizedException();
    }
    const registered = this.sseRegistry.register({
      adminUserId: user.id,
      sessionId,
    });

    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('X-Accel-Buffering', 'no');

    res.on('close', () => {
      registered.cleanup();
    });

    return registered.stream$;
  }
}
