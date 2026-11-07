import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
  Req,
} from '@nestjs/common';
import { EventsService } from './events.service';
import { CreateEventDto, UpdateEventDto } from './dto/event.dto';
import { GetClaimsQueryDto } from './dto/get-claims-query.dto';
import { AdminAuthGuard } from '../auth/guards/admin-auth.guard';

@Controller('admin/events')
@UseGuards(AdminAuthGuard)
export class EventsController {
  constructor(private readonly eventsService: EventsService) {}

  @Get()
  getAllEvents() {
    return this.eventsService.getAllEvents();
  }

  @Post()
  createEvent(@Body() dto: CreateEventDto) {
    return this.eventsService.createEvent(dto);
  }

  @Get('claims')
  getClaims(@Query() query: GetClaimsQueryDto) {
    return this.eventsService.getClaims(query);
  }

  @Patch('claims/:id/redeem')
  redeemClaim(@Param('id') id: string, @Req() req: { user?: { id: string } }) {
    const adminId = req.user?.id;
    return this.eventsService.redeemClaim(id, adminId);
  }

  @Get(':id')
  getEvent(@Param('id') id: string) {
    return this.eventsService.getEventById(id);
  }

  @Patch(':id')
  updateEvent(@Param('id') id: string, @Body() dto: UpdateEventDto) {
    return this.eventsService.updateEvent(id, dto);
  }

  @Patch(':id/toggle')
  toggleEvent(@Param('id') id: string) {
    return this.eventsService.toggleEvent(id);
  }

  @Delete(':id')
  deleteEvent(@Param('id') id: string) {
    return this.eventsService.deleteEvent(id);
  }
}

@Controller('kiosk/events')
export class KioskEventsController {
  constructor(private readonly eventsService: EventsService) {}

  @Get('active')
  async getActiveEvent() {
    const event = await this.eventsService.getActiveEvent();
    if (!event) {
      return { hasEvent: false };
    }

    let bannerMessage = event.description?.trim();
    if (
      !bannerMessage ||
      bannerMessage.includes('Check in 5 times to unlock $10 OFF')
    ) {
      if (event.triggerType === 'FIRST_VISIT') {
        bannerMessage = `Welcome Special: Check in today to unlock ${event.rewardTitle}!`;
      } else if (event.triggerType === 'EVERY_VISIT') {
        bannerMessage = `Special Offer: Check in today to unlock ${event.rewardTitle}!`;
      } else {
        bannerMessage = `Check in ${event.targetVisits} times to unlock ${event.rewardTitle}!`;
      }
    }

    return {
      hasEvent: true,
      event: {
        id: event.id,
        name: event.name,
        description: event.description,
        triggerType: event.triggerType,
        targetVisits: event.targetVisits,
        rewardType: event.rewardType,
        rewardValue: Number(event.rewardValue),
        rewardTitle: event.rewardTitle,
        bannerMessage,
      },
    };
  }
}
