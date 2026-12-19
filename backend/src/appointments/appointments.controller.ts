import {
  Controller,
  Get,
  Post,
  Patch,
  Param,
  Body,
  Query,
  UseGuards,
} from '@nestjs/common';
import { AppointmentsService } from './appointments.service';
import { UpdateAppointmentStatusDto } from './dto/update-appointment-status.dto';
import { GetAppointmentsQueryDto } from './dto/get-appointments-query.dto';
import { GetDashboardStatsQueryDto } from './dto/get-dashboard-stats-query.dto';
import { UpdateAppointmentServicesDto } from './dto/update-appointment-services.dto';
import { CreateAdminWalkInDto } from './dto/create-admin-walkin.dto';
import { CreateAdminAppointmentDto } from './dto/create-admin-appointment.dto';
import { AdminAuthGuard } from '../auth/guards/admin-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthenticatedAdmin } from '../auth/types/authenticated-admin';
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
  getDashboardStats(@Query() query: GetDashboardStatsQueryDto) {
    return this.appointmentsService.getDashboardStats(query.range);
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
    @CurrentUser() currentUser?: AuthenticatedAdmin,
  ) {
    return this.appointmentsService.updateAppointmentStatus(
      id,
      dto.status,
      currentUser?.id ?? null,
    );
  }

  @Patch(':id/services')
  @ApiOperation({
    summary: 'Update appointment services and recalculate pricing',
  })
  updateServices(
    @Param('id') id: string,
    @Body() dto: UpdateAppointmentServicesDto,
  ) {
    return this.appointmentsService.updateAppointmentServices(id, dto);
  }

  @Post()
  @ApiOperation({
    summary: 'Admin create appointment (scheduled or immediate)',
  })
  createAppointment(
    @Body() dto: CreateAdminAppointmentDto,
    @CurrentUser() currentUser?: AuthenticatedAdmin,
  ) {
    return this.appointmentsService.createAdminAppointment(
      dto,
      currentUser?.id ?? null,
    );
  }

  @Post('walk-in')
  @ApiOperation({
    summary: 'Front-desk receptionist create walk-in appointment',
  })
  createWalkIn(@Body() dto: CreateAdminWalkInDto) {
    return this.appointmentsService.createAdminWalkIn(dto);
  }
}
