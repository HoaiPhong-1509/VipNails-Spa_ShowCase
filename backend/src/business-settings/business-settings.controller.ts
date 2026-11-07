import { Controller, Get, Patch, Body, UseGuards } from '@nestjs/common';
import { BusinessSettingsService } from './business-settings.service';
import { UpdateBusinessSettingsDto } from './dto/update-business-settings.dto';
import { UpdateBusinessHoursDto } from './dto/update-business-hours.dto';
import { AdminAuthGuard } from '../auth/guards/admin-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { Role } from '@prisma/client';
import { ApiTags, ApiCookieAuth, ApiOperation } from '@nestjs/swagger';

@ApiTags('Business Settings (Admin)')
@ApiCookieAuth('vip_admin_session')
@UseGuards(AdminAuthGuard, RolesGuard)
@Roles(Role.SUPER_ADMIN, Role.ADMIN)
@Controller('admin/business-settings')
export class BusinessSettingsController {
  constructor(
    private readonly businessSettingsService: BusinessSettingsService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Get business settings (singleton)' })
  getBusinessSettings() {
    return this.businessSettingsService.getBusinessSettings();
  }

  @Patch()
  @ApiOperation({ summary: 'Update or initialize business settings' })
  updateBusinessSettings(
    @Body() updateBusinessSettingsDto: UpdateBusinessSettingsDto,
  ) {
    return this.businessSettingsService.updateBusinessSettings(
      updateBusinessSettingsDto,
    );
  }

  @Get('hours')
  @ApiOperation({ summary: 'Get business hours' })
  getBusinessHours() {
    return this.businessSettingsService.getBusinessHours();
  }

  @Patch('hours')
  @ApiOperation({ summary: 'Update business hours' })
  updateBusinessHours(@Body() updateBusinessHoursDto: UpdateBusinessHoursDto) {
    return this.businessSettingsService.updateBusinessHours(
      updateBusinessHoursDto,
    );
  }
}
