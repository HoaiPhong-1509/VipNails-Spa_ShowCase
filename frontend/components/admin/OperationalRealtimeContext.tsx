"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  ToastStack,
  ToastStackProvider,
  useToastStack,
} from "../ui/ToastStack";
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

function OperationalRealtimeProviderInner({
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
  const { toast, dismiss } = useToastStack();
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

  const dismissAllToasts = React.useCallback(() => {
    dismiss();
  }, [dismiss]);

  const showToast = React.useCallback(
    (id: string, kind: RealtimeToastKind) => {
      const isBooking = kind === "BOOKING";
      const copy = isBooking ? GENERIC_BOOKING_TOAST : GENERIC_CHECKIN_TOAST;
      toast({
        id,
        type: isBooking ? "success" : "info",
        title: copy.title,
        description: copy.description,
        duration: TOAST_AUTO_DISMISS_MS,
      });
    },
    [toast],
  );

  React.useEffect(() => {
    if (!activeAdminUserId) {
      coordinatorRef.current = null;
      return;
    }

    audioPlayerRef.current = new RealtimeAudioPlayer();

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
    </OperationalRealtimeContext.Provider>
  );
}

export function OperationalRealtimeProvider({
  children,
  adminUserId,
}: {
  children: React.ReactNode;
  adminUserId?: string | null;
}) {
  return (
    <ToastStackProvider
      duration={TOAST_AUTO_DISMISS_MS}
      limit={MAX_VISIBLE_TOASTS}
    >
      <OperationalRealtimeProviderInner adminUserId={adminUserId}>
        {children}
      </OperationalRealtimeProviderInner>
      <ToastStack
        label="Operational notifications"
        position="bottom-right"
        visibleToasts={MAX_VISIBLE_TOASTS}
        className="max-md:bottom-20"
      />
    </ToastStackProvider>
  );
}

export function useOperationalRealtime() {
  return React.useContext(OperationalRealtimeContext);
}
