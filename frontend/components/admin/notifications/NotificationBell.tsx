"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronRight, Settings } from "lucide-react";
import { useNotifications } from "./NotificationContext";
import { notificationApi } from "../../../lib/notifications/api";
import { NotificationItem } from "../../../lib/notifications/types";
import {
  NotificationCenter,
  type NotificationCenterItem,
} from "../../ui/NotificationCenter";
import {
  NotificationSoundToggleButton,
  formatRelativeNotificationTime,
  formatFullNotificationTime,
  getCategoryVisualMeta,
  mapNotificationTone,
} from "./notification-presentation";

export function NotificationBell() {
  const pathname = usePathname();
  const {
    unreadCount,
    listRefreshTick,
    refreshUnreadCount,
    decrementUnreadCount,
    clearUnreadCount,
    openNotificationDetail,
  } = useNotifications();

  const [isOpen, setIsOpen] = React.useState(false);
  const [items, setItems] = React.useState<NotificationItem[]>([]);
  const [isLoading, setIsLoading] = React.useState(false);
  const [isMarkingAll, setIsMarkingAll] = React.useState(false);
  const hasLoadedOnceRef = React.useRef(false);

  const isOnNotificationsPage =
    pathname === "/admin/notifications" || pathname.startsWith("/admin/notifications/");

  React.useEffect(() => {
    if (!isOpen) {
      hasLoadedOnceRef.current = false;
      return;
    }

    let mounted = true;
    const loadRecent = async () => {
      try {
        if (!hasLoadedOnceRef.current) {
          setIsLoading(true);
        }
        const res = await notificationApi.listNotifications({ limit: 8 });
        if (mounted) {
          setItems(res.items);
          hasLoadedOnceRef.current = true;
        }
      } catch {
        // Safe error fallback
      } finally {
        if (mounted) setIsLoading(false);
      }
    };

    loadRecent();
    return () => {
      mounted = false;
    };
  }, [isOpen, listRefreshTick]);

  const rawItemById = React.useMemo(() => {
    const map = new Map<string, NotificationItem>();
    for (const item of items) {
      map.set(item.id, item);
    }
    return map;
  }, [items]);

  const mappedNotifications = React.useMemo<NotificationCenterItem[]>(
    () =>
      items.map((item) => ({
        id: item.id,
        title: item.title,
        description: item.body,
        time: formatRelativeNotificationTime(item.createdAt),
        timeTitle: formatFullNotificationTime(item.createdAt),
        read: item.isRead,
        tone: mapNotificationTone(item.category),
        categoryLabel: getCategoryVisualMeta(item.category).label,
      })),
    [items],
  );

  const markSingleRead = (item: NotificationItem) => {
    if (item.isRead) return;
    decrementUnreadCount(1);
    setItems((prev) =>
      prev.map((it) =>
        it.id === item.id
          ? { ...it, isRead: true, readAt: new Date().toISOString() }
          : it,
      ),
    );
    notificationApi.markNotificationRead(item.notificationId).catch(() => {
      void refreshUnreadCount();
    });
  };

  const handleMarkRead = (centerItem: NotificationCenterItem) => {
    const raw = rawItemById.get(centerItem.id);
    if (!raw) return;
    markSingleRead(raw);
  };

  const handleSelectItem = (centerItem: NotificationCenterItem) => {
    const raw = rawItemById.get(centerItem.id);
    if (!raw) return;
    setIsOpen(false);
    markSingleRead(raw);
    openNotificationDetail(raw);
  };

  const handleMarkAllRead = async () => {
    try {
      setIsMarkingAll(true);
      await notificationApi.markAllNotificationsRead();
      clearUnreadCount();
      setItems((prev) =>
        prev.map((it) => ({
          ...it,
          isRead: true,
          readAt: new Date().toISOString(),
        })),
      );
    } catch {
      void refreshUnreadCount();
    } finally {
      setIsMarkingAll(false);
    }
  };

  return (
    <NotificationCenter
      notifications={mappedNotifications}
      unreadCount={unreadCount}
      label="Notifications"
      open={isOpen}
      onOpenChange={setIsOpen}
      align="end"
      panelClassName="arc-ui-ops"
      triggerActive={isOnNotificationsPage}
      isLoading={isLoading}
      isMarkingAll={isMarkingAll}
      onMarkRead={handleMarkRead}
      onMarkAllRead={handleMarkAllRead}
      onSelect={handleSelectItem}
      headerActions={
        <>
          <NotificationSoundToggleButton compact />
          <Link
            href="/admin/notifications?tab=settings"
            onClick={() => setIsOpen(false)}
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 transition-colors"
            aria-label="Notification settings"
            title="Notification & push settings"
          >
            <Settings className="h-4 w-4" aria-hidden="true" />
          </Link>
        </>
      }
      footer={
        <Link
          href="/admin/notifications"
          onClick={() => setIsOpen(false)}
          className="inline-flex items-center justify-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700 py-1 px-3 rounded-lg hover:bg-blue-50 transition-colors w-full"
        >
          <span>View all notifications</span>
          <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      }
    />
  );
}
