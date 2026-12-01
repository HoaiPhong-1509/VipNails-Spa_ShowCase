import { Global, Module } from '@nestjs/common';
import { AdminRealtimeController } from './admin-realtime.controller';
import { InProcessOperationalEventBus } from './in-process-operational-event-bus';
import { OPERATIONAL_EVENT_BUS } from './operational-event-bus';
import { SseConnectionRegistry } from './sse-connection.registry';

@Global()
@Module({
  controllers: [AdminRealtimeController],
  providers: [
    SseConnectionRegistry,
    InProcessOperationalEventBus,
    {
      provide: OPERATIONAL_EVENT_BUS,
      useExisting: InProcessOperationalEventBus,
    },
  ],
  exports: [OPERATIONAL_EVENT_BUS, SseConnectionRegistry],
})
export class OperationalEventsModule {}
