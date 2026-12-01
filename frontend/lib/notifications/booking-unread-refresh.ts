export const DEFAULT_BOOKING_REFRESH_FIRST_DELAY_MS = 1500;
export const DEFAULT_BOOKING_REFRESH_SECOND_DELAY_MS = 4500;

export interface BookingUnreadRefreshDeps {
  getCurrentCount: () => number;
  fetchUnreadCount: () => Promise<number | null>;
  firstDelayMs?: number;
  secondDelayMs?: number;
  setTimeoutFn?: (fn: () => void, ms: number) => ReturnType<typeof setTimeout>;
  clearTimeoutFn?: (id: ReturnType<typeof setTimeout>) => void;
}

/**
 * Bounded 2-shot unread-count refresh scheduler for booking SSE arrivals.
 * Compensates for NotificationOutboxWorker polling delay (~5s default)
 * without introducing any continuous interval polling.
 */
export class BookingUnreadRefreshScheduler {
  private readonly deps: BookingUnreadRefreshDeps;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private generation = 0;

  constructor(deps: BookingUnreadRefreshDeps) {
    this.deps = deps;
  }

  trigger(): void {
    this.cancelPendingTimer();
    const myGen = ++this.generation;
    const baselineCount = this.deps.getCurrentCount();
    const firstDelay =
      this.deps.firstDelayMs ?? DEFAULT_BOOKING_REFRESH_FIRST_DELAY_MS;
    const secondDelay =
      this.deps.secondDelayMs ?? DEFAULT_BOOKING_REFRESH_SECOND_DELAY_MS;
    const setTimer = this.deps.setTimeoutFn ?? setTimeout;

    this.timer = setTimer(() => {
      this.timer = null;
      if (myGen !== this.generation) return;

      void this.deps
        .fetchUnreadCount()
        .then((nextCount) => {
          if (myGen !== this.generation) return;
          if (typeof nextCount === 'number' && nextCount > baselineCount) {
            return;
          }

          this.timer = setTimer(() => {
            this.timer = null;
            if (myGen !== this.generation) return;
            void this.deps.fetchUnreadCount().catch(() => {});
          }, secondDelay);
        })
        .catch(() => {
          if (myGen !== this.generation) return;
          this.timer = setTimer(() => {
            this.timer = null;
            if (myGen !== this.generation) return;
            void this.deps.fetchUnreadCount().catch(() => {});
          }, secondDelay);
        });
    }, firstDelay);
  }

  cancel(): void {
    this.generation += 1;
    this.cancelPendingTimer();
  }

  private cancelPendingTimer(): void {
    if (this.timer !== null) {
      const clearTimer = this.deps.clearTimeoutFn ?? clearTimeout;
      clearTimer(this.timer);
      this.timer = null;
    }
  }
}
