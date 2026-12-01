import type {
  BookingCreatedEvent,
  CheckInCompletedEvent,
  EngineDeps,
  EventSourceLike,
  OperationalClientEvent,
  RealtimeConnectionState,
} from './operational-realtime-engine';

export const SSE_LEADER_LOCK_NAME = 'vip_admin_realtime_sse_leader';
export const TOAST_CLAIM_LOCK_NAME = 'vip_admin_realtime_toast_claim';
export const REALTIME_BROADCAST_CHANNEL = 'vip_admin_realtime';
export const SEEN_TOASTS_STORAGE_KEY = 'vip_admin_realtime_seen_toasts';
export const DEFAULT_TOAST_CLAIM_TTL_MS = 5 * 60 * 1000;
export const MAX_STORED_TOAST_CLAIMS = 200;
export const DEFAULT_CLAIM_SETTLE_MS = 50;
export const DEFAULT_LEADER_ELECTION_MS = 60;

export function buildAccountLeaderLockName(adminUserId: string): string {
  return `${SSE_LEADER_LOCK_NAME}:${adminUserId}`;
}

export function buildAccountBroadcastChannelName(adminUserId: string): string {
  return `${REALTIME_BROADCAST_CHANNEL}:${adminUserId}`;
}

export type CoordinationMode =
  | 'leader-broadcast'
  | 'broadcast-storage'
  | 'fallback';

export interface WebLockRequestOptions {
  mode?: 'exclusive' | 'shared';
  ifAvailable?: boolean;
  signal?: AbortSignal;
}

export interface WebLocksLike {
  request<T>(
    name: string,
    optionsOrCallback:
      | WebLockRequestOptions
      | ((lock: unknown) => Promise<T> | T),
    callback?: (lock: unknown) => Promise<T> | T,
  ): Promise<T>;
}

export interface BroadcastChannelLike {
  postMessage(message: unknown): void;
  addEventListener(
    type: 'message',
    listener: (event: { data: unknown }) => void,
  ): void;
  removeEventListener(
    type: 'message',
    listener: (event: { data: unknown }) => void,
  ): void;
  close(): void;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface VisibilityLike {
  visibilityState: string;
  hasFocus?: () => boolean;
}

export interface RealtimeEngineHandle {
  start(): void;
  destroy(): void;
}

export type CrossTabBroadcastMessage =
  | { type: 'HELLO'; senderId: string; adminUserId?: string }
  | { type: 'LEADER_CANDIDATE'; senderId: string; adminUserId?: string }
  | { type: 'LEADER_STEP_DOWN'; senderId: string; adminUserId?: string }
  | {
      type: 'STATE_SYNC';
      senderId: string;
      adminUserId?: string;
      state: RealtimeConnectionState;
    }
  | { type: 'LEADER_READY'; senderId: string; adminUserId?: string }
  | {
      type: 'OPERATIONAL_EVENT';
      senderId: string;
      adminUserId?: string;
      event: OperationalClientEvent;
    }
  | {
      type: 'TOAST_CLAIMED';
      senderId: string;
      adminUserId?: string;
      eventId: string;
    }
  | {
      type: 'REFRESH_SIGNAL';
      senderId: string;
      adminUserId?: string;
      kind: 'CHECK_IN' | 'BOOKING';
    }
  | {
      type: 'NOTIFICATION_COUNT_SYNC';
      senderId: string;
      adminUserId: string;
      unreadCount: number;
    }
  | { type: 'UNAUTHORIZED'; senderId: string; adminUserId?: string };

export interface CrossTabCoordinatorDeps {
  adminUserId?: string | null;
  createEngine: (deps: EngineDeps) => RealtimeEngineHandle;
  createEventSource: (url: string) => EventSourceLike;
  fetchJson: <T>(url: string, signal?: AbortSignal) => Promise<T>;
  checkAuth: () => Promise<void>;
  onCheckInRefresh: () => void;
  onBookingRefresh: () => void;
  onNotificationRefresh?: () => void;
  onNotificationCountSync?: (unreadCount: number) => void;
  onShowCheckInToast: (event: CheckInCompletedEvent) => void;
  onShowBookingToast: (event: BookingCreatedEvent) => void;
  onStateChange?: (state: RealtimeConnectionState) => void;
  onUnauthorized?: () => void;
  locks?: WebLocksLike | null;
  createBroadcastChannel?: ((name: string) => BroadcastChannelLike) | null;
  storage?: StorageLike | null;
  visibility?: VisibilityLike | null;
  now?: () => number;
  toastClaimTtlMs?: number;
  maxStoredClaims?: number;
  claimSettleMs?: number;
  leaderElectionMs?: number;
  tabId?: string;
}

function defaultWebLocks(): WebLocksLike | null {
  if (
    typeof navigator !== 'undefined' &&
    navigator.locks &&
    typeof navigator.locks.request === 'function'
  ) {
    return navigator.locks as unknown as WebLocksLike;
  }
  return null;
}

function defaultBroadcastChannelFactory():
  | ((name: string) => BroadcastChannelLike)
  | null {
  if (typeof BroadcastChannel === 'function') {
    return (name: string) =>
      new BroadcastChannel(name) as unknown as BroadcastChannelLike;
  }
  return null;
}

function defaultStorage(): StorageLike | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // Ignore storage access restrictions
  }
  return null;
}

