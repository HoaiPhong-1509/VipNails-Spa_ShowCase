import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { AdminUsersService } from './admin-users.service';
import { CreateAdminUserDto } from './dto/create-admin-user.dto';
import { UpdateAdminUserDto } from './dto/update-admin-user.dto';
import { AdminAuthGuard } from '../auth/guards/admin-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { Role } from '@prisma/client';
import {
  ApiTags,
  ApiOperation,
  ApiCookieAuth,
  ApiResponse,
} from '@nestjs/swagger';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthenticatedAdmin } from '../auth/types/authenticated-admin';

@ApiTags('admin-users')
@ApiCookieAuth('vip_admin_session')
@UseGuards(AdminAuthGuard, RolesGuard)
@Roles(Role.SUPER_ADMIN)
@Controller('admin/admin-users')
export class AdminUsersController {
  constructor(private readonly adminUsersService: AdminUsersService) {}

  @Get()
  @ApiOperation({ summary: 'List all admin users (SUPER_ADMIN only)' })
  findAll() {
    return this.adminUsersService.findAll();
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get admin user by id (SUPER_ADMIN only)' })
  findOne(@Param('id') id: string) {
    return this.adminUsersService.findOne(id);
  }

  @Post()
  @ApiOperation({ summary: 'Create a new admin user (SUPER_ADMIN only)' })
  @ApiResponse({ status: 201, description: 'Admin user created successfully.' })
  @ApiResponse({ status: 400, description: 'Bad Request / Duplicate Email.' })
  create(@Body() createAdminUserDto: CreateAdminUserDto) {
    return this.adminUsersService.create(createAdminUserDto);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update an admin user (SUPER_ADMIN only)' })
  update(
    @Param('id') id: string,
    @Body() updateAdminUserDto: UpdateAdminUserDto,
    @CurrentUser() currentUser: AuthenticatedAdmin,
  ) {
    return this.adminUsersService.update(id, updateAdminUserDto, currentUser);
  }

  @Post(':id/revoke-sessions')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Revoke all sessions for an admin user (SUPER_ADMIN only)',
  })
  revokeSessions(@Param('id') id: string) {
    return this.adminUsersService.revokeSessions(id);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete an admin user (SUPER_ADMIN only)' })
  remove(
    @Param('id') id: string,
    @CurrentUser() currentUser: AuthenticatedAdmin,
  ) {
    return this.adminUsersService.remove(id, currentUser);
  }
}
