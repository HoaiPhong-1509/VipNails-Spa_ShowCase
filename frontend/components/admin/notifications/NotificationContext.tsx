"use client";

import * as React from "react";
import { notificationApi } from "../../../lib/notifications/api";
import { NotificationItem } from "../../../lib/notifications/types";
import { useOperationalRealtime } from "../OperationalRealtimeContext";
import { NotificationDetailModal } from "./NotificationDetailModal";

interface NotificationContextValue {
  unreadCount: number;
  listRefreshTick: number;
  isLoading: boolean;
  refreshUnreadCount: () => Promise<void>;
  decrementUnreadCount: (amount?: number) => void;
  clearUnreadCount: () => void;
  openNotificationDetail: (item: NotificationItem) => void;
  closeNotificationDetail: () => void;
}

const NotificationContext = React.createContext<NotificationContextValue | null>(
  null,
);

const POLL_INTERVAL_MS = 60000; // 60 seconds
const MIN_REFRESH_INTERVAL_MS = 5000; // 5 seconds throttle

export function NotificationProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const {
    subscribeNotificationRefresh,
    subscribeSyncedUnreadCount,
    publishSyncedUnreadCount,
  } = useOperationalRealtime();
  const [unreadCount, setUnreadCount] = React.useState<number>(0);
  const [listRefreshTick, setListRefreshTick] = React.useState<number>(0);
  const [isLoading, setIsLoading] = React.useState<boolean>(false);
  const [selectedNotification, setSelectedNotification] =
    React.useState<NotificationItem | null>(null);
  const lastFetchRef = React.useRef<number>(0);
  const unreadCountRef = React.useRef<number>(0);
  const unreadReqSeqRef = React.useRef<number>(0);

  React.useEffect(() => {
    unreadCountRef.current = unreadCount;
  }, [unreadCount]);

  const syncAppBadge = React.useCallback((count: number) => {
    if (typeof navigator !== "undefined" && "setAppBadge" in navigator) {
      try {
        if (count > 0) {
          (navigator as unknown as { setAppBadge: (c: number) => Promise<void> }).setAppBadge(count);
        } else if ("clearAppBadge" in navigator) {
          (navigator as unknown as { clearAppBadge: () => Promise<void> }).clearAppBadge();
        }
      } catch {
        // App badge is best-effort, safe to ignore failures
      }
    }
  }, []);

  const fetchUnreadCountInternal = React.useCallback(
    async (bypassThrottle = false): Promise<number | null> => {
      const now = Date.now();
      if (!bypassThrottle && now - lastFetchRef.current < MIN_REFRESH_INTERVAL_MS) {
        return null;
      }
      lastFetchRef.current = now;
      const reqSeq = ++unreadReqSeqRef.current;
      await Promise.resolve();
      if (reqSeq !== unreadReqSeqRef.current) {
        return null;
      }

      try {
        setIsLoading(true);
        const res = await notificationApi.getUnreadCount();
        if (reqSeq !== unreadReqSeqRef.current) {
          return null;
        }
        const count = Math.max(0, res.unreadCount || 0);
        unreadCountRef.current = count;
        setUnreadCount(count);
        setListRefreshTick((prev) => prev + 1);
        syncAppBadge(count);
        publishSyncedUnreadCount(count);
        return count;
      } catch {
        // Best-effort error handling
        return null;
      } finally {
        if (reqSeq === unreadReqSeqRef.current) {
          setIsLoading(false);
        }
      }
    },
    [syncAppBadge, publishSyncedUnreadCount],
  );

  const refreshUnreadCount = React.useCallback(async () => {
    await fetchUnreadCountInternal(false);
  }, [fetchUnreadCountInternal]);

  const decrementUnreadCount = React.useCallback(
    (amount = 1) => {
      unreadReqSeqRef.current += 1;
      const next = Math.max(0, unreadCountRef.current - amount);
      unreadCountRef.current = next;
      setUnreadCount(next);
      syncAppBadge(next);
      publishSyncedUnreadCount(next);
    },
    [syncAppBadge, publishSyncedUnreadCount],
  );

  const clearUnreadCount = React.useCallback(() => {
    unreadReqSeqRef.current += 1;
    unreadCountRef.current = 0;
    setUnreadCount(0);
    syncAppBadge(0);
    publishSyncedUnreadCount(0);
  }, [syncAppBadge, publishSyncedUnreadCount]);

  const openNotificationDetail = React.useCallback((item: NotificationItem) => {
    setSelectedNotification(item);
  }, []);

  const closeNotificationDetail = React.useCallback(() => {
    setSelectedNotification(null);
  }, []);

  // Initial fetch and lifecycle handlers
  React.useEffect(() => {
    // 1. Initial fetch (deferred microtask to satisfy react-hooks/set-state-in-effect)
    void Promise.resolve().then(() => fetchUnreadCountInternal(false));

    // 2. 60-second periodic polling ONLY when visible (VPS friendly)
    const interval = setInterval(() => {
      if (typeof document !== "undefined" && document.visibilityState === "visible") {
        void fetchUnreadCountInternal(false);
      }
    }, POLL_INTERVAL_MS);

    // 3. Tab focus / visibility change handler (throttled)
    const handleVisibilityOrFocus = () => {
      if (typeof document !== "undefined" && document.visibilityState === "visible") {
        void fetchUnreadCountInternal(false);
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityOrFocus);
    window.addEventListener("focus", handleVisibilityOrFocus);

    // 4. Listen to Web Push received message from Service Worker
    const handleSwMessage = (event: MessageEvent) => {
      if (event.data?.type === "ADMIN_PUSH_RECEIVED") {
        // Immediate refresh when push arrives in background
        void fetchUnreadCountInternal(true);
      }
    };

    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.addEventListener("message", handleSwMessage);
    }

    return () => {
      unreadReqSeqRef.current += 1;
      clearInterval(interval);
      document.removeEventListener("visibilitychange", handleVisibilityOrFocus);
      window.removeEventListener("focus", handleVisibilityOrFocus);
      if ("serviceWorker" in navigator) {
        navigator.serviceWorker.removeEventListener("message", handleSwMessage);
      }
    };
  }, [fetchUnreadCountInternal]);

  // Authoritative unread-count refresh when NotificationOutbox commits a new unread notification
  React.useEffect(() => {
    return subscribeNotificationRefresh(() => {
      void fetchUnreadCountInternal(true);
    });
  }, [subscribeNotificationRefresh, fetchUnreadCountInternal]);

  // Sync authoritative unread count from leader tab to follower tabs without duplicate HTTP fetches
  React.useEffect(() => {
    return subscribeSyncedUnreadCount((rawCount) => {
      unreadReqSeqRef.current += 1;
      const nextCount = Math.max(0, rawCount);
      unreadCountRef.current = nextCount;
      setUnreadCount(nextCount);
      setListRefreshTick((prev) => prev + 1);
      syncAppBadge(nextCount);
    });
  }, [subscribeSyncedUnreadCount, syncAppBadge]);

  const value = React.useMemo<NotificationContextValue>(
    () => ({
      unreadCount,
      listRefreshTick,
      isLoading,
      refreshUnreadCount,
      decrementUnreadCount,
      clearUnreadCount,
      openNotificationDetail,
      closeNotificationDetail,
    }),
    [
      unreadCount,
      listRefreshTick,
      isLoading,
      refreshUnreadCount,
      decrementUnreadCount,
      clearUnreadCount,
      openNotificationDetail,
      closeNotificationDetail,
    ],
  );

  return (
    <NotificationContext.Provider value={value}>
      {children}
      <NotificationDetailModal
        notification={selectedNotification}
        onClose={closeNotificationDetail}
      />
    </NotificationContext.Provider>
  );
}

export function useNotifications() {
  const context = React.useContext(NotificationContext);
  if (!context) {
    throw new Error("useNotifications must be used within a NotificationProvider");
  }
  return context;
}
