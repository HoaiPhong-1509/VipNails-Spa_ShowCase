import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { CsrfGuard } from './common/guards/csrf.guard';
import { AppThrottlerGuard } from './common/guards/app-throttler.guard';
import { PrismaModule } from './prisma/prisma.module';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { AuthModule } from './auth/auth.module';
import { BusinessSettingsModule } from './business-settings/business-settings.module';
import { ThrottlerModule } from '@nestjs/throttler';
import { ServicesModule } from './services/services.module';
import { PublicModule } from './public/public.module';
import { AppointmentsModule } from './appointments/appointments.module';
import { MediaModule } from './media/media.module';
import { KioskModule } from './kiosk/kiosk.module';
import { MonitoringModule } from './monitoring/monitoring.module';
import { AdminUsersModule } from './admin-users/admin-users.module';
import { EventsModule } from './events/events.module';
import { CustomersModule } from './customers/customers.module';
import { PoliciesModule } from './policies/policies.module';
import { NotificationsModule } from './notifications/notifications.module';
import { OperationalEventsModule } from './operational-events/operational-events.module';

@Module({
  imports: [
    PrismaModule,
    OperationalEventsModule,
    NotificationsModule,
    AuthModule,
    BusinessSettingsModule,

    ThrottlerModule.forRoot([
      {
        ttl:
          parseInt(process.env.GLOBAL_RATE_WINDOW_SECONDS || '60', 10) * 1000,
        limit: parseInt(process.env.GLOBAL_RATE_LIMIT || '100', 10),
      },
    ]),

    ServicesModule,
    PublicModule,
    AppointmentsModule,
    MediaModule,
    KioskModule,
    MonitoringModule,
    AdminUsersModule,
    EventsModule,
    CustomersModule,
    PoliciesModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    {
      provide: APP_GUARD,
      useClass: CsrfGuard,
    },
    {
      provide: APP_GUARD,
      useClass: AppThrottlerGuard,
    },
  ],
})
export class AppModule {}
