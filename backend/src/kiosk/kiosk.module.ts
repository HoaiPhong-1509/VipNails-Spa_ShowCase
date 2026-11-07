import { Module } from '@nestjs/common';
import { KioskService } from './kiosk.service';
import { KioskController } from './kiosk.controller';
import { AdminKioskController } from './admin-kiosk.controller';
import { AppointmentsModule } from '../appointments/appointments.module';
import { PrismaModule } from '../prisma/prisma.module';
import { AuthModule } from '../auth/auth.module'; // for AdminAuthGuard
import { EventsModule } from '../events/events.module';
import { PoliciesModule } from '../policies/policies.module';

@Module({
  imports: [
    PrismaModule,
    AppointmentsModule,
    AuthModule,
    EventsModule,
    PoliciesModule,
  ],
  controllers: [KioskController, AdminKioskController],
  providers: [KioskService],
})
export class KioskModule {}
