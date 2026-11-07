import {
  Controller,
  Get,
  Patch,
  Param,
  Query,
  Body,
  UseGuards,
  ParseUUIDPipe,
} from '@nestjs/common';
import { CustomersService } from './customers.service';
import { GetCustomersQueryDto } from './dto/get-customers-query.dto';
import { GetCustomerHistoryQueryDto } from './dto/get-customer-history-query.dto';
import { UpdateCustomerDto } from './dto/update-customer.dto';
import { AdminAuthGuard } from '../auth/guards/admin-auth.guard';
import {
  ApiTags,
  ApiOperation,
  ApiCookieAuth,
  ApiResponse,
} from '@nestjs/swagger';

@ApiTags('admin-customers')
@ApiCookieAuth('vip_admin_session')
@Controller('admin/customers')
@UseGuards(AdminAuthGuard)
export class CustomersController {
  constructor(private readonly customersService: CustomersService) {}

  @Get()
  @ApiOperation({ summary: 'List customers with search and pagination' })
  @ApiResponse({ status: 200, description: 'Paginated customers list.' })
  @ApiResponse({ status: 401, description: 'Unauthorized.' })
  getCustomers(@Query() query: GetCustomersQueryDto) {
    return this.customersService.getCustomers(query);
  }

  @Get(':id')
  @ApiOperation({
    summary:
      'Get customer detail with activity summary, booking, check-in and reward claims history',
  })
  @ApiResponse({ status: 200, description: 'Customer details.' })
  @ApiResponse({ status: 400, description: 'Invalid UUID.' })
  @ApiResponse({ status: 404, description: 'Customer not found.' })
  @ApiResponse({ status: 401, description: 'Unauthorized.' })
  getCustomerById(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Query() query: GetCustomerHistoryQueryDto,
  ) {
    return this.customersService.getCustomerById(id, query);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update customer name and phone number safely' })
  @ApiResponse({ status: 200, description: 'Customer updated successfully.' })
  @ApiResponse({ status: 400, description: 'Invalid input or phone format.' })
  @ApiResponse({ status: 404, description: 'Customer not found.' })
  @ApiResponse({ status: 409, description: 'Duplicate phone conflict.' })
  @ApiResponse({ status: 401, description: 'Unauthorized.' })
  updateCustomer(@Param('id') id: string, @Body() dto: UpdateCustomerDto) {
    return this.customersService.updateCustomer(id, dto);
  }
}