function defaultVisibility(): VisibilityLike | null {
  if (typeof document !== 'undefined') {
    return {
      get visibilityState() {
        return document.visibilityState;
      },
      hasFocus:
        typeof document.hasFocus === 'function'
          ? () => document.hasFocus()
          : undefined,
    };
  }
  return null;
}

function createTabId(): string {
  if (
    typeof crypto !== 'undefined' &&
    typeof crypto.randomUUID === 'function'
  ) {
    return crypto.randomUUID();
  }
  return `tab-${Math.random().toString(36).slice(2)}-${Date.now()}`;
}

function isValidEventPayload(data: unknown): data is OperationalClientEvent {
  if (!data || typeof data !== 'object') return false;
  const obj = data as Record<string, unknown>;
  if (
    typeof obj.eventId !== 'string' ||
    obj.eventId.length === 0 ||
    typeof obj.occurredAt !== 'string' ||
    typeof obj.appointmentId !== 'string' ||
    obj.appointmentId.length === 0
  ) {
    return false;
  }
  if (obj.eventType === 'CHECK_IN_COMPLETED') {
    return obj.origin === 'KIOSK' || obj.origin === 'ADMIN';
  }
  if (obj.eventType === 'BOOKING_CREATED') {
    return obj.source === 'ONLINE';
  }
  return false;
}

export function isValidCrossTabMessage(
  data: unknown,
): data is CrossTabBroadcastMessage {
  if (!data || typeof data !== 'object') return false;
  const obj = data as Record<string, unknown>;
  if (typeof obj.senderId !== 'string' || obj.senderId.length === 0) {
    return false;
  }
  if (
    'adminUserId' in obj &&
    obj.adminUserId !== undefined &&
    (typeof obj.adminUserId !== 'string' || obj.adminUserId.length === 0)
  ) {
    return false;
  }
  switch (obj.type) {
    case 'HELLO':
    case 'LEADER_CANDIDATE':
    case 'LEADER_STEP_DOWN':
    case 'LEADER_READY':
    case 'UNAUTHORIZED':
      return true;
    case 'STATE_SYNC':
      return (
        obj.state === 'connecting' ||
        obj.state === 'connected' ||
        obj.state === 'disconnected' ||
        obj.state === 'unauthorized'
      );
    case 'REFRESH_SIGNAL':
      return obj.kind === 'CHECK_IN' || obj.kind === 'BOOKING';
    case 'NOTIFICATION_COUNT_SYNC':
      return (
        typeof obj.adminUserId === 'string' &&
        obj.adminUserId.length > 0 &&
        typeof obj.unreadCount === 'number' &&
        Number.isInteger(obj.unreadCount) &&
        obj.unreadCount >= 0
      );
    case 'TOAST_CLAIMED':
      return typeof obj.eventId === 'string' && obj.eventId.length > 0;
    case 'OPERATIONAL_EVENT':
      return isValidEventPayload(obj.event);
    default:
      return false;
  }
}

export type StoredToastClaim = [string, number] | [string, number, string];

