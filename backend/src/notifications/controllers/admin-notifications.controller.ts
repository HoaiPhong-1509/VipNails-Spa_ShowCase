import {
  Controller,
  Get,
  Post,
  Patch,
  Put,
  Delete,
  Param,
  Body,
  Query,
  UseGuards,
  Req,
  HttpCode,
  HttpStatus,
  ParseUUIDPipe,
} from '@nestjs/common';
import type { Request } from 'express';
import { Role } from '@prisma/client';
import {
  ApiTags,
  ApiOperation,
  ApiCookieAuth,
  ApiResponse,
} from '@nestjs/swagger';
import { AdminAuthGuard } from '../../auth/guards/admin-auth.guard';
import { RolesGuard } from '../../auth/guards/roles.guard';
import { Roles } from '../../auth/decorators/roles.decorator';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { Throttle } from '@nestjs/throttler';
import type { AuthenticatedAdmin } from '../../auth/types/authenticated-admin';
import { AdminNotificationsService } from '../services/admin-notifications.service';
import { PushSubscriptionService } from '../services/push-subscription.service';
import { ListNotificationsQueryDto } from '../dto/list-notifications-query.dto';
import {
  UpdatePreferencesDto,
  MarkAllReadDto,
} from '../dto/update-preferences.dto';
import { RegisterPushSubscriptionDto } from '../dto/register-push-subscription.dto';

@ApiTags('admin-notifications')
@ApiCookieAuth('vip_admin_session')
@Controller('admin/notifications')
@UseGuards(AdminAuthGuard, RolesGuard)
@Roles(Role.SUPER_ADMIN, Role.ADMIN, Role.MANAGER)
export class AdminNotificationsController {
  constructor(
    private readonly adminNotificationsService: AdminNotificationsService,
    private readonly pushSubscriptionService: PushSubscriptionService,
  ) {}

  @Get()
  @ApiOperation({
    summary: 'List notifications for current admin with cursor pagination',
  })
  @ApiResponse({ status: 200, description: 'Paginated notifications list.' })
  @ApiResponse({
    status: 400,
    description: 'Invalid cursor or query parameter.',
  })
  @ApiResponse({ status: 401, description: 'Unauthorized.' })
  listNotifications(
    @CurrentUser() currentUser: AuthenticatedAdmin,
    @Query() query: ListNotificationsQueryDto,
  ) {
    return this.adminNotificationsService.listNotifications(
      currentUser.id,
      currentUser.role,
      query,
    );
  }

  @Get('unread-count')
  @ApiOperation({
    summary: 'Get total unread notification count for current admin',
  })
  @ApiResponse({ status: 200, description: 'Unread count.' })
  getUnreadCount(@CurrentUser() currentUser: AuthenticatedAdmin) {
    return this.adminNotificationsService.getUnreadCount(
      currentUser.id,
      currentUser.role,
    );
  }

  @Get(':notificationId/detail')
  @ApiOperation({
    summary: 'Get enriched notification detail for in-place inspection',
  })
  @ApiResponse({ status: 200, description: 'Notification detail.' })
  @ApiResponse({ status: 404, description: 'Notification not found.' })
  getNotificationDetail(
    @CurrentUser() currentUser: AuthenticatedAdmin,
    @Param('notificationId', new ParseUUIDPipe()) notificationId: string,
  ) {
    return this.adminNotificationsService.getNotificationDetail(
      currentUser.id,
      currentUser.role,
      notificationId,
    );
  }

  @Patch(':notificationId/read')
  @ApiOperation({ summary: 'Idempotently mark a single notification as read' })
  @ApiResponse({ status: 200, description: 'Marked as read successfully.' })
  @ApiResponse({ status: 404, description: 'Notification not found.' })
  markRead(
    @CurrentUser() currentUser: AuthenticatedAdmin,
    @Param('notificationId', new ParseUUIDPipe()) notificationId: string,
  ) {
    return this.adminNotificationsService.markRead(
      currentUser.id,
      currentUser.role,
      notificationId,
    );
  }

