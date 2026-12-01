"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { CalendarPlus, UserCheck, X } from "lucide-react";
import { fetchApi } from "../../lib/api-client";
import {
  useAuthenticatedAdminId,
  extractAuthenticatedAdminId,
} from "./ProtectedRoute";
import {
  OperationalRealtimeEngine,
  type RealtimeConnectionState,
} from "../../lib/realtime/operational-realtime-engine";
import { CrossTabRealtimeCoordinator } from "../../lib/realtime/cross-tab-realtime";
import {
  RealtimeAudioPlayer,
  readSessionAudioEnabled,
  writeSessionAudioEnabled,
} from "../../lib/realtime/realtime-audio";

export const GENERIC_CHECKIN_TOAST = {
  title: "New check-in",
  description: "A customer has checked in.",
} as const;

export const GENERIC_BOOKING_TOAST = {
  title: "New online booking",
  description: "A new online appointment was booked.",
} as const;

const TOAST_AUTO_DISMISS_MS = 5000;
const MAX_VISIBLE_TOASTS = 2;

export type RealtimeToastKind = "CHECK_IN" | "BOOKING";

export interface RealtimeToastItem {
  id: string;
  kind: RealtimeToastKind;
}

interface OperationalRealtimeContextValue {
  connectionState: RealtimeConnectionState;
  refreshTick: number;
  bookingRefreshTick: number;
  subscribeNotificationRefresh: (listener: () => void) => () => void;
  subscribeSyncedUnreadCount: (listener: (count: number) => void) => () => void;
  publishSyncedUnreadCount: (count: number) => void;
  audioEnabled: boolean;
  toggleAudio: () => void;
}

const OperationalRealtimeContext =
  React.createContext<OperationalRealtimeContextValue>({
    connectionState: "connecting",
    refreshTick: 0,
    bookingRefreshTick: 0,
    subscribeNotificationRefresh: () => () => {},
    subscribeSyncedUnreadCount: () => () => {},
    publishSyncedUnreadCount: () => {},
    audioEnabled: false,
    toggleAudio: () => {},
  });