function recordBoundedSeen(
  set: Set<string>,
  order: string[] | undefined,
  eventId: string,
  maxEntries: number,
): void {
  if (set.has(eventId)) return;
  const cap = Math.max(1, maxEntries);
  if (order) {
    set.add(eventId);
    order.push(eventId);
    while (order.length > cap) {
      const evicted = order.shift();
      if (evicted) set.delete(evicted);
    }
    return;
  }
  while (set.size >= cap) {
    const oldest = set.values().next().value;
    if (oldest === undefined) break;
    set.delete(oldest);
  }
  set.add(eventId);
}

function pruneStoredClaims(
  raw: string | null,
  nowMs: number,
  ttlMs: number,
  maxEntries: number,
): StoredToastClaim[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const valid: StoredToastClaim[] = [];
    for (const entry of parsed) {
      if (
        Array.isArray(entry) &&
        typeof entry[0] === 'string' &&
        typeof entry[1] === 'number' &&
        Number.isFinite(entry[1]) &&
        (entry.length === 2 || typeof entry[2] === 'string') &&
        nowMs - entry[1] <= ttlMs
      ) {
        valid.push(
          typeof entry[2] === 'string'
            ? [entry[0], entry[1], entry[2]]
            : [entry[0], entry[1]],
        );
      }
    }
    if (valid.length > maxEntries) {
      return valid.slice(valid.length - maxEntries);
    }
    return valid;
  } catch {
    return [];
  }
}

/**
 * Claims display ownership for an operational toast eventId.
 *
 * Guarantees by capability level:
 * - `locks` (`navigator.locks`) + working `storage`: **at-most-once best effort**
 *   via exclusive Web Lock around `localStorage` read-check-write.
 * - `locks` (`navigator.locks`) + `storage` unavailable/throws: fails closed for
 *   followers (`allowUnpersistedRender=false`); at most the single leader renders.
 * - No `locks` + working `storage`: Two-Phase Write-Settle-Verify (`[eventId, ts, claimantId]`
 *   followed by `claimSettleMs` delay and ownership verification). Practical cross-tab safety
 *   without Web Locks, with the inherent browser limitation that `localStorage` lacks hardware CAS
 *   under an event-loop stall exceeding `claimSettleMs`.
 * - No `locks` + `storage` unavailable/throws: fails closed unless `allowUnpersistedRender=true`
 *   (used only by an elected single leader in `broadcast-storage` mode, or single-tab legacy
 *   `fallback` mode when neither `BroadcastChannel` nor `localStorage` is available).
 */
