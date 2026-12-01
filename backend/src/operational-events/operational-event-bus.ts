import type { OperationalEvent } from './operational-events.types';

export const OPERATIONAL_EVENT_BUS = Symbol('OPERATIONAL_EVENT_BUS');

export type OperationalEventHandler = (event: OperationalEvent) => void;

export interface OperationalEventBus {
  publish(event: OperationalEvent): void;
  subscribe(handler: OperationalEventHandler): () => void;
}
