import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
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
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { Roles } from '../../auth/decorators/roles.decorator';
import { AdminAuthGuard } from '../../auth/guards/admin-auth.guard';
import { RolesGuard } from '../../auth/guards/roles.guard';
import type { AuthenticatedAdmin } from '../../auth/types/authenticated-admin';
import { AcknowledgeDeliveryDto } from '../dto/acknowledge-delivery.dto';
import {
  ListOpsDeliveriesQueryDto,
  ListOpsEventsQueryDto,
  ListOpsOutboxQueryDto,
} from '../dto/ops-query.dto';
import { AdminNotificationOpsService } from '../services/admin-notification-ops.service';

@ApiTags('admin-notifications-ops')
@ApiCookieAuth('vip_admin_session')
@Controller('admin/notifications/ops')
@UseGuards(AdminAuthGuard, RolesGuard)
@Roles(Role.SUPER_ADMIN)
@Throttle({ default: { limit: 30, ttl: 60000 } })
export class AdminNotificationOpsController {
  constructor(private readonly opsService: AdminNotificationOpsService) {}

  @Get('summary')
  @Roles(Role.SUPER_ADMIN)
  @ApiOperation({
    summary:
      'Get operational notification summary, queue metrics, worker health, and H-D5 alerts (SUPER_ADMIN only)',
  })
  @ApiResponse({ status: 200, description: 'Operational summary.' })
  @ApiResponse({ status: 401, description: 'Unauthorized.' })
  @ApiResponse({ status: 403, description: 'Forbidden.' })
  getOpsSummary() {
    return this.opsService.getOpsSummary();
  }

  @Get('workers')
  @Roles(Role.SUPER_ADMIN)
  @ApiOperation({
    summary:
      'Get standardized health snapshots for Outbox, Push, and Retention workers (SUPER_ADMIN only)',
  })
  @ApiResponse({ status: 200, description: 'Worker health snapshots.' })
  @ApiResponse({ status: 403, description: 'Forbidden.' })
  getWorkersStatus() {
    return this.opsService.getWorkersStatus();
  }

  @Get('outbox')
  @Roles(Role.SUPER_ADMIN)
  @ApiOperation({
    summary:
      'List sanitized NotificationOutbox items with status counts and oldest pending age (SUPER_ADMIN only)',
  })
  @ApiResponse({ status: 200, description: 'Paginated outbox telemetry.' })
  @ApiResponse({
    status: 400,
    description: 'Invalid filter or pagination query.',
  })
  @ApiResponse({ status: 403, description: 'Forbidden.' })
  listOutbox(@Query() query: ListOpsOutboxQueryDto) {
    return this.opsService.listOutbox(query);
  }

  @Get('deliveries')
  @Roles(Role.SUPER_ADMIN)
  @ApiOperation({
    summary:
      'List sanitized PushDelivery lifecycle records distinguishing standard FAILED vs AMBIGUOUS_DELIVERY (SUPER_ADMIN only)',
  })
  @ApiResponse({ status: 200, description: 'Paginated delivery telemetry.' })
  @ApiResponse({
    status: 400,
    description: 'Invalid filter or pagination query.',
  })
  @ApiResponse({ status: 403, description: 'Forbidden.' })
  listDeliveries(@Query() query: ListOpsDeliveriesQueryDto) {
    return this.opsService.listDeliveries(query);
  }

  @Get('events')
  @Roles(Role.SUPER_ADMIN)
  @ApiOperation({
    summary:
      'Get sanitized recent operational events from the bounded 200-event ring buffer (SUPER_ADMIN only)',
  })
  @ApiResponse({ status: 200, description: 'Recent operational events.' })
  @ApiResponse({ status: 403, description: 'Forbidden.' })
  getRecentEvents(@Query() query: ListOpsEventsQueryDto) {
    return this.opsService.getRecentEvents(query);
  }

  @Get('retention')
  @Roles(Role.SUPER_ADMIN)
  @ApiOperation({
    summary:
      'Get read-only retention schedule, execution visibility, and tri-state backlog probes (SUPER_ADMIN only)',
  })
  @ApiResponse({ status: 200, description: 'Retention operational status.' })
  @ApiResponse({ status: 403, description: 'Forbidden.' })
  getRetentionStatus() {
    return this.opsService.getRetentionStatus();
  }

  @Post('deliveries/:id/acknowledge')
  @Roles(Role.SUPER_ADMIN)
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Atomically acknowledge inspection of an AMBIGUOUS_DELIVERY FAILED push record without resending (SUPER_ADMIN only)',
  })
  @ApiResponse({ status: 200, description: 'Ambiguous delivery acknowledged.' })
  @ApiResponse({ status: 400, description: 'Invalid delivery ID or reason.' })
  @ApiResponse({ status: 403, description: 'Forbidden.' })
  @ApiResponse({ status: 404, description: 'Push delivery not found.' })
  @ApiResponse({
    status: 409,
    description: 'Delivery is not ambiguous FAILED or is already acknowledged.',
  })
  acknowledgeAmbiguousDelivery(
    @Param('id', new ParseUUIDPipe()) id: string,
    @CurrentUser() currentUser: AuthenticatedAdmin,
    @Body() dto: AcknowledgeDeliveryDto,
  ) {
    return this.opsService.acknowledgeAmbiguousDelivery(
      id,
      currentUser.id,
      dto.reason,
    );
  }
}
