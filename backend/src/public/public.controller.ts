import {
  Controller,
  Get,
  Post,
  Body,
  HttpCode,
  UseGuards,
  Req,
} from '@nestjs/common';
import { PublicService } from './public.service';
import { AppointmentsService } from '../appointments/appointments.service';
import { CreateAppointmentDto } from '../appointments/dto/create-appointment.dto';
import { GetAvailabilityDto } from '../appointments/dto/get-availability.dto';
import { SkipThrottle, Throttle, ThrottlerGuard } from '@nestjs/throttler';
import type { Request } from 'express';

@Controller('public')
@UseGuards(ThrottlerGuard)
export class PublicController {
  constructor(
    private readonly publicService: PublicService,
    private readonly appointmentsService: AppointmentsService,
  ) {}

  @Get('business')
  @SkipThrottle()
  getBusinessInfo() {
    return this.publicService.getBusinessInfo();
  }

  @Get('services')
  @SkipThrottle()
  getServices() {
    return this.publicService.getServices();
  }

  @Post('availability')
  @HttpCode(200)
  @Throttle({ default: { limit: 30, ttl: 60000 } })
  getAvailability(@Body() dto: GetAvailabilityDto) {
    return this.appointmentsService.getAvailability(dto);
  }

  @Post('appointments')
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  createAppointment(@Body() dto: CreateAppointmentDto, @Req() req: Request) {
    const ipAddress = req.ip || req.socket?.remoteAddress;
    const userAgent =
      (typeof req.get === 'function' ? req.get('user-agent') : undefined) ||
      (req.headers && req.headers['user-agent']);
    return this.appointmentsService.createAppointment(dto, {
      ipAddress,
      userAgent,
    });
  }
}
