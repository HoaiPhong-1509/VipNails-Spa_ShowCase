export type RealtimeConnectionState =
  | 'connecting'
  | 'connected'
  | 'disconnected'
  | 'unauthorized';

export interface CheckInCompletedEvent {
  eventId: string;
  eventType: 'CHECK_IN_COMPLETED';
  occurredAt: string;
  appointmentId: string;
  origin: 'KIOSK' | 'ADMIN';
}

export interface BookingCreatedEvent {
  eventId: string;
  eventType: 'BOOKING_CREATED';
  occurredAt: string;
  appointmentId: string;
  source: 'ONLINE';
}

export interface NotificationUnreadChangedEvent {
  eventId: string;
  eventType: 'NOTIFICATION_UNREAD_CHANGED';
  occurredAt: string;
}

export type OperationalClientEvent = CheckInCompletedEvent | BookingCreatedEvent;

export interface CheckInCursorTuple {
  raw: string;
  checkedInAtMs: number;
  id: string;
}

export interface RecentCheckInsResponse {
  items: Array<{ id: string; checkedInAt: string }>;
  hasMore: boolean;
  nextCursor: string | null;
  latestCursor: string | null;
  serverTime: string;
}

export interface ReconcileCheckInsResponse {
  items: Array<{ id: string; checkedInAt: string }>;
  hasMore: boolean;
  nextCursor: string | null;
  businessDate: string;
  asOf: string;
  serverTime: string;
}

export interface EventSourceLike {
  addEventListener(type: string, listener: (event: MessageEvent) => void): void;
  removeEventListener(
    type: string,
    listener: (event: MessageEvent) => void,
  ): void;
  close(): void;
  onerror: ((event: Event) => void) | null;
}

export interface EngineDeps {
  createEventSource: (url: string) => EventSourceLike;
  fetchJson: <T>(url: string, signal?: AbortSignal) => Promise<T>;
  checkAuth: () => Promise<void>;
  onRefresh: () => void;
  onBookingRefresh?: () => void;
  onNotificationRefresh?: () => void;
  onCheckInEvent?: (event: CheckInCompletedEvent) => void;
  onBookingEvent?: (event: BookingCreatedEvent) => void;
  onConnected?: (info: { isReconnect: boolean }) => void;
  onStateChange?: (state: RealtimeConnectionState) => void;
  onUnauthorized?: () => void;
  random?: () => number;
  debounceMs?: number;
  pollingIntervalMs?: number;
  reconcileIntervalMs?: number;
  requestTimeoutMs?: number;
  maxBackoffMs?: number;
}

const DEFAULT_DEBOUNCE_MS = 250;
const DEFAULT_POLLING_INTERVAL_MS = 20_000;
const DEFAULT_RECONCILE_INTERVAL_MS = 60_000;
const DEFAULT_REQUEST_TIMEOUT_MS = 15_000;
const DEFAULT_MAX_BACKOFF_MS = 30_000;
const MAX_SEEN_EVENT_IDS = 500;

export function decodeCursorTuple(raw: string): CheckInCursorTuple | null {
  try {
    const base64 = raw.replace(/-/g, '+').replace(/_/g, '/');
    const pad = base64.length % 4 === 0 ? '' : '='.repeat(4 - (base64.length % 4));
    const jsonStr =
      typeof atob === 'function'
        ? atob(base64 + pad)
        : Buffer.from(raw, 'base64url').toString('utf8');
    const parsed = JSON.parse(jsonStr) as {
      checkedInAt?: unknown;
      id?: unknown;
    };
    if (
      typeof parsed?.checkedInAt !== 'string' ||
      typeof parsed?.id !== 'string'
    ) {
      return null;
    }
    const ms = Date.parse(parsed.checkedInAt);
    if (Number.isNaN(ms)) return null;
    return { raw, checkedInAtMs: ms, id: parsed.id };
  } catch {
    return null;
  }
}

export function isCursorGreater(
  candidate: CheckInCursorTuple,
  current: CheckInCursorTuple,
): boolean {
  if (candidate.checkedInAtMs !== current.checkedInAtMs) {
    return candidate.checkedInAtMs > current.checkedInAtMs;
  }
  return candidate.id > current.id;
}