export async function claimAndRenderToast(params: {
  eventId: string;
  locks: WebLocksLike | null;
  storage: StorageLike | null;
  localSeenSet: Set<string>;
  localSeenOrder?: string[];
  remoteClaimedSet?: Set<string>;
  nowMs: number;
  ttlMs: number;
  maxEntries: number;
  claimantId?: string;
  claimSettleMs?: number;
  allowUnpersistedRender?: boolean;
  isCancelled?: () => boolean;
  onClaimWon?: () => void;
  renderToast: () => void;
}): Promise<boolean> {
  const {
    eventId,
    locks,
    storage,
    localSeenSet,
    localSeenOrder,
    remoteClaimedSet,
    nowMs,
    ttlMs,
    maxEntries,
    claimantId = 'default-claimant',
    claimSettleMs = DEFAULT_CLAIM_SETTLE_MS,
    allowUnpersistedRender = true,
    isCancelled,
    onClaimWon,
    renderToast,
  } = params;

  if (localSeenSet.has(eventId) || remoteClaimedSet?.has(eventId)) {
    return false;
  }

  if (!locks) {
    if (!storage) {
      if (!allowUnpersistedRender || isCancelled?.()) {
        return false;
      }
      recordBoundedSeen(localSeenSet, localSeenOrder, eventId, maxEntries);
      onClaimWon?.();
      renderToast();
      return true;
    }

    let storageWriteOk = false;
    try {
      let claims = pruneStoredClaims(
        storage.getItem(SEEN_TOASTS_STORAGE_KEY),
        nowMs,
        ttlMs,
        maxEntries,
      );
      if (claims.some(([id]) => id === eventId)) {
        recordBoundedSeen(localSeenSet, localSeenOrder, eventId, maxEntries);
        return false;
      }
      claims.push([eventId, nowMs, claimantId]);
      if (claims.length > maxEntries) {
        claims = claims.slice(claims.length - maxEntries);
      }
      storage.setItem(SEEN_TOASTS_STORAGE_KEY, JSON.stringify(claims));
      storageWriteOk = true;
    } catch {
      storageWriteOk = false;
    }

    if (!storageWriteOk) {
      if (!allowUnpersistedRender || isCancelled?.()) {
        return false;
      }
      recordBoundedSeen(localSeenSet, localSeenOrder, eventId, maxEntries);
      onClaimWon?.();
      renderToast();
      return true;
    }

    if (claimSettleMs > 0) {
      await new Promise<void>((resolve) => setTimeout(resolve, claimSettleMs));
    }

    if (isCancelled?.() || remoteClaimedSet?.has(eventId)) {
      recordBoundedSeen(localSeenSet, localSeenOrder, eventId, maxEntries);
      return false;
    }

    let verifiedOwner = false;
    let verifyReadOk = false;
    try {
      const latestClaims = pruneStoredClaims(
        storage.getItem(SEEN_TOASTS_STORAGE_KEY),
        nowMs,
        ttlMs,
        maxEntries,
      );
      verifyReadOk = true;
      const owned = latestClaims.find(([id]) => id === eventId);
      verifiedOwner = Boolean(owned && owned[2] === claimantId);
    } catch {
      verifyReadOk = false;
    }

    if (verifyReadOk && !verifiedOwner) {
      recordBoundedSeen(localSeenSet, localSeenOrder, eventId, maxEntries);
      return false;
    }
    if (!verifyReadOk && !allowUnpersistedRender) {
      return false;
    }

    recordBoundedSeen(localSeenSet, localSeenOrder, eventId, maxEntries);
    onClaimWon?.();
    renderToast();
    return true;
  }

  let wonClaim = false;
  try {
    wonClaim = await locks.request(
      TOAST_CLAIM_LOCK_NAME,
      { mode: 'exclusive' },
      async () => {
        if (localSeenSet.has(eventId) || remoteClaimedSet?.has(eventId)) {
          return false;
        }

        let storagePersisted = false;
        if (storage) {
          try {
            let claims = pruneStoredClaims(
              storage.getItem(SEEN_TOASTS_STORAGE_KEY),
              nowMs,
              ttlMs,
              maxEntries,
            );
            if (claims.some(([id]) => id === eventId)) {
              recordBoundedSeen(localSeenSet, localSeenOrder, eventId, maxEntries);
              return false;
            }
            claims.push([eventId, nowMs]);
            if (claims.length > maxEntries) {
              claims = claims.slice(claims.length - maxEntries);
            }
            storage.setItem(SEEN_TOASTS_STORAGE_KEY, JSON.stringify(claims));
            storagePersisted = true;
          } catch {
            storagePersisted = false;
          }
        }

        if (!storagePersisted && !allowUnpersistedRender) {
          return false;
        }

        recordBoundedSeen(localSeenSet, localSeenOrder, eventId, maxEntries);
        return true;
      },
    );
  } catch {
    return false;
  }

  if (!wonClaim || isCancelled?.()) {
    return false;
  }

  // If renderToast throws or the tab crashes here, the claim is already persisted,
  // preserving at-most-once best-effort semantics (lost rather than duplicated).
  onClaimWon?.();
  renderToast();
  return true;
}

export class CrossTabRealtimeCoordinator {
  private readonly deps: CrossTabCoordinatorDeps;
  private readonly adminUserId: string | null;
  private readonly locks: WebLocksLike | null;
  private readonly createBroadcastChannel:
    | ((name: string) => BroadcastChannelLike)
    | null;
  private readonly storage: StorageLike | null;
  private readonly visibility: VisibilityLike | null;
  private readonly tabId: string;
  private mode: CoordinationMode;

  private channel: BroadcastChannelLike | null = null;
  private engine: RealtimeEngineHandle | null = null;
  private lockAbortController: AbortController | null = null;
  private releaseLeaderLock: (() => void) | null = null;
  private messageListener: ((event: { data: unknown }) => void) | null = null;

