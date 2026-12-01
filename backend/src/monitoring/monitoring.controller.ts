import { Controller, Get, UseGuards } from '@nestjs/common';
import { MonitoringService } from './monitoring.service';
import { AdminAuthGuard } from '../auth/guards/admin-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { Role } from '@prisma/client';

@Controller('admin/monitoring')
@UseGuards(AdminAuthGuard, RolesGuard)
@Roles(Role.SUPER_ADMIN) // Strictly restricted to SUPER_ADMIN only
export class MonitoringController {
  constructor(private readonly monitoringService: MonitoringService) {}

  @Get('health')
  async getHealth() {
    return this.monitoringService.getHealth();
  }

  @Get('resources')
  async getResources() {
    return this.monitoringService.getResources();
  }

  @Get('backup')
  async getBackupStatus() {
    return this.monitoringService.getBackupStatus();
  }
}