export function isValidCheckInCompletedEvent(
  data: unknown,
): data is CheckInCompletedEvent {
  if (!data || typeof data !== 'object') return false;
  const obj = data as Record<string, unknown>;
  return (
    typeof obj.eventId === 'string' &&
    obj.eventId.length > 0 &&
    obj.eventType === 'CHECK_IN_COMPLETED' &&
    typeof obj.occurredAt === 'string' &&
    typeof obj.appointmentId === 'string' &&
    (obj.origin === 'KIOSK' || obj.origin === 'ADMIN')
  );
}

export function isValidBookingCreatedEvent(
  data: unknown,
): data is BookingCreatedEvent {
  if (!data || typeof data !== 'object') return false;
  const obj = data as Record<string, unknown>;
  return (
    typeof obj.eventId === 'string' &&
    obj.eventId.length > 0 &&
    obj.eventType === 'BOOKING_CREATED' &&
    typeof obj.occurredAt === 'string' &&
    typeof obj.appointmentId === 'string' &&
    obj.appointmentId.length > 0 &&
    obj.source === 'ONLINE'
  );
}

export function isValidNotificationUnreadChangedEvent(
  data: unknown,
): data is NotificationUnreadChangedEvent {
  if (!data || typeof data !== 'object') return false;
  const obj = data as Record<string, unknown>;
  return (
    typeof obj.eventId === 'string' &&
    obj.eventId.length > 0 &&
    obj.eventType === 'NOTIFICATION_UNREAD_CHANGED' &&
    typeof obj.occurredAt === 'string' &&
    obj.occurredAt.length > 0
  );
}

function getErrorStatus(err: unknown): number | null {
  if (err && typeof err === 'object' && 'status' in err) {
    const status = (err as { status: unknown }).status;
    if (typeof status === 'number') return status;
  }
  return null;
}

export class OperationalRealtimeEngine {
  private readonly deps: EngineDeps;
  private state: RealtimeConnectionState = 'connecting';
  private destroyed = false;

  private eventSource: EventSourceLike | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private reconnectAttempt = 0;
  private hasConnectedOnce = false;

  private pollingTimer: ReturnType<typeof setInterval> | null = null;
  private reconcileTimer: ReturnType<typeof setInterval> | null = null;
  private refreshDebounceTimer: ReturnType<typeof setTimeout> | null = null;
  private bookingRefreshDebounceTimer: ReturnType<typeof setTimeout> | null = null;
  private notificationRefreshDebounceTimer: ReturnType<typeof setTimeout> | null = null;

  private persistedHighWaterCursor: CheckInCursorTuple | null = null;
  private catchUpInFlight = false;
  private catchUpPending = false;

  private reconcileInFlight = false;
  private reconcilePending = false;
  private reconcileBackoffUntil = 0;

  private seenEventIds: string[] = [];
  private seenEventIdSet = new Set<string>();
  private activeControllers = new Set<AbortController>();

  constructor(deps: EngineDeps) {
    this.deps = deps;
  }

  getState(): RealtimeConnectionState {
    return this.state;
  }

  getPersistedCursor(): CheckInCursorTuple | null {
    return this.persistedHighWaterCursor;
  }

  start(): void {
    if (this.destroyed) return;
    this.connectSse();
    this.startReconcileScheduler();
    // Bootstrap catch-up anchor
    void this.runCatchUp();
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.stopAllTimers();
    this.closeSse();
    for (const ctrl of this.activeControllers) {
      ctrl.abort();
    }
    this.activeControllers.clear();
  }

  private setState(next: RealtimeConnectionState): void {
    if (this.destroyed || this.state === next) return;
    this.state = next;
    this.deps.onStateChange?.(next);
  }