  private destroyed = false;
  private isLeader = false;
  private hasObservedExistingLeader = false;
  private observedActiveLeader = false;
  private lowestCandidateId: string | null = null;
  private state: RealtimeConnectionState = 'connecting';
  private readonly localToastSeenSet = new Set<string>();
  private readonly localToastSeenOrder: string[] = [];
  private readonly remoteClaimedSet = new Set<string>();
  private readonly remoteClaimedOrder: string[] = [];
  private readonly pendingToastTimers = new Set<ReturnType<typeof setTimeout>>();
  private broadcastElectionTimer: ReturnType<typeof setTimeout> | null = null;
  private broadcastWatchdogTimer: ReturnType<typeof setTimeout> | null = null;
  private pageHideListener: (() => void) | null = null;

  constructor(deps: CrossTabCoordinatorDeps) {
    this.deps = deps;
    this.adminUserId =
      typeof deps.adminUserId === 'string' && deps.adminUserId.trim().length > 0
        ? deps.adminUserId.trim()
        : null;
    this.locks = deps.locks !== undefined ? deps.locks : defaultWebLocks();
    this.createBroadcastChannel =
      deps.createBroadcastChannel !== undefined
        ? deps.createBroadcastChannel
        : defaultBroadcastChannelFactory();
    this.storage = deps.storage !== undefined ? deps.storage : defaultStorage();
    this.visibility =
      deps.visibility !== undefined ? deps.visibility : defaultVisibility();
    this.tabId = deps.tabId ?? createTabId();
    this.mode = this.createBroadcastChannel
      ? this.locks
        ? 'leader-broadcast'
        : 'broadcast-storage'
      : 'fallback';
  }

  getMode(): CoordinationMode {
    return this.mode;
  }

  getAdminUserId(): string | null {
    return this.adminUserId;
  }

  getLeaderLockName(): string {
    return this.adminUserId
      ? buildAccountLeaderLockName(this.adminUserId)
      : SSE_LEADER_LOCK_NAME;
  }

  getBroadcastChannelName(): string {
    return this.adminUserId
      ? buildAccountBroadcastChannelName(this.adminUserId)
      : REALTIME_BROADCAST_CHANNEL;
  }

  isCurrentLeader(): boolean {
    return this.isLeader;
  }

  getState(): RealtimeConnectionState {
    return this.state;
  }

  start(): void {
    if (this.destroyed) return;

    if (
      typeof window !== 'undefined' &&
      typeof window.addEventListener === 'function' &&
      !this.pageHideListener
    ) {
      this.pageHideListener = () => {
        this.destroy();
      };
      window.addEventListener('pagehide', this.pageHideListener);
    }

    if (this.mode === 'fallback') {
      this.startEngineAsLeader({ announceChannel: false, isFailover: false });
      return;
    }

    try {
      const ch = this.createBroadcastChannel!(this.getBroadcastChannelName());
      this.channel = ch;
      this.messageListener = (ev: { data: unknown }) => {
        this.handleBroadcastMessage(ev.data);
      };
      ch.addEventListener('message', this.messageListener);
    } catch {
      this.mode = 'fallback';
      this.startEngineAsLeader({ announceChannel: false, isFailover: false });
      return;
    }

    this.postChannel({ type: 'HELLO', senderId: this.tabId });
    if (this.mode === 'leader-broadcast') {
      this.acquireLeaderLock();
    } else {
      this.scheduleBroadcastElection(false);
    }
  }

  destroy(): void {
    if (this.destroyed) return;

    const wasBroadcastLeader =
      this.isLeader && this.mode === 'broadcast-storage';
    this.isLeader = false;

    if (wasBroadcastLeader) {
      this.postChannel({ type: 'LEADER_STEP_DOWN', senderId: this.tabId });
    }

    this.destroyed = true;

    if (
      this.pageHideListener &&
      typeof window !== 'undefined' &&
      typeof window.removeEventListener === 'function'
    ) {
      window.removeEventListener('pagehide', this.pageHideListener);
      this.pageHideListener = null;
    }

    this.clearElectionTimers();

    for (const timer of this.pendingToastTimers) {
      clearTimeout(timer);
    }
    this.pendingToastTimers.clear();

    if (this.lockAbortController) {
      this.lockAbortController.abort();
      this.lockAbortController = null;
    }

    if (this.engine) {
      this.engine.destroy();
      this.engine = null;
    }

    if (this.releaseLeaderLock) {
      const release = this.releaseLeaderLock;
      this.releaseLeaderLock = null;
      release();
    }

    this.isLeader = false;

    if (this.channel) {
      if (this.messageListener) {
        this.channel.removeEventListener('message', this.messageListener);
        this.messageListener = null;
      }
      this.channel.close();
      this.channel = null;
    }
  }

