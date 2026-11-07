import {
  Controller,
  Post,
  Get,
  Param,
  UseGuards,
  HttpCode,
  HttpStatus,
  Delete,
} from '@nestjs/common';
import { KioskService } from './kiosk.service';
import { AdminAuthGuard } from '../auth/guards/admin-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { Role } from '@prisma/client';

@Controller('admin/kiosk')
@UseGuards(AdminAuthGuard, RolesGuard)
@Roles(Role.SUPER_ADMIN, Role.ADMIN)
export class AdminKioskController {
  constructor(private readonly kioskService: KioskService) {}

  @Get('devices')
  async listDevices() {
    return this.kioskService.listDevices();
  }

  @Post('setup-code')
  async generateSetupCode() {
    const code = await this.kioskService.generateSetupCode();
    return { code };
  }

  @Delete('devices/:id')
  @HttpCode(HttpStatus.OK)
  async revokeDevice(@Param('id') id: string) {
    await this.kioskService.revokeDevice(id);
    return { success: true };
  }
}