  private stopAllTimers(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.pollingTimer) {
      clearInterval(this.pollingTimer);
      this.pollingTimer = null;
    }
    if (this.reconcileTimer) {
      clearInterval(this.reconcileTimer);
      this.reconcileTimer = null;
    }
    if (this.refreshDebounceTimer) {
      clearTimeout(this.refreshDebounceTimer);
      this.refreshDebounceTimer = null;
    }
    if (this.bookingRefreshDebounceTimer) {
      clearTimeout(this.bookingRefreshDebounceTimer);
      this.bookingRefreshDebounceTimer = null;
    }
    if (this.notificationRefreshDebounceTimer) {
      clearTimeout(this.notificationRefreshDebounceTimer);
      this.notificationRefreshDebounceTimer = null;
    }
  }

  private closeSse(): void {
    if (this.eventSource) {
      this.eventSource.onerror = null;
      this.eventSource.close();
      this.eventSource = null;
    }
  }

  private connectSse(): void {
    if (this.destroyed || this.state === 'unauthorized') return;
    this.closeSse();
    this.setState('connecting');

    const es = this.deps.createEventSource('/api/admin/realtime/events');
    this.eventSource = es;

    const onConnected = () => {
      if (this.destroyed || this.eventSource !== es) return;
      const wasDisconnected = this.hasConnectedOnce;
      this.hasConnectedOnce = true;
      this.reconnectAttempt = 0;
      this.setState('connected');
      this.stopPolling();
      this.deps.onConnected?.({ isReconnect: wasDisconnected });
      if (wasDisconnected) {
        void this.runCatchUp();
        this.scheduleNotificationRefresh();
      }
    };

    const recordEventId = (eventId: string): boolean => {
      if (this.seenEventIdSet.has(eventId)) return false;
      this.seenEventIdSet.add(eventId);
      this.seenEventIds.push(eventId);
      if (this.seenEventIds.length > MAX_SEEN_EVENT_IDS) {
        const evicted = this.seenEventIds.shift();
        if (evicted) this.seenEventIdSet.delete(evicted);
      }
      return true;
    };

    const onCheckInCompleted = (event: MessageEvent) => {
      if (this.destroyed || this.eventSource !== es) return;
      try {
        const parsed = JSON.parse(String(event.data));
        if (!isValidCheckInCompletedEvent(parsed)) return;
        if (!recordEventId(parsed.eventId)) return;

        this.deps.onCheckInEvent?.(parsed);
        this.scheduleRefresh();
      } catch {
        // Ignore malformed SSE payload safely
      }
    };

    const onBookingCreated = (event: MessageEvent) => {
      if (this.destroyed || this.eventSource !== es) return;
      try {
        const parsed = JSON.parse(String(event.data));
        if (!isValidBookingCreatedEvent(parsed)) return;
        if (!recordEventId(parsed.eventId)) return;

        this.deps.onBookingEvent?.(parsed);
        this.scheduleBookingRefresh();
      } catch {
        // Ignore malformed SSE payload safely
      }
    };

    const onNotificationUnreadChanged = (event: MessageEvent) => {
      if (this.destroyed || this.eventSource !== es) return;
      try {
        const parsed = JSON.parse(String(event.data));
        if (!isValidNotificationUnreadChangedEvent(parsed)) return;
        if (!recordEventId(parsed.eventId)) return;

        this.scheduleNotificationRefresh();
      } catch {
        // Ignore malformed SSE payload safely
      }
    };

    es.addEventListener('connected', onConnected);
    es.addEventListener('CHECK_IN_COMPLETED', onCheckInCompleted);
    es.addEventListener('BOOKING_CREATED', onBookingCreated);
    es.addEventListener(
      'NOTIFICATION_UNREAD_CHANGED',
      onNotificationUnreadChanged,
    );

    es.onerror = () => {
      if (this.destroyed || this.eventSource !== es) return;
      es.removeEventListener('connected', onConnected);
      es.removeEventListener('CHECK_IN_COMPLETED', onCheckInCompleted);
      es.removeEventListener('BOOKING_CREATED', onBookingCreated);
      es.removeEventListener(
        'NOTIFICATION_UNREAD_CHANGED',
        onNotificationUnreadChanged,
      );
      this.closeSse();
      this.setState('disconnected');
      this.startPolling();
      void this.handleSseError();
    };
  }

  private isUnauthorized(): boolean {
    return this.state === 'unauthorized';
  }

  private async handleSseError(): Promise<void> {
    if (this.destroyed || this.isUnauthorized()) return;
    try {
      await this.deps.checkAuth();
      if (this.destroyed || this.state === 'unauthorized') return;
      this.scheduleReconnect();
    } catch (err) {
      const status = getErrorStatus(err);
      if (status === 401 || status === 403) {
        this.handleUnauthorized();
      } else if (!this.destroyed) {
        this.scheduleReconnect();
      }
    }
  }

  private scheduleReconnect(): void {
    if (this.destroyed || this.state === 'unauthorized') return;
    if (this.reconnectTimer) return;

    const maxBackoff = this.deps.maxBackoffMs ?? DEFAULT_MAX_BACKOFF_MS;
    const base = Math.min(maxBackoff, 1000 * Math.pow(2, this.reconnectAttempt));
    const jitter = Math.floor((this.deps.random ?? Math.random)() * 1000);
    this.reconnectAttempt += 1;

    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (!this.destroyed && this.state !== 'unauthorized') {
        this.connectSse();
      }
    }, base + jitter);
  }

  private handleUnauthorized(): void {
    if (this.destroyed) return;
    this.setState('unauthorized');
    this.stopAllTimers();
    this.closeSse();
    this.deps.onUnauthorized?.();
  }

  private scheduleRefresh(): void {
    if (this.destroyed || this.state === 'unauthorized') return;
    if (this.refreshDebounceTimer) {
      clearTimeout(this.refreshDebounceTimer);
    }
    const debounceMs = this.deps.debounceMs ?? DEFAULT_DEBOUNCE_MS;
    this.refreshDebounceTimer = setTimeout(() => {
      this.refreshDebounceTimer = null;
      if (!this.destroyed && this.state !== 'unauthorized') {
        this.deps.onRefresh();
      }
    }, debounceMs);
  }

  private scheduleBookingRefresh(): void {
    if (this.destroyed || this.state === 'unauthorized') return;
    if (this.bookingRefreshDebounceTimer) {
      clearTimeout(this.bookingRefreshDebounceTimer);
    }
    const debounceMs = this.deps.debounceMs ?? DEFAULT_DEBOUNCE_MS;
    this.bookingRefreshDebounceTimer = setTimeout(() => {
      this.bookingRefreshDebounceTimer = null;
      if (!this.destroyed && this.state !== 'unauthorized') {
        this.deps.onBookingRefresh?.();
      }
    }, debounceMs);
  }

  private scheduleNotificationRefresh(): void {
    if (this.destroyed || this.state === 'unauthorized') return;
    if (this.notificationRefreshDebounceTimer) {
      clearTimeout(this.notificationRefreshDebounceTimer);
    }
    const debounceMs = this.deps.debounceMs ?? DEFAULT_DEBOUNCE_MS;
    this.notificationRefreshDebounceTimer = setTimeout(() => {
      this.notificationRefreshDebounceTimer = null;
      if (!this.destroyed && this.state !== 'unauthorized') {
        this.deps.onNotificationRefresh?.();
      }
    }, debounceMs);
  }

  private startPolling(): void {
    if (this.destroyed || this.state === 'unauthorized' || this.pollingTimer) {
      return;
    }
    const interval = this.deps.pollingIntervalMs ?? DEFAULT_POLLING_INTERVAL_MS;
    this.pollingTimer = setInterval(() => {
      if (this.destroyed || this.state !== 'disconnected') return;
      void this.runCatchUp();
    }, interval);
  }

  private stopPolling(): void {
    if (this.pollingTimer) {
      clearInterval(this.pollingTimer);
      this.pollingTimer = null;
    }
  }

  private startReconcileScheduler(): void {
    if (this.destroyed || this.reconcileTimer) return;
    const interval =
      this.deps.reconcileIntervalMs ?? DEFAULT_RECONCILE_INTERVAL_MS;
    this.reconcileTimer = setInterval(() => {
      if (this.destroyed || this.state === 'unauthorized') return;
      void this.runReconciliation();
    }, interval);
  }

  private async fetchWithTimeout<T>(url: string): Promise<T> {
    const controller = new AbortController();
    this.activeControllers.add(controller);
    const timeoutMs = this.deps.requestTimeoutMs ?? DEFAULT_REQUEST_TIMEOUT_MS;
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await this.deps.fetchJson<T>(url, controller.signal);
    } finally {
      clearTimeout(timer);
      this.activeControllers.delete(controller);
    }
  }

  async runCatchUp(): Promise<void> {
    if (this.destroyed || this.state === 'unauthorized') return;
    if (this.catchUpInFlight) {
      this.catchUpPending = true;
      return;
    }

    this.catchUpInFlight = true;
    try {
      if (!this.persistedHighWaterCursor) {
        const res = await this.fetchWithTimeout<RecentCheckInsResponse>(
          '/api/admin/check-ins/recent',
        );
        if (this.destroyed) return;
        if (res.latestCursor) {
          const decoded = decodeCursorTuple(res.latestCursor);
          if (decoded) {
            this.persistedHighWaterCursor = decoded;
          }
        }
        return;
      }

      const dedupedIds = new Set<string>();
      let pageCursor: string | null = this.persistedHighWaterCursor.raw;
      let isFirstPage = true;
      let hasMore = true;

      while (hasMore && pageCursor && !this.destroyed) {
        const overlapSeconds = isFirstPage ? 10 : 0;
        const params: URLSearchParams = new URLSearchParams({
          after: pageCursor,
          limit: '50',
          overlapSeconds: String(overlapSeconds),
        });
        const res: RecentCheckInsResponse =
          await this.fetchWithTimeout<RecentCheckInsResponse>(
            `/api/admin/check-ins/recent?${params.toString()}`,
          );
        if (this.destroyed) return;

        for (const item of res.items) {
          dedupedIds.add(item.id);
        }

        if (res.nextCursor) {
          const decodedNext = decodeCursorTuple(res.nextCursor);
          if (
            decodedNext &&
            (!this.persistedHighWaterCursor ||
              isCursorGreater(decodedNext, this.persistedHighWaterCursor))
          ) {
            this.persistedHighWaterCursor = decodedNext;
          }
          pageCursor = res.nextCursor;
        } else {
          pageCursor = null;
        }

        hasMore = res.hasMore;
        isFirstPage = false;
      }

      if (!this.destroyed && dedupedIds.size > 0) {
        this.scheduleRefresh();
      }
    } catch (err) {
      const status = getErrorStatus(err);
      if (status === 401 || status === 403) {
        this.handleUnauthorized();
      }
    } finally {
      this.catchUpInFlight = false;
      if (
        this.catchUpPending &&
        !this.destroyed &&
        !this.isUnauthorized()
      ) {
        this.catchUpPending = false;
        void this.runCatchUp();
      } else {
        this.catchUpPending = false;
      }
    }
  }

  async runReconciliation(): Promise<void> {
    if (this.destroyed || this.state === 'unauthorized') return;
    if (Date.now() < this.reconcileBackoffUntil) return;

    if (this.reconcileInFlight) {
      this.reconcilePending = true;
      return;
    }

    this.reconcileInFlight = true;
    try {
      const dedupedIds = new Set<string>();
      let cursor: string | null = null;
      let fixedAsOf: string | null = null;
      let fixedBusinessDate: string | null = null;
      let hasMore = true;

      while (hasMore && !this.destroyed) {
        const params: URLSearchParams = new URLSearchParams({ limit: '100' });
        if (cursor && fixedAsOf && fixedBusinessDate) {
          params.set('cursor', cursor);
          params.set('asOf', fixedAsOf);
          params.set('date', fixedBusinessDate);
        }

        const res: ReconcileCheckInsResponse =
          await this.fetchWithTimeout<ReconcileCheckInsResponse>(
            `/api/admin/check-ins/reconcile?${params.toString()}`,
          );
        if (this.destroyed) return;

        if (!fixedAsOf) fixedAsOf = res.asOf;
        if (!fixedBusinessDate) fixedBusinessDate = res.businessDate;

        for (const item of res.items) {
          dedupedIds.add(item.id);
        }

        cursor = res.nextCursor;
        hasMore = res.hasMore && Boolean(cursor);
      }

      if (!this.destroyed && dedupedIds.size > 0) {
        this.scheduleRefresh();
      }
    } catch (err) {
      const status = getErrorStatus(err);
      if (status === 401 || status === 403) {
        this.handleUnauthorized();
      } else if (status === 429) {
        this.reconcileBackoffUntil = Date.now() + 60_000;
      }
    } finally {
      this.reconcileInFlight = false;
      if (
        this.reconcilePending &&
        !this.destroyed &&
        !this.isUnauthorized()
      ) {
        this.reconcilePending = false;
        void this.runReconciliation();
      } else {
        this.reconcilePending = false;
      }
    }
  }
}
