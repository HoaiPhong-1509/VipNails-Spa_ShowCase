import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { NotificationOutboxService } from './services/notification-outbox.service';
import { NotificationContentFormatter } from './formatters/notification-content.formatter';
import { NotificationRecipientResolverService } from './services/notification-recipient-resolver.service';
import { NotificationOutboxProcessorService } from './services/notification-outbox-processor.service';
import { NotificationOutboxWorker } from './workers/notification-outbox.worker';
import { WebPushSenderService } from './services/web-push-sender.service';
import { PushDeliveryProcessorService } from './services/push-delivery-processor.service';
import { PushDeliveryWorker } from './workers/push-delivery.worker';
import { PushSubscriptionService } from './services/push-subscription.service';
import { AdminNotificationsService } from './services/admin-notifications.service';
import { AdminNotificationsController } from './controllers/admin-notifications.controller';
import { AdminNotificationOpsController } from './controllers/admin-notification-ops.controller';
import { InternalSystemEventsController } from './controllers/internal-system-events.controller';
import { NotificationHealthController } from './controllers/notification-health.controller';
import { InternalTokenGuard } from './guards/internal-token.guard';
import { NotificationRetentionService } from './services/notification-retention.service';
import { NotificationRetentionWorker } from './workers/notification-retention.worker';
import { SystemAlertEscalationService } from './services/system-alert-escalation.service';
import { NotificationOpsEventsService } from './services/notification-ops-events.service';
import { NotificationAlertEvaluatorService } from './services/notification-alert-evaluator.service';
import { AdminNotificationOpsService } from './services/admin-notification-ops.service';

@Module({
  imports: [PrismaModule],
  controllers: [
    AdminNotificationsController,
    AdminNotificationOpsController,
    InternalSystemEventsController,
    NotificationHealthController,
  ],
  providers: [
    NotificationOutboxService,
    NotificationContentFormatter,
    NotificationRecipientResolverService,
    NotificationOutboxProcessorService,
    NotificationOutboxWorker,
    WebPushSenderService,
    PushDeliveryProcessorService,
    PushDeliveryWorker,
    PushSubscriptionService,
    AdminNotificationsService,
    InternalTokenGuard,
    NotificationRetentionService,
    NotificationRetentionWorker,
    SystemAlertEscalationService,
    NotificationOpsEventsService,
    NotificationAlertEvaluatorService,
    AdminNotificationOpsService,
  ],
  exports: [
    NotificationOutboxService,
    NotificationContentFormatter,
    NotificationRecipientResolverService,
    NotificationOutboxProcessorService,
    NotificationOutboxWorker,
    WebPushSenderService,
    PushDeliveryProcessorService,
    PushDeliveryWorker,
    PushSubscriptionService,
    AdminNotificationsService,
    InternalTokenGuard,
    NotificationRetentionService,
    NotificationRetentionWorker,
    SystemAlertEscalationService,
    NotificationOpsEventsService,
    NotificationAlertEvaluatorService,
    AdminNotificationOpsService,
  ],
})
export class NotificationsModule {}