  /**
   * Broadcasts an authoritative notification unread count fetched by the leader
   * so follower tabs for the same authenticated admin account update their badge
   * and open dropdown without duplicate API calls.
   */
  broadcastNotificationCount(unreadCount: number): void {
    if (
      this.destroyed ||
      !this.isLeader ||
      !this.channel ||
      !this.adminUserId ||
      typeof unreadCount !== 'number' ||
      !Number.isInteger(unreadCount) ||
      unreadCount < 0
    ) {
      return;
    }

    this.postChannel({
      type: 'NOTIFICATION_COUNT_SYNC',
      senderId: this.tabId,
      adminUserId: this.adminUserId,
      unreadCount,
    });
  }

  private clearElectionTimers(): void {
    if (this.broadcastElectionTimer) {
      clearTimeout(this.broadcastElectionTimer);
      this.broadcastElectionTimer = null;
    }
    if (this.broadcastWatchdogTimer) {
      clearTimeout(this.broadcastWatchdogTimer);
      this.broadcastWatchdogTimer = null;
    }
  }

  private scheduleBroadcastElection(isFailover: boolean): void {
    if (this.destroyed || this.isLeader || this.mode !== 'broadcast-storage') {
      return;
    }

    this.clearElectionTimers();
    this.observedActiveLeader = false;
    this.lowestCandidateId = this.tabId;
    this.postChannel({ type: 'LEADER_CANDIDATE', senderId: this.tabId });

    const electionMs =
      this.deps.leaderElectionMs ?? DEFAULT_LEADER_ELECTION_MS;
    this.broadcastElectionTimer = setTimeout(() => {
      this.broadcastElectionTimer = null;
      if (this.destroyed || this.isLeader || this.observedActiveLeader) {
        return;
      }

      if (this.lowestCandidateId === this.tabId) {
        this.isLeader = true;
        this.startEngineAsLeader({ announceChannel: true, isFailover });
        this.postChannel({
          type: 'STATE_SYNC',
          senderId: this.tabId,
          state: this.state,
        });
        return;
      }

      this.broadcastWatchdogTimer = setTimeout(() => {
        this.broadcastWatchdogTimer = null;
        if (!this.destroyed && !this.isLeader && !this.observedActiveLeader) {
          this.scheduleBroadcastElection(isFailover);
        }
      }, electionMs * 4);
    }, electionMs);
  }

  private setState(next: RealtimeConnectionState): void {
    if (this.destroyed || this.state === next) return;
    this.state = next;
    this.deps.onStateChange?.(next);
  }

  private postChannel(message: CrossTabBroadcastMessage): void {
    if (!this.channel || this.destroyed) return;
    const payload = this.adminUserId
      ? { ...message, adminUserId: this.adminUserId }
      : message;
    try {
      this.channel.postMessage(payload);
    } catch {
      // Ignore closed/failed BroadcastChannel errors safely
    }
  }

  private acquireLeaderLock(): void {
    if (!this.locks || this.destroyed) return;

    const abortController = new AbortController();
    this.lockAbortController = abortController;

    void this.locks
      .request(
        this.getLeaderLockName(),
        { mode: 'exclusive', signal: abortController.signal },
        async () => {
          if (this.destroyed) return;

          const isFailover = this.hasObservedExistingLeader;
          this.isLeader = true;
          this.startEngineAsLeader({ announceChannel: true, isFailover });

          await new Promise<void>((resolve) => {
            if (this.destroyed) {
              resolve();
              return;
            }
            this.releaseLeaderLock = resolve;
          });
        },
      )
      .catch(() => {
        // Expected AbortError when tab unmounts before acquiring lock
      })
      .finally(() => {
        this.isLeader = false;
      });
  }

