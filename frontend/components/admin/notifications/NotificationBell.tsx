"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Bell,
  CheckCheck,
  ChevronRight,
  Loader2,
  Settings,
} from "lucide-react";
import { useNotifications } from "./NotificationContext";
import { notificationApi } from "../../../lib/notifications/api";
import { NotificationItem } from "../../../lib/notifications/types";
import {
  NotificationCategoryBadge,
  NotificationSoundToggleButton,
  formatRelativeNotificationTime,
  formatFullNotificationTime,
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
  const dropdownRef = React.useRef<HTMLDivElement>(null);
  const hasLoadedOnceRef = React.useRef(false);

  const isOnNotificationsPage =
    pathname === "/admin/notifications" || pathname.startsWith("/admin/notifications/");

  // Load latest 8 notifications when dropdown opens or updates arrive while open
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

  // Handle outside click & Escape key
  React.useEffect(() => {
    if (!isOpen) return;

    const handleOutsideClick = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setIsOpen(false);
      }
    };

    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  const handleItemClick = (item: NotificationItem) => {
    setIsOpen(false);

    if (!item.isRead) {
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
    }

    openNotificationDetail(item);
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

  const badgeText = unreadCount > 99 ? "99+" : String(unreadCount);

  return (
    <div className="relative" ref={dropdownRef}>
      {/* Bell Trigger Button */}
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        className={`relative p-2 rounded-lg transition-colors outline-none cursor-pointer ${
          isOpen || isOnNotificationsPage
            ? "text-blue-600 bg-blue-50"
            : "text-slate-500 hover:text-slate-800 hover:bg-slate-100"
        }`}
        aria-label={`Notifications (${unreadCount} unread)`}
        aria-haspopup="true"
        aria-expanded={isOpen}
        title="Notifications & alert settings"
      >
        <Bell className="h-5 w-5 stroke-[1.8]" aria-hidden="true" />
        {unreadCount > 0 && (
          <span
            className="absolute top-0.5 right-0.5 inline-flex items-center justify-center min-w-3.5 h-3.5 px-1 text-[9px] leading-none font-bold tabular-nums text-white bg-rose-600 rounded-full ring-2 ring-white shadow-xs animate-in zoom-in-75 duration-150"
            aria-hidden="true"
          >
            {badgeText}
          </span>
        )}
      </button>

      {/* Floating Dropdown Panel */}
      {isOpen && (
        <>
          {/* Mobile Backdrop for full-width notification panel */}
          <div
            className="fixed inset-0 top-14 z-40 bg-slate-900/30 backdrop-blur-2xs md:hidden animate-in fade-in duration-150"
            onClick={() => setIsOpen(false)}
          />

          <div className="fixed inset-x-0 top-14 md:inset-x-auto md:absolute md:right-0 md:top-full md:mt-2 w-full md:w-[420px] bg-white border-b md:border rounded-b-xl md:rounded-2xl shadow-2xl md:shadow-xl border-slate-200/90 z-50 overflow-hidden flex flex-col max-h-[calc(100vh-3.5rem-4.5rem)] md:max-h-none animate-in fade-in slide-in-from-top-1 md:zoom-in-95 duration-150">
            {/* Header */}
            <div className="flex items-center justify-between gap-2 px-4 py-3 bg-slate-50/90 border-b border-slate-100 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <h3 className="text-sm font-bold text-slate-900 whitespace-nowrap">Notifications</h3>
              {unreadCount > 0 && (
                <span className="text-[11px] font-semibold text-blue-700 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded-full whitespace-nowrap shrink-0">
                  {unreadCount} new
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={handleMarkAllRead}
                  disabled={isMarkingAll}
                  className="text-xs font-medium text-slate-600 hover:text-blue-600 hover:bg-blue-50/70 px-2 py-1 rounded-lg flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
                  title="Mark all notifications as read"
                >
                  <CheckCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="hidden sm:inline">Mark read</span>
                </button>
              )}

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
            </div>
          </div>

            {/* Body: Recent List */}
            <div className="flex-1 min-h-0 overflow-y-auto md:max-h-[29rem] divide-y divide-slate-100 thin-scrollbar">
            {isLoading ? (
              <div className="flex flex-col items-center justify-center p-8 text-slate-400 gap-2">
                <Loader2 className="h-5 w-5 animate-spin text-blue-600" />
                <span className="text-xs">Loading notifications...</span>
              </div>
            ) : items.length === 0 ? (
              <div className="p-8 text-center">
                <div className="w-10 h-10 rounded-full bg-slate-100 text-slate-400 flex items-center justify-center mx-auto mb-2.5">
                  <Bell className="h-5 w-5" aria-hidden="true" />
                </div>
                <p className="text-xs font-semibold text-slate-700">All caught up</p>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  New bookings, security alerts, and updates will appear here.
                </p>
              </div>
            ) : (
              items.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleItemClick(item)}
                  className={`w-full text-left px-4 py-3 transition-colors cursor-pointer block hover:bg-slate-50 ${
                    !item.isRead ? "bg-blue-50/35" : ""
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <div className="flex items-center gap-1.5">
                        {!item.isRead && (
                          <span className="w-1.5 h-1.5 rounded-full bg-blue-600 shrink-0" />
                        )}
                        <NotificationCategoryBadge category={item.category} compact />
                      </div>
                      <span
                        className="text-[11px] text-slate-400 shrink-0"
                        title={formatFullNotificationTime(item.createdAt)}
                      >
                        {formatRelativeNotificationTime(item.createdAt)}
                      </span>
                    </div>

                    <p
                      className={`text-xs truncate ${
                        !item.isRead ? "font-semibold text-slate-900" : "font-medium text-slate-700"
                      }`}
                    >
                      {item.title}
                    </p>
                    <p className="text-[11px] text-slate-500 line-clamp-2 mt-0.5 leading-snug">
                      {item.body}
                    </p>
                  </div>
                </button>
              ))
            )}
          </div>

            {/* Footer: View All */}
            <div className="p-2.5 bg-slate-50/90 border-t border-slate-100 text-center shrink-0">
              <Link
                href="/admin/notifications"
                onClick={() => setIsOpen(false)}
                className="inline-flex items-center justify-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700 py-1.5 px-3 rounded-lg hover:bg-blue-50 transition-colors w-full"
              >
                <span>View all notifications</span>
                <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
