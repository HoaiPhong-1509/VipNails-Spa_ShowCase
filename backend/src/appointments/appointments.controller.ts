import {
  Controller,
  Get,
  Patch,
  Param,
  Body,
  Query,
  UseGuards,
} from '@nestjs/common';
import { AppointmentsService } from './appointments.service';
import { UpdateAppointmentStatusDto } from './dto/update-appointment-status.dto';
import { GetAppointmentsQueryDto } from './dto/get-appointments-query.dto';
import { AdminAuthGuard } from '../auth/guards/admin-auth.guard';
import {
  ApiTags,
  ApiOperation,
  ApiCookieAuth,
  ApiResponse,
} from '@nestjs/swagger';

@ApiTags('admin-appointments')
@ApiCookieAuth('vip_admin_session')
@Controller('admin/appointments')
@UseGuards(AdminAuthGuard)
export class AppointmentsController {
  constructor(private readonly appointmentsService: AppointmentsService) {}

  @Get('dashboard-stats')
  @ApiOperation({ summary: 'Get dashboard statistics and overview schedule' })
  getDashboardStats() {
    return this.appointmentsService.getDashboardStats();
  }

  @Get()
  @ApiOperation({
    summary:
      'List appointments with server-side pagination, search, and filters',
  })
  @ApiResponse({ status: 200, description: 'Paginated appointments list.' })
  @ApiResponse({ status: 401, description: 'Unauthorized.' })
  getAppointments(@Query() query: GetAppointmentsQueryDto) {
    return this.appointmentsService.getAdminAppointments(query);
  }

  @Patch(':id/status')
  @ApiOperation({ summary: 'Update appointment status' })
  updateStatus(
    @Param('id') id: string,
    @Body() dto: UpdateAppointmentStatusDto,
  ) {
    return this.appointmentsService.updateAppointmentStatus(id, dto.status);
  }
}