  private startEngineAsLeader(opts: {
    announceChannel: boolean;
    isFailover: boolean;
  }): void {
    if (this.destroyed || this.engine) return;

    let failoverSyncPending = opts.isFailover;

    const engine = this.deps.createEngine({
      createEventSource: this.deps.createEventSource,
      fetchJson: this.deps.fetchJson,
      checkAuth: this.deps.checkAuth,
      onStateChange: (next) => {
        this.setState(next);
        if (opts.announceChannel) {
          this.postChannel({
            type: 'STATE_SYNC',
            senderId: this.tabId,
            state: next,
          });
        }
      },
      onConnected: () => {
        if (failoverSyncPending) {
          failoverSyncPending = false;
          // Silent data sync on leader takeover without emitting historical toasts
          this.deps.onCheckInRefresh();
          this.deps.onBookingRefresh();
          this.deps.onNotificationRefresh?.();
          if (opts.announceChannel) {
            this.postChannel({
              type: 'LEADER_READY',
              senderId: this.tabId,
            });
          }
        }
      },
      onRefresh: () => {
        this.deps.onCheckInRefresh();
        if (opts.announceChannel) {
          this.postChannel({
            type: 'REFRESH_SIGNAL',
            senderId: this.tabId,
            kind: 'CHECK_IN',
          });
        }
      },
      onBookingRefresh: () => {
        this.deps.onBookingRefresh();
        if (opts.announceChannel) {
          this.postChannel({
            type: 'REFRESH_SIGNAL',
            senderId: this.tabId,
            kind: 'BOOKING',
          });
        }
      },
      onNotificationRefresh: () => {
        // Only leader fetches authoritative /unread-count; it syncs the count to followers via NOTIFICATION_COUNT_SYNC.
        this.deps.onNotificationRefresh?.();
      },
      onCheckInEvent: (event) => {
        if (opts.announceChannel) {
          this.postChannel({
            type: 'OPERATIONAL_EVENT',
            senderId: this.tabId,
            event,
          });
        }
        this.scheduleToastClaim(event, true);
      },
      onBookingEvent: (event) => {
        if (opts.announceChannel) {
          this.postChannel({
            type: 'OPERATIONAL_EVENT',
            senderId: this.tabId,
            event,
          });
        }
        this.scheduleToastClaim(event, true);
      },
      onUnauthorized: () => {
        if (opts.announceChannel) {
          this.postChannel({
            type: 'UNAUTHORIZED',
            senderId: this.tabId,
          });
        }
        this.setState('unauthorized');
        this.deps.onUnauthorized?.();
        this.destroy();
      },
    });

    this.engine = engine;
    engine.start();
  }

  private handleBroadcastMessage(raw: unknown): void {
    if (this.destroyed || !isValidCrossTabMessage(raw)) return;
    if (raw.senderId === this.tabId) return;

    const msgAdminId =
      'adminUserId' in raw && typeof raw.adminUserId === 'string'
        ? raw.adminUserId
        : null;
    if (this.adminUserId) {
      if (msgAdminId !== null && msgAdminId !== this.adminUserId) {
        return;
      }
    } else if (msgAdminId !== null) {
      return;
    }

    switch (raw.type) {
      case 'HELLO':
        if (this.isLeader) {
          this.postChannel({
            type: 'STATE_SYNC',
            senderId: this.tabId,
            state: this.state,
          });
        } else if (
          this.mode === 'broadcast-storage' &&
          this.broadcastElectionTimer !== null
        ) {
          this.postChannel({
            type: 'LEADER_CANDIDATE',
            senderId: this.tabId,
          });
        }
        break;

      case 'LEADER_CANDIDATE':
        if (this.isLeader) {
          this.postChannel({
            type: 'STATE_SYNC',
            senderId: this.tabId,
            state: this.state,
          });
        } else if (this.mode === 'broadcast-storage') {
          if (
            this.lowestCandidateId === null ||
            raw.senderId < this.lowestCandidateId
          ) {
            this.lowestCandidateId = raw.senderId;
          }
        }
        break;

      case 'LEADER_STEP_DOWN':
        this.observedActiveLeader = false;
        this.hasObservedExistingLeader = true;
        if (!this.isLeader && this.mode === 'broadcast-storage') {
          this.scheduleBroadcastElection(true);
        }
        break;

      case 'STATE_SYNC':
        this.observedActiveLeader = true;
        this.hasObservedExistingLeader = true;
        this.clearElectionTimers();
        if (
          this.isLeader &&
          this.mode === 'broadcast-storage' &&
          raw.senderId < this.tabId
        ) {
          this.isLeader = false;
          if (this.engine) {
            this.engine.destroy();
            this.engine = null;
          }
          this.setState(raw.state);
        } else if (!this.isLeader) {
          this.setState(raw.state);
        }
        break;

      case 'LEADER_READY':
        this.observedActiveLeader = true;
        this.hasObservedExistingLeader = true;
        this.clearElectionTimers();
        if (!this.isLeader) {
          this.deps.onCheckInRefresh();
          this.deps.onBookingRefresh();
        }
        break;

      case 'TOAST_CLAIMED':
        recordBoundedSeen(
          this.remoteClaimedSet,
          this.remoteClaimedOrder,
          raw.eventId,
          this.deps.maxStoredClaims ?? MAX_STORED_TOAST_CLAIMS,
        );
        break;

      case 'REFRESH_SIGNAL':
        if (!this.isLeader) {
          if (raw.kind === 'BOOKING') {
            this.deps.onBookingRefresh();
          } else {
            this.deps.onCheckInRefresh();
          }
        }
        break;

      case 'NOTIFICATION_COUNT_SYNC':
        if (
          !this.isLeader &&
          this.adminUserId &&
          raw.adminUserId === this.adminUserId
        ) {
          this.deps.onNotificationCountSync?.(raw.unreadCount);
        }
        break;

      case 'OPERATIONAL_EVENT':
        if (!this.isLeader) {
          this.scheduleToastClaim(raw.event, false);
        }
        break;

      case 'UNAUTHORIZED':
        this.setState('unauthorized');
        this.deps.onUnauthorized?.();
        this.destroy();
        break;
    }
  }

