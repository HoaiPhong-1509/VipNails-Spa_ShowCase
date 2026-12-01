import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { AppointmentsService } from './appointments.service';
import { AdminAuthGuard } from '../auth/guards/admin-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { Role } from '@prisma/client';
import { GetCheckInsQueryDto } from './dto/get-check-ins-query.dto';
import { GetRecentCheckInsQueryDto } from './dto/get-recent-check-ins-query.dto';
import { ReconcileCheckInsQueryDto } from './dto/reconcile-check-ins-query.dto';
import {
  ApiTags,
  ApiOperation,
  ApiCookieAuth,
  ApiResponse,
} from '@nestjs/swagger';

@ApiTags('admin-check-ins')
@ApiCookieAuth('vip_admin_session')
@Controller('admin/check-ins')
@UseGuards(AdminAuthGuard)
export class CheckInsController {
  constructor(private readonly appointmentsService: AppointmentsService) {}

  @Get('recent')
  @UseGuards(RolesGuard)
  @Roles(Role.SUPER_ADMIN, Role.ADMIN, Role.MANAGER)
  @ApiOperation({
    summary: 'Incremental catch-up: keyset-paginated check-ins since cursor',
  })
  @ApiResponse({ status: 200, description: 'Catch-up items page.' })
  @ApiResponse({ status: 400, description: 'Invalid cursor.' })
  @ApiResponse({ status: 401, description: 'Unauthorized.' })
  @ApiResponse({ status: 403, description: 'Forbidden.' })
  getRecentCheckIns(@Query() query: GetRecentCheckInsQueryDto) {
    return this.appointmentsService.getRecentCheckIns(query);
  }

  @Get('reconcile')
  @UseGuards(RolesGuard)
  @Roles(Role.SUPER_ADMIN, Role.ADMIN, Role.MANAGER)
  @ApiOperation({
    summary:
      'PO-06 periodic reconciliation: all check-ins for business date with keyset pagination',
  })
  @ApiResponse({ status: 200, description: 'Reconciliation page.' })
  @ApiResponse({ status: 400, description: 'Invalid cursor or date.' })
  @ApiResponse({ status: 401, description: 'Unauthorized.' })
  @ApiResponse({ status: 403, description: 'Forbidden.' })
  reconcileCheckIns(@Query() query: ReconcileCheckInsQueryDto) {
    return this.appointmentsService.reconcileCheckIns(query);
  }

  @Get()
  @ApiOperation({
    summary:
      'List check-ins with server-side pagination, summary stats, search, and filters',
  })
  @ApiResponse({
    status: 200,
    description: 'Paginated check-ins list with summary.',
  })
  @ApiResponse({ status: 401, description: 'Unauthorized.' })
  getCheckIns(@Query() query: GetCheckInsQueryDto) {
    return this.appointmentsService.getAdminCheckIns(query);
  }
}
