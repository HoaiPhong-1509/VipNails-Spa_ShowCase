import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { AppointmentsService } from './appointments.service';
import { AdminAuthGuard } from '../auth/guards/admin-auth.guard';
import { GetCheckInsQueryDto } from './dto/get-check-ins-query.dto';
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