  private getToastClaimDelayMs(fromLeaderTab: boolean): number | null {
    if (this.mode === 'fallback') {
      return 0;
    }

    const vis = this.visibility;
    const isVisible = vis ? vis.visibilityState === 'visible' : true;
    const isFocused = vis?.hasFocus ? vis.hasFocus() : false;

    if (isVisible && isFocused) return 0;
    if (isVisible) return 40;
    if (fromLeaderTab) return 150;
    return null;
  }

  private scheduleToastClaim(
    event: OperationalClientEvent,
    fromLeaderTab: boolean,
  ): void {
    if (this.destroyed || this.state === 'unauthorized') return;

    const delayMs = this.getToastClaimDelayMs(fromLeaderTab);
    if (delayMs === null) {
      return;
    }

    const maxEntries = this.deps.maxStoredClaims ?? MAX_STORED_TOAST_CLAIMS;
    const executeClaim = () => {
      if (this.destroyed || this.state === 'unauthorized') return;
      void claimAndRenderToast({
        eventId: event.eventId,
        locks: this.locks,
        storage: this.storage,
        localSeenSet: this.localToastSeenSet,
        localSeenOrder: this.localToastSeenOrder,
        remoteClaimedSet: this.remoteClaimedSet,
        nowMs: (this.deps.now ?? Date.now)(),
        ttlMs: this.deps.toastClaimTtlMs ?? DEFAULT_TOAST_CLAIM_TTL_MS,
        maxEntries,
        claimantId: this.tabId,
        claimSettleMs: this.deps.claimSettleMs,
        allowUnpersistedRender:
          this.mode === 'fallback'
            ? !this.locks && !this.storage
            : this.isLeader,
        isCancelled: () => this.destroyed || this.state === 'unauthorized',
        onClaimWon: () => {
          if (this.channel && !this.destroyed) {
            this.postChannel({
              type: 'TOAST_CLAIMED',
              senderId: this.tabId,
              eventId: event.eventId,
            });
          }
        },
        renderToast: () => {
          if (this.destroyed || this.state === 'unauthorized') return;
          if (event.eventType === 'BOOKING_CREATED') {
            this.deps.onShowBookingToast(event);
          } else {
            this.deps.onShowCheckInToast(event);
          }
        },
      });
    };

    if (delayMs === 0) {
      executeClaim();
      return;
    }

    const timer = setTimeout(() => {
      this.pendingToastTimers.delete(timer);
      executeClaim();
    }, delayMs);
    this.pendingToastTimers.add(timer);
  }
}