export function OperationalRealtimeProvider({
  children,
  adminUserId: explicitAdminUserId,
}: {
  children: React.ReactNode;
  adminUserId?: string | null;
}) {
  const router = useRouter();
  const contextAdminUserId = useAuthenticatedAdminId();
  const activeAdminUserId =
    (typeof explicitAdminUserId === "string" && explicitAdminUserId.trim().length > 0
      ? explicitAdminUserId.trim()
      : null) ?? contextAdminUserId;
  const [connectionState, setConnectionState] =
    React.useState<RealtimeConnectionState>("connecting");
  const [refreshTick, setRefreshTick] = React.useState(0);
  const [bookingRefreshTick, setBookingRefreshTick] = React.useState(0);
  const notificationRefreshListenersRef = React.useRef<Set<() => void>>(
    new Set(),
  );
  const syncedUnreadCountListenersRef = React.useRef<
    Set<(count: number) => void>
  >(new Set());
  const coordinatorRef = React.useRef<CrossTabRealtimeCoordinator | null>(null);
  const [audioEnabled, setAudioEnabled] = React.useState<boolean>(() =>
    readSessionAudioEnabled(),
  );
  const audioEnabledRef = React.useRef<boolean>(audioEnabled);
  const audioPlayerRef = React.useRef<RealtimeAudioPlayer | null>(null);
  const [toasts, setToasts] = React.useState<RealtimeToastItem[]>([]);
  const toastTimersRef = React.useRef<
    Map<string, ReturnType<typeof setTimeout>>
  >(new Map());

  React.useEffect(() => {
    audioEnabledRef.current = audioEnabled;
  }, [audioEnabled]);

  const toggleAudio = React.useCallback(() => {
    setAudioEnabled((prev) => {
      const next = !prev;
      audioEnabledRef.current = next;
      writeSessionAudioEnabled(next);
      if (next) {
        audioPlayerRef.current?.unlock();
      }
      return next;
    });
  }, []);

  const dismissToastById = React.useCallback((id: string) => {
    const existingTimer = toastTimersRef.current.get(id);
    if (existingTimer) {
      clearTimeout(existingTimer);
      toastTimersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const dismissAllToasts = React.useCallback(() => {
    for (const timer of toastTimersRef.current.values()) {
      clearTimeout(timer);
    }
    toastTimersRef.current.clear();
    setToasts([]);
  }, []);

  const showToast = React.useCallback(
    (id: string, kind: RealtimeToastKind) => {
      const existingTimer = toastTimersRef.current.get(id);
      if (existingTimer) {
        clearTimeout(existingTimer);
        toastTimersRef.current.delete(id);
      }

      setToasts((prev) => {
        const filtered = prev.filter((item) => item.id !== id);
        const next = [...filtered, { id, kind }];
        if (next.length > MAX_VISIBLE_TOASTS) {
          const evicted = next.slice(0, next.length - MAX_VISIBLE_TOASTS);
          for (const item of evicted) {
            const evictedTimer = toastTimersRef.current.get(item.id);
            if (evictedTimer) {
              clearTimeout(evictedTimer);
              toastTimersRef.current.delete(item.id);
            }
          }
          return next.slice(next.length - MAX_VISIBLE_TOASTS);
        }
        return next;
      });

      const timer = setTimeout(() => {
        toastTimersRef.current.delete(id);
        setToasts((prev) => prev.filter((item) => item.id !== id));
      }, TOAST_AUTO_DISMISS_MS);
      toastTimersRef.current.set(id, timer);
    },
    [],
  );

  React.useEffect(() => {
    if (!activeAdminUserId) {
      coordinatorRef.current = null;
      return;
    }

    audioPlayerRef.current = new RealtimeAudioPlayer();
    const activeTimers = toastTimersRef.current;

    const coordinator = new CrossTabRealtimeCoordinator({
      adminUserId: activeAdminUserId,
      createEngine: (deps) => new OperationalRealtimeEngine(deps),
      createEventSource: (url) =>
        new EventSource(url, { withCredentials: true }),
      fetchJson: <T,>(url: string, signal?: AbortSignal) =>
        fetchApi<T>(url, { signal }),
      checkAuth: async () => {
        const me = await fetchApi<unknown>("/api/auth/me");
        const currentAdminId = extractAuthenticatedAdminId(me);
        if (!currentAdminId || currentAdminId !== activeAdminUserId) {
          throw Object.assign(new Error("Session admin identity changed"), {
            status: 401,
          });
        }
      },
      onCheckInRefresh: () => {
        setRefreshTick((prev) => prev + 1);
      },
      onBookingRefresh: () => {
        setBookingRefreshTick((prev) => prev + 1);
      },
      onNotificationRefresh: () => {
        for (const listener of notificationRefreshListenersRef.current) {
          listener();
        }
      },
      onNotificationCountSync: (count) => {
        for (const listener of syncedUnreadCountListenersRef.current) {
          listener(count);
        }
      },
      onShowCheckInToast: (event) => {
        showToast(event.eventId, "CHECK_IN");
        if (audioEnabledRef.current) {
          audioPlayerRef.current?.playCheckInTone();
        }
      },
      onShowBookingToast: (event) => {
        showToast(event.eventId, "BOOKING");
        if (audioEnabledRef.current) {
          audioPlayerRef.current?.playBookingTone();
        }
      },
      onStateChange: (next) => {
        setConnectionState(next);
      },
      onUnauthorized: () => {
        dismissAllToasts();
        router.push("/admin/login");
      },
    });

    coordinatorRef.current = coordinator;
    coordinator.start();

    return () => {
      coordinatorRef.current = null;
      coordinator.destroy();
      audioPlayerRef.current?.close();
      audioPlayerRef.current = null;
      for (const timer of activeTimers.values()) {
        clearTimeout(timer);
      }
      activeTimers.clear();
    };
  }, [activeAdminUserId, router, showToast, dismissAllToasts]);

  const subscribeNotificationRefresh = React.useCallback(
    (listener: () => void) => {
      notificationRefreshListenersRef.current.add(listener);
      return () => {
        notificationRefreshListenersRef.current.delete(listener);
      };
    },
    [],
  );

  const subscribeSyncedUnreadCount = React.useCallback(
    (listener: (count: number) => void) => {
      syncedUnreadCountListenersRef.current.add(listener);
      return () => {
        syncedUnreadCountListenersRef.current.delete(listener);
      };
    },
    [],
  );

  const publishSyncedUnreadCount = React.useCallback((count: number) => {
    coordinatorRef.current?.broadcastNotificationCount(count);
  }, []);

  const value = React.useMemo(
    () => ({
      connectionState,
      refreshTick,
      bookingRefreshTick,
      subscribeNotificationRefresh,
      subscribeSyncedUnreadCount,
      publishSyncedUnreadCount,
      audioEnabled,
      toggleAudio,
    }),
    [
      connectionState,
      refreshTick,
      bookingRefreshTick,
      subscribeNotificationRefresh,
      subscribeSyncedUnreadCount,
      publishSyncedUnreadCount,
      audioEnabled,
      toggleAudio,
    ],
  );

  return (
    <OperationalRealtimeContext.Provider value={value}>
      {children}
      {toasts.length > 0 && (
        <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-xs">
          {toasts.map((toast) => {
            const isBooking = toast.kind === "BOOKING";
            const copy = isBooking
              ? GENERIC_BOOKING_TOAST
              : GENERIC_CHECKIN_TOAST;
            return (
              <div
                key={toast.id}
                role="status"
                aria-live="polite"
                className="flex items-start gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-lg"
              >
                <div
                  className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                    isBooking
                      ? "bg-emerald-50 text-emerald-600"
                      : "bg-blue-50 text-blue-600"
                  }`}
                >
                  {isBooking ? (
                    <CalendarPlus className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <UserCheck className="h-4 w-4" aria-hidden="true" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-slate-900">
                    {copy.title}
                  </p>
                  <p className="text-xs text-slate-600">{copy.description}</p>
                </div>
                <button
                  type="button"
                  onClick={() => dismissToastById(toast.id)}
                  aria-label="Dismiss notification"
                  className="shrink-0 rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 cursor-pointer"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </OperationalRealtimeContext.Provider>
  );
}

export function useOperationalRealtime() {
  return React.useContext(OperationalRealtimeContext);
}
