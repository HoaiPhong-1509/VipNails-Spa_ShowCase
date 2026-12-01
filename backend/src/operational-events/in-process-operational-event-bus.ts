import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import type {
  OperationalEventBus,
  OperationalEventHandler,
} from './operational-event-bus';
import type { OperationalEvent } from './operational-events.types';

@Injectable()
export class InProcessOperationalEventBus
  implements OperationalEventBus, OnModuleDestroy
{
  private readonly logger = new Logger(InProcessOperationalEventBus.name);
  private readonly subscribers = new Set<OperationalEventHandler>();

  publish(event: OperationalEvent): void {
    for (const handler of this.subscribers) {
      try {
        handler(event);
      } catch (err) {
        this.logger.error(
          `Operational event subscriber failed for ${event.eventType}`,
          err instanceof Error ? err.stack : String(err),
        );
      }
    }
  }

  subscribe(handler: OperationalEventHandler): () => void {
    this.subscribers.add(handler);
    return () => {
      this.subscribers.delete(handler);
    };
  }

  onModuleDestroy(): void {
    this.subscribers.clear();
  }
}