  @Post('mark-all-read')
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Mark all notifications as read, optionally scoped to a category',
  })
  @ApiResponse({ status: 200, description: 'All marked as read.' })
  markAllRead(
    @CurrentUser() currentUser: AuthenticatedAdmin,
    @Body() dto: MarkAllReadDto,
  ) {
    return this.adminNotificationsService.markAllRead(
      currentUser.id,
      currentUser.role,
      dto,
    );
  }

  @Get('preferences')
  @ApiOperation({
    summary: 'Get notification preferences tailored to current admin role',
  })
  @ApiResponse({ status: 200, description: 'Category preferences list.' })
  getPreferences(@CurrentUser() currentUser: AuthenticatedAdmin) {
    return this.adminNotificationsService.getPreferences(
      currentUser.id,
      currentUser.role,
    );
  }

  @Put('preferences')
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  @ApiOperation({
    summary: 'Update category preferences with role authorization check',
  })
  @ApiResponse({ status: 200, description: 'Preferences updated.' })
  @ApiResponse({
    status: 400,
    description: 'Invalid payload or duplicate category.',
  })
  @ApiResponse({
    status: 403,
    description: 'Role not permitted to configure category.',
  })
  updatePreferences(
    @CurrentUser() currentUser: AuthenticatedAdmin,
    @Body() dto: UpdatePreferencesDto,
  ) {
    return this.adminNotificationsService.updatePreferences(
      currentUser.id,
      currentUser.role,
      dto,
    );
  }

  @Get('push/vapid-public-key')
  @ApiOperation({ summary: 'Get VAPID public key for Web Push subscription' })
  @ApiResponse({ status: 200, description: 'VAPID public key.' })
  getVapidPublicKey() {
    const publicKey = this.pushSubscriptionService.getPublicKey();
    return {
      enabled: Boolean(publicKey),
      publicKey: publicKey ?? null,
    };
  }

  @Get('push/subscriptions')
  @ApiOperation({
    summary: 'List active and registered push devices for current admin',
  })
  @ApiResponse({ status: 200, description: 'Subscriptions list.' })
  async listPushSubscriptions(@CurrentUser() currentUser: AuthenticatedAdmin) {
    const subscriptions =
      await this.pushSubscriptionService.listSubscriptionsForAdmin(
        currentUser.id,
      );
    return { subscriptions };
  }

  @Post('push/subscriptions')
  @Throttle({ default: { limit: 15, ttl: 60000 } })
  @ApiOperation({
    summary: 'Register or reactivate Web Push subscription for current admin',
  })
  @ApiResponse({ status: 201, description: 'Subscription registered.' })
  @ApiResponse({ status: 400, description: 'Invalid HTTPS URL or keys.' })
  @ApiResponse({
    status: 409,
    description: 'Endpoint already registered by another admin.',
  })
  async registerPushSubscription(
    @CurrentUser() currentUser: AuthenticatedAdmin,
    @Body() dto: RegisterPushSubscriptionDto,
    @Req() req: Request,
  ) {
    const userAgent =
      dto.userAgent ||
      (req.headers['user-agent']
        ? String(req.headers['user-agent']).slice(0, 500)
        : null);

    const sub = await this.pushSubscriptionService.registerSubscription(
      currentUser.id,
      {
        endpoint: dto.endpoint,
        p256dh: dto.keys.p256dh,
        auth: dto.keys.auth,
        deviceLabel: dto.deviceLabel,
        userAgent,
      },
    );

    // Sanitize response: never return cryptographic keys p256dh or auth
    return {
      id: sub.id,
      adminUserId: sub.adminUserId,
      endpoint: sub.endpoint,
      deviceLabel: sub.deviceLabel,
      userAgent: sub.userAgent,
      status: sub.status,
      createdAt: sub.createdAt,
      updatedAt: sub.updatedAt,
    };
  }

  @Delete('push/subscriptions/:id')
  @Throttle({ default: { limit: 15, ttl: 60000 } })
  @ApiOperation({
    summary: 'Revoke a push subscription owned by current admin',
  })
  @ApiResponse({ status: 200, description: 'Subscription revoked.' })
  @ApiResponse({ status: 404, description: 'Subscription not found.' })
  async revokePushSubscription(
    @CurrentUser() currentUser: AuthenticatedAdmin,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    const revoked = await this.pushSubscriptionService.revokeSubscription(
      currentUser.id,
      id,
    );
    return {
      id: revoked.id,
      status: revoked.status,
      revokedAt: revoked.revokedAt,
    };
  }

  @Get('system-health')
  @Roles(Role.SUPER_ADMIN)
  @Throttle({ default: { limit: 30, ttl: 60000 } })
  @ApiOperation({
    summary:
      'Get detailed notification system health & queue stats (SUPER_ADMIN only)',
  })
  @ApiResponse({ status: 200, description: 'System health stats.' })
  @ApiResponse({ status: 403, description: 'Forbidden.' })
  getSystemHealth() {
    return this.adminNotificationsService.getSystemHealth();
  }

  @Post('outbox/:id/replay')
  @Roles(Role.SUPER_ADMIN)
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Replay a failed outbox record (SUPER_ADMIN only)' })
  @ApiResponse({ status: 200, description: 'Outbox record reset to PENDING.' })
  @ApiResponse({ status: 400, description: 'Item is not FAILED.' })
  @ApiResponse({ status: 404, description: 'Item not found.' })
  replayFailedOutbox(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.adminNotificationsService.replayFailedOutbox(id);
  }
}
