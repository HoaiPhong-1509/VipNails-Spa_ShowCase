import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerModule } from '@nestjs/throttler';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { CsrfGuard } from './common/guards/csrf.guard';
import { PrismaModule } from './prisma/prisma.module';
import { AppointmentsModule } from './appointments/appointments.module';
import { PublicModule } from './public/public.module';
import { AuthModule } from './auth/auth.module';
import { KioskModule } from './kiosk/kiosk.module';
import { EventsModule } from './events/events.module';
import { PoliciesModule } from './policies/policies.module';
import { BusinessSettingsModule } from './business-settings/business-settings.module';
import { ServicesModule } from './services/services.module';
import { CustomersModule } from './customers/customers.module';

@Module({
  imports: [
    PrismaModule,
    AppointmentsModule,
    PublicModule,
    AuthModule,
    KioskModule,
    EventsModule,
    PoliciesModule,
    BusinessSettingsModule,
    ServicesModule,
    CustomersModule,
    ThrottlerModule.forRoot([
      {
        ttl:
          parseInt(process.env.AUTH_LOGIN_RATE_WINDOW_SECONDS || '60', 10) *
          1000,
        limit: parseInt(process.env.AUTH_LOGIN_RATE_LIMIT || '5', 10),
      },
    ]),
  ],
  controllers: [AppController],
  providers: [
    AppService,
    {
      provide: APP_GUARD,
      useClass: CsrfGuard,
    },
  ],
})
export class AppModule {}
