"use client";

import * as React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Bell,
  Sliders,
  Smartphone,
  CheckCheck,
  Check,
  Loader2,
  Trash2,
  Share,
  AlertCircle,
  RefreshCw,
  Lock,
  Inbox,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { notificationApi, ApiError } from "../../../../lib/notifications/api";
import { fetchApi } from "../../../../lib/api-client";
import {
  NotificationItem,
  NotificationCategory,
  NotificationPreference,
  PushSubscriptionItem,
  getInboxCategoryFilterOptions,
} from "../../../../lib/notifications/types";
import {
  detectPushEnvironment,
  urlBase64ToUint8Array,
  buildDefaultDeviceLabel,
  getPushSubscriptionKeys,
  PushEnvironmentStatus,
} from "../../../../lib/notifications/push-utils";
import { useNotifications } from "../../../../components/admin/notifications/NotificationContext";
import { AdminPageHeader } from "../../../../components/admin/AdminPageHeader";
import { Alert } from "../../../../components/ui/Alert";
import { Button } from "../../../../components/ui/Button";
import { Select } from "../../../../components/ui/Select";
import {
  NotificationCategoryBadge,
  NotificationSoundToggleButton,
  formatRelativeNotificationTime,
  formatFullNotificationTime,
} from "../../../../components/admin/notifications/notification-presentation";

type TabKey = "inbox" | "settings";

function resolveTabFromQuery(tabParam: string | null): TabKey {
  if (tabParam === "settings" || tabParam === "preferences" || tabParam === "devices") {
    return "settings";
  }
  return "inbox";
}

function normalizePreferences(items: NotificationPreference[]): NotificationPreference[] {
  return items.map((p) =>
    p.category === "SYSTEM"
      ? { ...p, inAppEnabled: true, pushEnabled: true }
      : p,
  );
}

function getPreferenceMeta(category: NotificationCategory) {
  switch (category) {
    case "APPOINTMENT":
      return {
        label: "Appointment Activity",
        description: "Bookings, cancellations & check-ins.",
      };
    case "SECURITY":
      return {
        label: "Security Alerts",
        description: "Account locks & role changes.",
      };
    case "SYSTEM":
    default:
      return {
        label: "System & Backup",
        description: "Backup & verification alerts.",
      };
  }
}

function getDeviceStatusBadge(status: PushSubscriptionItem["status"]) {
  if (status === "ACTIVE") {
    return "text-emerald-700 bg-emerald-50 border-emerald-200";
  }
  if (status === "EXPIRED") {
    return "text-amber-700 bg-amber-50 border-amber-200";
  }
  return "text-slate-600 bg-slate-100 border-slate-200";
}

function NotificationCenterContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const {
    unreadCount,
    listRefreshTick,
    refreshUnreadCount,
    decrementUnreadCount,
    clearUnreadCount,
    openNotificationDetail,
  } = useNotifications();

  const tabParam = searchParams.get("tab");
  const activeTab: TabKey = resolveTabFromQuery(tabParam);
  const [userRole, setUserRole] = React.useState<string | null>(null);

  const handleTabChange = (nextTab: TabKey) => {
    const targetUrl =
      nextTab === "settings" ? "/admin/notifications?tab=settings" : "/admin/notifications";
    router.replace(targetUrl, { scroll: false });
  };

  React.useEffect(() => {
    let mounted = true;
    fetchApi<{ user?: { role?: string } }>("/api/auth/me")
      .then((data) => {
        if (mounted && data?.user?.role) {
          setUserRole(data.user.role);
        }
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  const inboxCategoryOptions = React.useMemo(
    () => getInboxCategoryFilterOptions(userRole),
    [userRole],
  );

  // ---------------------------------------------------------------------------
  // TAB 1: INBOX STATE
  // ---------------------------------------------------------------------------
  const [notifications, setNotifications] = React.useState<NotificationItem[]>([]);
  const [nextCursor, setNextCursor] = React.useState<string | null>(null);
  const [currentCursor, setCurrentCursor] = React.useState<string | undefined>(
    undefined,
  );
  const [cursorStack, setCursorStack] = React.useState<
    Array<string | undefined>
  >([]);
  const [hasMore, setHasMore] = React.useState(false);
  const [isInboxLoading, setIsInboxLoading] = React.useState(true);
  const [isPageLoading, setIsPageLoading] = React.useState(false);
  const [isRefreshingInbox, setIsRefreshingInbox] = React.useState(false);
  const [inboxError, setInboxError] = React.useState<string | null>(null);
  const [unreadOnlyFilter, setUnreadOnlyFilter] = React.useState(false);
  const [categoryFilter, setCategoryFilter] = React.useState<string>("ALL");
  const inboxReqSeqRef = React.useRef(0);
  const lastAppliedRefreshTickRef = React.useRef(listRefreshTick);

  const loadInbox = React.useCallback(
    async (
      reset = true,
      isManualRefresh = false,
      cursorOverride?: string,
      usePageSpinner = false,
    ): Promise<boolean> => {
      const seq = ++inboxReqSeqRef.current;
      try {
        setInboxError(null);
        if (usePageSpinner) {
          setIsPageLoading(true);
        } else if (reset) {
          if (isManualRefresh) {
            setIsRefreshingInbox(true);
          } else {
            setIsInboxLoading(true);
          }
        } else {
          setIsPageLoading(true);
        }

        const effectiveCategory =
          categoryFilter === "SYSTEM" && userRole !== "SUPER_ADMIN"
            ? "ALL"
            : categoryFilter;

        const params = {
          limit: 10,
          cursor: reset ? undefined : nextCursor || undefined,
          unreadOnly: unreadOnlyFilter || undefined,
          category:
            effectiveCategory !== "ALL"
              ? (effectiveCategory as NotificationCategory)
              : undefined,
        };
        if (cursorOverride !== undefined) {
          params.cursor = cursorOverride;
        }

        const res = await notificationApi.listNotifications(params);
        if (seq !== inboxReqSeqRef.current) {
          return false;
        }

        setNotifications(res.items);
        setNextCursor(res.nextCursor);
        setHasMore(res.hasMore);
        return true;
      } catch (err: unknown) {
        if (seq === inboxReqSeqRef.current) {
          setInboxError(
            err instanceof ApiError
              ? err.message
              : "Failed to load notifications. Please try refreshing.",
          );
        }
        return false;
      } finally {
        if (seq === inboxReqSeqRef.current) {
          setIsInboxLoading(false);
          setIsRefreshingInbox(false);
          setIsPageLoading(false);
        }
      }
    },
    [nextCursor, unreadOnlyFilter, categoryFilter, userRole],
  );

  React.useEffect(() => {
    if (activeTab !== "inbox") return;
    let active = true;
    void Promise.resolve().then(() => {
      if (active) {
        setCursorStack([]);
        setCurrentCursor(undefined);
        void loadInbox(true);
      }
    });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, unreadOnlyFilter, categoryFilter]);

  // Silently sync Page 1 when realtime notifications arrive while viewing Inbox
  React.useEffect(() => {
    if (listRefreshTick === lastAppliedRefreshTickRef.current) return;
    lastAppliedRefreshTickRef.current = listRefreshTick;
    if (activeTab !== "inbox" || cursorStack.length > 0) return;
    let active = true;
    void Promise.resolve().then(() => {
      if (active) {
        void loadInbox(true, true);
      }
    });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listRefreshTick, activeTab, cursorStack.length]);

  const handleMarkOneRead = async (item: NotificationItem) => {
    if (item.isRead) return;

    setNotifications((prev) =>
      prev.map((n) =>
        n.id === item.id
          ? { ...n, isRead: true, readAt: new Date().toISOString() }
          : n,
      ),
    );
    decrementUnreadCount(1);

    try {
      await notificationApi.markNotificationRead(item.notificationId);
    } catch {
      refreshUnreadCount();
    }
  };

  const handleMarkAllRead = async () => {
    try {
      const cat = categoryFilter !== "ALL" ? categoryFilter : undefined;
      await notificationApi.markAllNotificationsRead(cat);
      if (!cat) {
        clearUnreadCount();
      } else {
        refreshUnreadCount();
      }
      setNotifications((prev) =>
        prev.map((n) =>
          cat && n.category !== cat
            ? n
            : { ...n, isRead: true, readAt: new Date().toISOString() },
        ),
      );
    } catch {
      refreshUnreadCount();
    }
  };

  const handleNotificationClick = (item: NotificationItem) => {
    if (!item.isRead) {
      handleMarkOneRead(item);
    }
    openNotificationDetail(item);
  };

  // ---------------------------------------------------------------------------
  // TAB 2: SETTINGS STATE (CHANNEL PREFERENCES + PUSH DEVICES)
  // ---------------------------------------------------------------------------
  const [preferences, setPreferences] = React.useState<NotificationPreference[]>([]);
  const [savedPreferences, setSavedPreferences] = React.useState<NotificationPreference[]>([]);
  const [isPrefsLoading, setIsPrefsLoading] = React.useState(false);
  const [isSavingPrefs, setIsSavingPrefs] = React.useState(false);
  const [prefFeedback, setPrefFeedback] = React.useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  const [subscriptions, setSubscriptions] = React.useState<PushSubscriptionItem[]>([]);
  const [isDevicesLoading, setIsDevicesLoading] = React.useState(false);
  const [vapidEnabled, setVapidEnabled] = React.useState<boolean | null>(null);
  const [vapidPublicKey, setVapidPublicKey] = React.useState<string | null>(null);
  const [pushEnvStatus, setPushEnvStatus] = React.useState<PushEnvironmentStatus>("ready");
  const [currentEndpoint, setCurrentEndpoint] = React.useState<string | null>(null);
  const [deviceLabelInput, setDeviceLabelInput] = React.useState("");
  const [isRegisteringDevice, setIsRegisteringDevice] = React.useState(false);
  const [hasConflict, setHasConflict] = React.useState(false);
  const [isResettingPush, setIsResettingPush] = React.useState(false);
  const [revokingDeviceId, setRevokingDeviceId] = React.useState<string | null>(null);
  const [deviceFeedback, setDeviceFeedback] = React.useState<{
    type: "success" | "error" | "warning";
    message: string;
  } | null>(null);

  const loadPreferences = React.useCallback(async () => {
    try {
      setIsPrefsLoading(true);
      setPrefFeedback(null);
      const res = await notificationApi.getNotificationPreferences();
      const normalized = normalizePreferences(res.preferences);
      setPreferences(normalized);
      setSavedPreferences(normalized);
    } catch (err: unknown) {
      const msg = err instanceof ApiError ? err.message : "Failed to load preferences";
      setPrefFeedback({ type: "error", message: msg });
    } finally {
      setIsPrefsLoading(false);
    }
  }, []);

  const loadDevicesAndStatus = React.useCallback(async () => {
    try {
      setIsDevicesLoading(true);
      setDeviceFeedback(null);

      const env = detectPushEnvironment();
      setPushEnvStatus(env);
      setDeviceLabelInput(buildDefaultDeviceLabel());

      const [vapidRes, subsRes] = await Promise.all([
        notificationApi.getVapidPublicKey(),
        notificationApi.listPushSubscriptions(),
      ]);
      setVapidEnabled(vapidRes.enabled);
      setVapidPublicKey(vapidRes.publicKey);
      let resolvedSubscriptions = subsRes.subscriptions;

      // Passive view only resyncs ACTIVE self subscription and preserves custom deviceLabel
      if ("serviceWorker" in navigator && env === "ready") {
        try {
          const reg = await navigator.serviceWorker.getRegistration();
          if (reg) {
            const sub = await reg.pushManager.getSubscription();
            if (sub) {
              setCurrentEndpoint(sub.endpoint);
              const existingActive = resolvedSubscriptions.find(
                (s) => s.endpoint === sub.endpoint && s.status === "ACTIVE",
              );
              if (
                existingActive &&
                typeof Notification !== "undefined" &&
                Notification.permission === "granted"
              ) {
                if (existingActive.deviceLabel) {
                  setDeviceLabelInput(existingActive.deviceLabel);
                }
                const subKeys = getPushSubscriptionKeys(sub);
                if (subKeys) {
                  try {
                    await notificationApi.registerPushSubscription({
                      endpoint: sub.endpoint,
                      keys: {
                        p256dh: subKeys.p256dh,
                        auth: subKeys.auth,
                      },
                      userAgent: navigator.userAgent,
                    });
                    const refreshed = await notificationApi.listPushSubscriptions();
                    resolvedSubscriptions = refreshed.subscriptions;
                  } catch {
                    // Silently ignore background resync failures
                  }
                }
              }
            } else {
              setCurrentEndpoint(null);
            }
          }
        } catch {
          // ignore
        }
      }

      setSubscriptions(resolvedSubscriptions);
    } catch (err: unknown) {
      const msg = err instanceof ApiError ? err.message : "Failed to load device subscriptions";
      setDeviceFeedback({ type: "error", message: msg });
    } finally {
      setIsDevicesLoading(false);
    }
  }, []);

  React.useEffect(() => {
    if (activeTab !== "settings") return;
    let active = true;
    void Promise.resolve().then(() => {
      if (active) {
        void loadPreferences();
        void loadDevicesAndStatus();
      }
    });
    return () => {
      active = false;
    };
  }, [activeTab, loadPreferences, loadDevicesAndStatus]);

  const handleTogglePref = (
    category: NotificationCategory,
    channel: "inAppEnabled" | "pushEnabled",
  ) => {
    setPreferences((prev) =>
      prev.map((p) =>
        p.category === category ? { ...p, [channel]: !p[channel] } : p,
      ),
    );
  };

  const hasUnsavedPrefs = React.useMemo(() => {
    if (preferences.length !== savedPreferences.length) return false;
    return preferences.some((pref, index) => {
      const saved = savedPreferences[index];
      return (
        !saved ||
        saved.category !== pref.category ||
        saved.inAppEnabled !== pref.inAppEnabled ||
        saved.pushEnabled !== pref.pushEnabled
      );
    });
  }, [preferences, savedPreferences]);

  const handleSavePreferences = async () => {
    try {
      setIsSavingPrefs(true);
      setPrefFeedback(null);
      const res = await notificationApi.updateNotificationPreferences(preferences);
      const normalized = normalizePreferences(res.preferences);
      setPreferences(normalized);
      setSavedPreferences(normalized);
      setPrefFeedback({
        type: "success",
        message: "Notification preferences updated successfully.",
      });
    } catch (err: unknown) {
      const msg =
        err instanceof ApiError
          ? err.message
          : "Failed to update notification preferences.";
      setPrefFeedback({ type: "error", message: msg });
    } finally {
      setIsSavingPrefs(false);
    }
  };

  const handleEnablePush = async () => {
    if (!vapidPublicKey) {
      setDeviceFeedback({
        type: "error",
        message: "VAPID public key is not available from server.",
      });
      return;
    }

    try {
      setIsRegisteringDevice(true);
      setDeviceFeedback(null);
      setHasConflict(false);

      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setPushEnvStatus("permission_denied");
        setDeviceFeedback({
          type: "warning",
          message:
            "Notification permission was denied. Please allow notifications in your browser settings to continue.",
        });
        return;
      }

      const reg = await navigator.serviceWorker.register("/sw.js", {
        scope: "/",
      });
      await navigator.serviceWorker.ready;

      const appServerKey = urlBase64ToUint8Array(vapidPublicKey);
      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: appServerKey as unknown as BufferSource,
        });
      }

      const rawJson = sub.toJSON();
      if (!sub.endpoint || !rawJson.keys?.p256dh || !rawJson.keys?.auth) {
        throw new Error("Failed to extract encryption keys from browser subscription.");
      }

      await notificationApi.registerPushSubscription({
        endpoint: sub.endpoint,
        keys: {
          p256dh: rawJson.keys.p256dh,
          auth: rawJson.keys.auth,
        },
        deviceLabel: deviceLabelInput.trim() || buildDefaultDeviceLabel(),
      });

      setCurrentEndpoint(sub.endpoint);
      setHasConflict(false);
      setDeviceFeedback({
        type: "success",
        message: "Push notifications successfully enabled on this device!",
      });

      const subsRes = await notificationApi.listPushSubscriptions();
      setSubscriptions(subsRes.subscriptions);
    } catch (err: unknown) {
      if (err instanceof ApiError && err.status === 409) {
        setHasConflict(true);
        setDeviceFeedback({
          type: "warning",
          message:
            "Conflict: This browser push endpoint is currently registered to another administrator account. You can safely reset push on this browser below to generate a fresh subscription for your account.",
        });
      } else {
        const msg = err instanceof Error ? err.message : "Failed to enable push notifications.";
        setDeviceFeedback({ type: "error", message: msg });
      }
    } finally {
      setIsRegisteringDevice(false);
    }
  };

  const handleResetBrowserPush = async () => {
    if (!vapidPublicKey) {
      setDeviceFeedback({
        type: "error",
        message: "VAPID public key is not available from server.",
      });
      return;
    }

    try {
      setIsResettingPush(true);
      setDeviceFeedback(null);

      if (!("serviceWorker" in navigator)) {
        throw new Error("Service Worker is not supported in this browser.");
      }

      const reg = await navigator.serviceWorker.ready;
      const currentSub = await reg.pushManager.getSubscription();
      if (currentSub) {
        await currentSub.unsubscribe();
      }

      const appServerKey = urlBase64ToUint8Array(vapidPublicKey);
      const newSub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: appServerKey as unknown as BufferSource,
      });

      const rawJson = newSub.toJSON();
      if (!newSub.endpoint || !rawJson.keys?.p256dh || !rawJson.keys?.auth) {
        throw new Error("Failed to extract encryption keys from fresh browser subscription.");
      }

      await notificationApi.registerPushSubscription({
        endpoint: newSub.endpoint,
        keys: {
          p256dh: rawJson.keys.p256dh,
          auth: rawJson.keys.auth,
        },
        deviceLabel: deviceLabelInput.trim() || buildDefaultDeviceLabel(),
      });

      setCurrentEndpoint(newSub.endpoint);
      setHasConflict(false);
      setDeviceFeedback({
        type: "success",
        message: "Push notifications successfully reset and registered for your account on this browser!",
      });

      const subsRes = await notificationApi.listPushSubscriptions();
      setSubscriptions(subsRes.subscriptions);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to reset push subscription on this browser.";
      setDeviceFeedback({ type: "error", message: msg });
    } finally {
      setIsResettingPush(false);
    }
  };

  const handleRevokeDevice = async (subItem: PushSubscriptionItem) => {
    try {
      setRevokingDeviceId(subItem.id);
      setDeviceFeedback(null);
      await notificationApi.revokePushSubscription(subItem.id);

      if (currentEndpoint === subItem.endpoint && "serviceWorker" in navigator) {
        try {
          const reg = await navigator.serviceWorker.getRegistration();
          const sub = await reg?.pushManager.getSubscription();
          if (sub) {
            await sub.unsubscribe();
          }
          setCurrentEndpoint(null);
        } catch {
          // ignore
        }
      }

      setDeviceFeedback({
        type: "success",
        message: `Device "${subItem.deviceLabel || "Push Device"}" has been removed.`,
      });

      const subsRes = await notificationApi.listPushSubscriptions();
      setSubscriptions(subsRes.subscriptions);
    } catch (err: unknown) {
      const msg = err instanceof ApiError ? err.message : "Failed to remove device.";
      setDeviceFeedback({ type: "error", message: msg });
    } finally {
      setRevokingDeviceId(null);
    }
  };

  const isCurrentDeviceRegistered =
    Boolean(currentEndpoint) &&
    subscriptions.some((s) => s.endpoint === currentEndpoint && s.status === "ACTIVE");

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <AdminPageHeader title="Notifications">
        {activeTab === "inbox" && (
          <>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => {
                refreshUnreadCount();
                setCursorStack([]);
                setCurrentCursor(undefined);
                loadInbox(true, true);
              }}
              disabled={isInboxLoading || isRefreshingInbox || isPageLoading}
            >
              <RefreshCw
                className={`h-3.5 w-3.5 mr-1.5 ${isRefreshingInbox ? "animate-spin" : ""}`}
                aria-hidden="true"
              />
              <span>Refresh</span>
            </Button>

            {unreadCount > 0 && (
              <Button
                type="button"
                variant="primary"
                size="sm"
                onClick={handleMarkAllRead}
              >
                <CheckCheck className="h-3.5 w-3.5 mr-1.5" aria-hidden="true" />
                <span>Mark all read</span>
              </Button>
            )}
          </>
        )}
      </AdminPageHeader>

      {/* Segmented Navigation Tabs (2 unified tabs: Inbox & Notification Settings) */}
      <div className="border-b border-slate-200/80 pb-3">
        <div
          className="inline-flex items-center gap-1 rounded-xl bg-slate-100/90 p-1 border border-slate-200/70"
          role="tablist"
          aria-label="Notification Center Sections"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "inbox"}
            onClick={() => handleTabChange("inbox")}
            className={`px-3.5 py-2 rounded-lg font-semibold text-xs sm:text-sm flex items-center gap-2 transition-all cursor-pointer ${
              activeTab === "inbox"
                ? "bg-white text-slate-900 shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <Inbox className="h-4 w-4 text-blue-600" aria-hidden="true" />
            <span>Inbox</span>
            {unreadCount > 0 && (
              <span className="text-[11px] font-bold text-white bg-blue-600 px-1.5 py-0.5 rounded-full leading-none">
                {unreadCount > 99 ? "99+" : unreadCount}
              </span>
            )}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "settings"}
            onClick={() => handleTabChange("settings")}
            className={`px-3.5 py-2 rounded-lg font-semibold text-xs sm:text-sm flex items-center gap-2 transition-all cursor-pointer ${
              activeTab === "settings"
                ? "bg-white text-slate-900 shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <Sliders className="h-4 w-4 text-blue-600" aria-hidden="true" />
            <span className="sm:hidden">Settings</span>
            <span className="hidden sm:inline">Notification Settings</span>
          </button>
        </div>
      </div>

      {/* =================================================================== */}
      {/* TAB 1: INBOX                                                        */}
      {/* =================================================================== */}
      {activeTab === "inbox" && (
        <div className="space-y-4">
          {inboxError && (
            <Alert
              type="error"
              message={inboxError}
              onClose={() => setInboxError(null)}
            />
          )}

          {/* Inbox Filter Toolbar */}
          <div className="bg-white p-3.5 sm:p-4 rounded-2xl flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
            <div className="inline-flex items-center gap-1.5 bg-slate-100/80 p-1 rounded-xl self-start">
              <button
                type="button"
                onClick={() => {
                  setUnreadOnlyFilter(false);
                  setCursorStack([]);
                  setCurrentCursor(undefined);
                }}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
                  !unreadOnlyFilter
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                All
              </button>
              <button
                type="button"
                onClick={() => {
                  setUnreadOnlyFilter(true);
                  setCursorStack([]);
                  setCurrentCursor(undefined);
                }}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-all cursor-pointer inline-flex items-center gap-1.5 ${
                  unreadOnlyFilter
                    ? "bg-blue-600 text-white shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <span>Unread Only</span>
                {unreadCount > 0 && (
                  <span
                    className={`text-[10px] px-1.5 py-0.5 rounded-full leading-none font-bold ${
                      unreadOnlyFilter
                        ? "bg-white/20 text-white"
                        : "bg-blue-100 text-blue-700"
                    }`}
                  >
                    {unreadCount > 99 ? "99+" : unreadCount}
                  </span>
                )}
              </button>
            </div>

            <div className="w-full sm:w-60">
              <Select
                id="notification-category-filter"
                value={
                  categoryFilter === "SYSTEM" && userRole !== "SUPER_ADMIN"
                    ? "ALL"
                    : categoryFilter
                }
                onValueChange={(val) => {
                  setCategoryFilter(val);
                  setCursorStack([]);
                  setCurrentCursor(undefined);
                }}
                options={inboxCategoryOptions}
                className="shadow-none"
              />
            </div>
          </div>

          {/* Notifications List */}
          <div className="bg-white rounded-2xl overflow-hidden divide-y divide-slate-100">
            {isInboxLoading ? (
              <div className="divide-y divide-slate-100" aria-label="Loading notifications">
                {[0, 1, 2, 3].map((idx) => (
                  <div key={idx} className="p-4 sm:p-5 animate-pulse">
                    <div className="space-y-2.5 py-0.5">
                      <div className="flex items-center gap-2">
                        <div className="h-4 w-20 rounded-full bg-slate-100" />
                        <div className="h-3 w-12 rounded bg-slate-100" />
                      </div>
                      <div className="h-4 w-2/3 rounded bg-slate-100" />
                      <div className="h-3 w-full max-w-lg rounded bg-slate-100" />
                    </div>
                  </div>
                ))}
              </div>
            ) : notifications.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-14 px-6 text-center">
                <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mb-3">
                  <Bell className="h-6 w-6" aria-hidden="true" />
                </div>
                <p className="text-sm font-bold text-slate-800">No notifications found</p>
                <p className="text-xs text-slate-500 mt-1 max-w-sm">
                  {unreadOnlyFilter
                    ? "You are completely caught up with unread notifications."
                    : "There are no notifications matching the selected filter."}
                </p>
                {(unreadOnlyFilter || categoryFilter !== "ALL") && (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    className="mt-4"
                    onClick={() => {
                      setUnreadOnlyFilter(false);
                      setCategoryFilter("ALL");
                      setCursorStack([]);
                      setCurrentCursor(undefined);
                    }}
                  >
                    Reset filters
                  </Button>
                )}
              </div>
            ) : (
              notifications.map((item) => (
                <div
                  key={item.id}
                  className={`px-3.5 py-2.5 sm:px-4 sm:py-3 border-l-[3px] transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 hover:bg-slate-50/80 ${
                    !item.isRead
                      ? "border-l-blue-600 bg-blue-50/25"
                      : "border-l-transparent bg-white"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => handleNotificationClick(item)}
                    className="flex-1 min-w-0 text-left cursor-pointer group"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5 mb-0.5">
                        {!item.isRead && (
                          <span className="w-1.5 h-1.5 rounded-full bg-blue-600 shrink-0" />
                        )}
                        <NotificationCategoryBadge category={item.category} compact />
                        <span
                          className="text-[11px] text-slate-400"
                          title={formatFullNotificationTime(item.createdAt)}
                        >
                          {formatRelativeNotificationTime(item.createdAt)}
                        </span>
                      </div>

                      <h3
                        className={`text-xs sm:text-[13px] truncate group-hover:text-blue-600 transition-colors ${
                          !item.isRead ? "font-bold text-slate-900" : "font-semibold text-slate-800"
                        }`}
                      >
                        {item.title}
                      </h3>
                      <p className="text-[11px] sm:text-xs text-slate-600 mt-0.5 leading-snug line-clamp-1">
                        {item.body}
                      </p>
                    </div>
                  </button>

                  {!item.isRead && (
                    <div className="flex items-center gap-1.5 self-end sm:self-center shrink-0">
                      <button
                        type="button"
                        onClick={() => handleMarkOneRead(item)}
                        className="px-2 py-1 text-[11px] font-semibold text-slate-700 hover:text-blue-600 bg-white border border-slate-200 hover:border-blue-300 rounded-lg transition-colors cursor-pointer"
                        title="Mark as read"
                      >
                        Mark read
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>

          {/* Keyset Cursor Pagination (Previous / Next) */}
          {!isInboxLoading && notifications.length > 0 && (
            <div className="flex items-center justify-between pt-1">
              <span className="text-xs text-slate-500">
                Showing {notifications.length} notification(s) • Page{" "}
                {cursorStack.length + 1}
              </span>
              {(cursorStack.length > 0 || (hasMore && nextCursor)) && (
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={cursorStack.length === 0 || isPageLoading}
                    onClick={async () => {
                      const prevStack = [...cursorStack];
                      const prevCursor = prevStack.pop();
                      const ok =
                        prevCursor === undefined
                          ? await loadInbox(true, false, undefined, true)
                          : await loadInbox(false, false, prevCursor, true);
                      if (ok) {
                        setCursorStack(prevStack);
                        setCurrentCursor(prevCursor);
                      }
                    }}
                  >
                    <ChevronLeft className="h-3.5 w-3.5 mr-1" aria-hidden="true" />
                    <span>Previous</span>
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={!hasMore || !nextCursor || isPageLoading}
                    onClick={async () => {
                      if (!nextCursor) return;
                      const targetCursor = nextCursor;
                      const prevCurrent = currentCursor;
                      const ok = await loadInbox(false, false, undefined, true);
                      if (ok) {
                        setCursorStack((prev) => [...prev, prevCurrent]);
                        setCurrentCursor(targetCursor);
                      }
                    }}
                  >
                    <span>Next</span>
                    <ChevronRight className="h-3.5 w-3.5 ml-1" aria-hidden="true" />
                  </Button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 2: NOTIFICATION SETTINGS (PREFERENCES + PUSH DEVICES)           */}
      {/* =================================================================== */}
      {activeTab === "settings" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6 items-start">
          {/* LEFT COLUMN: Channel Preferences & Sound Alert Toggle */}
          <div className="lg:col-span-7 space-y-3 sm:space-y-4">
            {prefFeedback && (
              <Alert
                type={prefFeedback.type}
                message={prefFeedback.message}
                onClose={() => setPrefFeedback(null)}
              />
            )}

            <section className="bg-white rounded-2xl overflow-hidden">
              <div className="px-4 py-3 sm:px-5 sm:py-3.5 border-b border-slate-100 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <h2 className="text-sm sm:text-base font-bold text-slate-900 truncate">
                    Notification Channels
                  </h2>
                  {hasUnsavedPrefs && (
                    <span className="text-[10px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full shrink-0">
                      Unsaved
                    </span>
                  )}
                </div>
                <NotificationSoundToggleButton compact />
              </div>

              <div className="px-4 sm:px-5 divide-y divide-slate-100">
                {isPrefsLoading ? (
                  <div className="flex items-center justify-center py-8 text-slate-400 gap-2">
                    <Loader2 className="h-5 w-5 animate-spin text-blue-600" />
                    <span className="text-xs">Loading preferences...</span>
                  </div>
                ) : preferences.length === 0 ? (
                  <div className="py-6 text-center text-xs text-slate-500">
                    No configurable notification categories available.
                  </div>
                ) : (
                  preferences.map((pref) => {
                    const meta = getPreferenceMeta(pref.category);
                    const isLockedCategory = pref.category === "SYSTEM";
                    const inAppChecked = isLockedCategory ? true : pref.inAppEnabled;
                    const pushChecked = isLockedCategory ? true : pref.pushEnabled;

                    return (
                      <div
                        key={pref.category}
                        className="py-3 sm:py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-4"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <h3 className="text-xs sm:text-sm font-bold text-slate-900">
                              {meta.label}
                            </h3>
                            {isLockedCategory && (
                              <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded-full">
                                <Lock className="h-2.5 w-2.5" aria-hidden="true" />
                                <span>Required</span>
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] sm:text-xs text-slate-500 mt-0.5">
                            {meta.description}
                          </p>
                        </div>

                        <div className="flex items-center gap-5 shrink-0">
                          {/* In-App Toggle */}
                          <label
                            className={`flex items-center gap-2 select-none ${
                              isLockedCategory ? "cursor-not-allowed opacity-70" : "cursor-pointer"
                            }`}
                          >
                            <input
                              type="checkbox"
                              role="switch"
                              aria-checked={inAppChecked}
                              checked={inAppChecked}
                              disabled={isLockedCategory}
                              onChange={() =>
                                !isLockedCategory && handleTogglePref(pref.category, "inAppEnabled")
                              }
                              className="sr-only"
                            />
                            <div
                              className={`w-8 h-4.5 sm:w-9 sm:h-5 rounded-full transition-colors relative ${
                                inAppChecked ? "bg-blue-600" : "bg-slate-300"
                              }`}
                            >
                              <span
                                className={`absolute top-0.5 left-0.5 w-3.5 h-3.5 sm:w-4 sm:h-4 rounded-full bg-white shadow-2xs transition-transform ${
                                  inAppChecked ? "translate-x-3.5 sm:translate-x-4" : "translate-x-0"
                                }`}
                              />
                            </div>
                            <span className="text-xs font-semibold text-slate-700">In-App</span>
                          </label>

                          {/* Push Toggle */}
                          <label
                            className={`flex items-center gap-2 select-none ${
                              isLockedCategory ? "cursor-not-allowed opacity-70" : "cursor-pointer"
                            }`}
                          >
                            <input
                              type="checkbox"
                              role="switch"
                              aria-checked={pushChecked}
                              checked={pushChecked}
                              disabled={isLockedCategory}
                              onChange={() =>
                                !isLockedCategory && handleTogglePref(pref.category, "pushEnabled")
                              }
                              className="sr-only"
                            />
                            <div
                              className={`w-8 h-4.5 sm:w-9 sm:h-5 rounded-full transition-colors relative ${
                                pushChecked ? "bg-blue-600" : "bg-slate-300"
                              }`}
                            >
                              <span
                                className={`absolute top-0.5 left-0.5 w-3.5 h-3.5 sm:w-4 sm:h-4 rounded-full bg-white shadow-2xs transition-transform ${
                                  pushChecked ? "translate-x-3.5 sm:translate-x-4" : "translate-x-0"
                                }`}
                              />
                            </div>
                            <span className="text-xs font-semibold text-slate-700">Push</span>
                          </label>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              <div className="px-4 py-3 sm:px-5 bg-white border-t border-slate-100 flex justify-end">
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  onClick={handleSavePreferences}
                  isLoading={isSavingPrefs}
                  disabled={isPrefsLoading}
                >
                  {isSavingPrefs ? "Saving..." : "Save"}
                </Button>
              </div>
            </section>
          </div>

          {/* RIGHT COLUMN: This Device & Registered Push Devices */}
          <div className="lg:col-span-5 space-y-4 sm:space-y-6">
            {deviceFeedback && (
              <Alert
                type={deviceFeedback.type}
                message={deviceFeedback.message}
                onClose={() => setDeviceFeedback(null)}
              />
            )}

            {/* Card: This Device */}
            <section className="bg-white rounded-2xl p-4 sm:p-5 space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm sm:text-base font-bold text-slate-900">
                  This Device
                </h2>

                {isCurrentDeviceRegistered ? (
                  <span className="shrink-0 text-[11px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-full inline-flex items-center gap-1">
                    <Check className="h-3 w-3 stroke-[2.5]" aria-hidden="true" />
                    <span>Push Active</span>
                  </span>
                ) : (
                  <span className="shrink-0 text-[11px] font-semibold text-slate-600 bg-slate-100 border border-slate-200 px-2.5 py-0.5 rounded-full">
                    Not Linked
                  </span>
                )}
              </div>

              {vapidEnabled === false && (
                <Alert
                  type="warning"
                  title="Web Push Unavailable"
                  message="VAPID keys are not configured on the server."
                />
              )}

              {pushEnvStatus === "ios_requires_homescreen" && (
                <div
                  className="p-3.5 bg-amber-50/80 border border-amber-200 rounded-xl text-amber-950 space-y-1.5"
                  data-testid="ios-pwa-helper-banner"
                >
                  <div className="flex items-center gap-2 font-bold text-xs">
                    <Share className="h-4 w-4 text-amber-600 shrink-0" aria-hidden="true" />
                    <span>Add to Home Screen (iOS Safari)</span>
                  </div>
                  <ol className="text-xs list-decimal list-inside space-y-0.5 text-amber-900/90">
                    <li>Tap <strong>Share</strong> in Safari.</li>
                    <li>Select <strong>Add to Home Screen</strong>.</li>
                    <li>Open <strong>VIP Admin</strong> from Home Screen.</li>
                  </ol>
                </div>
              )}

              {pushEnvStatus === "permission_denied" && (
                <Alert
                  type="error"
                  title="Permission Denied"
                  message="Notifications are blocked in your browser site settings."
                />
              )}

              {pushEnvStatus === "unsupported" && (
                <Alert
                  type="warning"
                  title="Browser Not Supported"
                  message="Web Push is not supported in this browser."
                />
              )}

              {hasConflict && (
                <div className="p-3.5 bg-amber-50/90 border border-amber-200 rounded-xl text-amber-950 space-y-2">
                  <div className="flex items-center gap-2 font-bold text-xs text-amber-900">
                    <AlertCircle className="h-4 w-4 text-amber-600 shrink-0" aria-hidden="true" />
                    <span>Endpoint Used by Another Account</span>
                  </div>
                  <p className="text-xs leading-relaxed text-amber-900/90">
                    Reset push on this browser to create a dedicated subscription for your account.
                  </p>
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    className="w-full sm:w-auto bg-amber-700 hover:bg-amber-800 active:bg-amber-900"
                    onClick={handleResetBrowserPush}
                    isLoading={isResettingPush}
                  >
                    {!isResettingPush && <RefreshCw className="h-3.5 w-3.5 mr-1.5" aria-hidden="true" />}
                    <span>{isResettingPush ? "Resetting Browser Push..." : "Reset Push on This Browser"}</span>
                  </Button>
                </div>
              )}

              {pushEnvStatus === "ready" && vapidEnabled !== false && (
                <div className="space-y-3">
                  <div>
                    <label
                      htmlFor="device-label-input"
                      className="block text-[11px] font-semibold text-slate-600 mb-1"
                    >
                      Device Label
                    </label>
                    <input
                      id="device-label-input"
                      type="text"
                      value={deviceLabelInput}
                      onChange={(e) => setDeviceLabelInput(e.target.value)}
                      placeholder="e.g. Admin Laptop, Front Desk iPad"
                      maxLength={100}
                      className="w-full text-xs sm:text-sm px-3 py-2 rounded-xl border border-slate-200 bg-white text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                    />
                  </div>

                  <div className="flex justify-end">
                    <Button
                      type="button"
                      variant="primary"
                      size="sm"
                      onClick={handleEnablePush}
                      isLoading={isRegisteringDevice}
                      disabled={isDevicesLoading}
                    >
                      {!isRegisteringDevice && (
                        isCurrentDeviceRegistered ? (
                          <RefreshCw className="h-3.5 w-3.5 mr-1.5" aria-hidden="true" />
                        ) : (
                          <Smartphone className="h-3.5 w-3.5 mr-1.5" aria-hidden="true" />
                        )
                      )}
                      <span>
                        {isRegisteringDevice
                          ? (isCurrentDeviceRegistered ? "Updating..." : "Enabling...")
                          : isCurrentDeviceRegistered
                            ? "Update"
                            : "Enable Push"}
                      </span>
                    </Button>
                  </div>
                </div>
              )}
            </section>

            {/* Card: Registered Devices */}
            <section className="bg-white rounded-2xl overflow-hidden">
              <div className="px-4 py-3 sm:px-5 sm:py-3.5 border-b border-slate-100 flex items-center justify-between gap-2">
                <h2 className="text-sm sm:text-base font-bold text-slate-900">
                  Registered Devices
                </h2>
                {subscriptions.length > 0 && (
                  <span className="text-[11px] font-semibold text-slate-600 bg-slate-100 px-2 py-0.5 rounded-full">
                    {subscriptions.length}
                  </span>
                )}
              </div>

              <div className="px-4 sm:px-5 divide-y divide-slate-100">
                {isDevicesLoading ? (
                  <div className="flex items-center justify-center py-8 text-slate-400 gap-2">
                    <Loader2 className="h-5 w-5 animate-spin text-blue-600" />
                    <span className="text-xs">Loading devices...</span>
                  </div>
                ) : subscriptions.length === 0 ? (
                  <div className="py-6 text-center text-xs text-slate-500">
                    No registered devices yet.
                  </div>
                ) : (
                  subscriptions.map((subItem) => {
                    const isThisDevice = subItem.endpoint === currentEndpoint;

                    return (
                      <div
                        key={subItem.id}
                        className="py-3 flex items-center justify-between gap-2.5"
                      >
                        <div className="space-y-0.5 min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <h3 className="text-xs sm:text-sm font-bold text-slate-900 truncate">
                              {subItem.deviceLabel || "Web Push Device"}
                            </h3>

                            {isThisDevice && (
                              <span className="text-[10px] font-bold text-blue-700 bg-blue-50 border border-blue-200 px-1.5 py-0.5 rounded-full">
                                This device
                              </span>
                            )}

                            <span
                              className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-full border ${getDeviceStatusBadge(
                                subItem.status,
                              )}`}
                            >
                              {subItem.status}
                            </span>
                          </div>

                          <p className="text-[11px] text-slate-400 truncate">
                            {new Date(subItem.createdAt).toLocaleDateString()}
                            {subItem.lastDeliveredAt
                              ? ` • Push ${formatRelativeNotificationTime(subItem.lastDeliveredAt)}`
                              : ""}
                          </p>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleRevokeDevice(subItem)}
                          disabled={revokingDeviceId === subItem.id}
                          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-rose-600 hover:text-rose-700 hover:bg-rose-50 border border-rose-200/80 rounded-lg transition-colors cursor-pointer shrink-0 disabled:opacity-50"
                          title="Revoke device subscription"
                        >
                          {revokingDeviceId === subItem.id ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                          ) : (
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                          <span>Revoke</span>
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            </section>
          </div>
        </div>
      )}
    </div>
  );
}

export default function NotificationCenterPage() {
  return (
    <React.Suspense
      fallback={
        <div className="space-y-6 animate-pulse">
          <div className="h-8 w-44 bg-slate-200/70 rounded-lg" />
          <div className="h-11 w-72 bg-slate-200/60 rounded-xl" />
          <div className="h-64 bg-white rounded-2xl" />
        </div>
      }
    >
      <NotificationCenterContent />
    </React.Suspense>
  );
}
