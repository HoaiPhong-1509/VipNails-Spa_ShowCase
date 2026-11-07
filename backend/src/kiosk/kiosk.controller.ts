import {
  Controller,
  Post,
  Body,
  Res,
  Req,
  HttpCode,
  HttpStatus,
  UseGuards,
  Param,
  Get,
  Query,
} from '@nestjs/common';
import { KioskService } from './kiosk.service';
import { EnrollKioskDto } from './dto/enroll-kiosk.dto';
import { KioskAuthGuard } from './guards/kiosk-auth.guard';
import type { RequestWithKiosk } from './guards/kiosk-auth.guard';
import type { Response } from 'express';
import { CreateWalkInDto } from './dto/create-walkin.dto';
import { CheckInOnlineDto } from './dto/checkin-online.dto';

@Controller('kiosk')
export class KioskController {
  constructor(private readonly kioskService: KioskService) {}

  @Post('enroll')
  @HttpCode(HttpStatus.OK)
  async enroll(
    @Body() dto: EnrollKioskDto,
    @Res({ passthrough: true }) response: Response,
  ) {
    const { sessionToken, deviceId } = await this.kioskService.enrollKiosk(
      dto.code,
      dto.deviceName,
    );

    response.cookie('vip_kiosk_session', sessionToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/api/kiosk', // only send to kiosk endpoints
      maxAge: 365 * 24 * 60 * 60 * 1000, // 1 year
    });

    return { success: true, deviceId };
  }

  @Get('status')
  @UseGuards(KioskAuthGuard)
  @HttpCode(HttpStatus.OK)
  getStatus() {
    return { authenticated: true };
  }

  @Get('active-event')
  @HttpCode(HttpStatus.OK)
  async getActiveEvent() {
    return this.kioskService.getActiveEvent();
  }

  @Get('customer-lookup')
  @UseGuards(KioskAuthGuard)
  @HttpCode(HttpStatus.OK)
  customerLookup(@Query('phone') phone: string) {
    return this.kioskService.lookupCustomer(phone);
  }

  @Post('check-in/online/:id')
  @UseGuards(KioskAuthGuard)
  @HttpCode(HttpStatus.OK)
  async checkInOnline(
    @Param('id') appointmentId: string,
    @Body() dto: CheckInOnlineDto,
    @Req() req: RequestWithKiosk,
  ) {
    return this.kioskService.checkInOnline(appointmentId, dto || {}, {
      kioskDeviceId: req.kioskDevice?.id,
      ipAddress: req.ip,
      userAgent: req.get?.('user-agent'),
    });
  }

  @Post('check-in/walk-in')
  @UseGuards(KioskAuthGuard)
  @HttpCode(HttpStatus.OK)
  async checkInWalkIn(
    @Body() dto: CreateWalkInDto,
    @Req() req: RequestWithKiosk,
  ) {
    return this.kioskService.checkInWalkIn(dto, {
      kioskDeviceId: req.kioskDevice?.id,
      ipAddress: req.ip,
      userAgent: req.get?.('user-agent'),
    });
  }
}
