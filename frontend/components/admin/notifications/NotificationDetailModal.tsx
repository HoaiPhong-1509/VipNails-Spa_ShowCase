"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { formatInTimeZone } from "date-fns-tz";
import {
  X,
  Calendar,
  Clock,
  Phone,
  Mail,
  Users,
  FileText,
  ShieldAlert,
  ServerCrash,
  AlertTriangle,
  Loader2,
  RefreshCw,
} from "lucide-react";
import { notificationApi, ApiError } from "../../../lib/notifications/api";
import {
  NotificationDetailResponse,
  NotificationItem,
} from "../../../lib/notifications/types";
import { useSalonTimezone } from "../SalonTimezoneContext";
import {
  getServiceDurationMinutes,
  groupServicesByCategory,
} from "../../../lib/admin/appointment-display";
import { Button } from "../../ui/Button";
import {
  NotificationCategoryBadge,
  formatFullNotificationTime,
  formatRelativeNotificationTime,
} from "./notification-presentation";

function getAppointmentStatusStyle(status: string): string {
  switch (status) {
    case "PENDING":
      return "bg-amber-50 text-amber-700";
    case "CONFIRMED":
      return "bg-blue-50 text-blue-700";
    case "CHECKED_IN":
      return "bg-purple-50 text-purple-700";
    case "COMPLETED":
      return "bg-emerald-50 text-emerald-700";
    case "CANCELLED":
      return "bg-rose-50 text-rose-700";
    case "NO_SHOW":
      return "bg-slate-100 text-slate-700";
    default:
      return "bg-slate-100 text-slate-700";
  }
}

function formatAppointmentStatus(status: string): string {
  switch (status) {
    case "PENDING":
      return "Pending";
    case "CONFIRMED":
      return "Confirmed";
    case "CHECKED_IN":
      return "Checked In";
    case "COMPLETED":
      return "Completed";
    case "CANCELLED":
      return "Cancelled";
    case "NO_SHOW":
      return "No Show";
    default:
      return status;
  }
}

function formatInTimezoneSafe(
  iso: string | null | undefined,
  timeZone: string,
  pattern: string,
): string {
  if (!iso) return "—";
  try {
    return formatInTimeZone(new Date(iso), timeZone, pattern);
  } catch {
    return iso;
  }
}

interface NotificationDetailModalProps {
  notification: NotificationItem | null;
  onClose: () => void;
}

export function NotificationDetailModal({
  notification,
  onClose,
}: NotificationDetailModalProps) {
  const { timezone: salonTimezone } = useSalonTimezone();
  const [detail, setDetail] = React.useState<NotificationDetailResponse | null>(
    null,
  );
  const [isLoading, setIsLoading] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [reloadTick, setReloadTick] = React.useState(0);

  const isMounted = React.useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );

  React.useEffect(() => {
    if (!notification) return;

    let active = true;
    const notifId = notification.notificationId;

    void Promise.resolve().then(async () => {
      if (!active) return;
      setIsLoading(true);
      setErrorMsg(null);
      setDetail(null);
      try {
        const res = await notificationApi.getNotificationDetail(notifId);
        if (active) {
          setDetail(res);
        }
      } catch (err: unknown) {
        if (active) {
          setErrorMsg(
            err instanceof ApiError
              ? err.message
              : "Could not load live notification details.",
          );
        }
      } finally {
        if (active) {
          setIsLoading(false);
        }
      }
    });

    return () => {
      active = false;
    };
  }, [notification, reloadTick]);

  React.useEffect(() => {
    if (!notification) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [notification, onClose]);

  if (!notification || !isMounted || typeof document === "undefined") {
    return null;
  }

  const activeDetail =
    detail && detail.notificationId === notification.notificationId
      ? detail
      : null;
  const resolvedItem = activeDetail ?? notification;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="notification-detail-modal-title"
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/55 backdrop-blur-xs animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-xl bg-white rounded-2xl shadow-2xl border border-slate-200/90 overflow-hidden animate-in zoom-in-95 duration-150 flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-100 bg-slate-50/70 flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 mb-1">
              <NotificationCategoryBadge category={resolvedItem.category} />
              <span
                className="text-xs text-slate-400"
                title={formatFullNotificationTime(resolvedItem.createdAt)}
              >
                {formatRelativeNotificationTime(resolvedItem.createdAt)}
              </span>
            </div>
            <h2
              id="notification-detail-modal-title"
              className="text-base font-bold text-slate-900 leading-snug"
            >
              {resolvedItem.title}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 flex items-center justify-center transition-colors cursor-pointer shrink-0"
            aria-label="Close notification details"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="p-5 sm:p-6 overflow-y-auto space-y-5 thin-scrollbar">
          {/* Base Notification Summary */}
          <div className="rounded-xl bg-slate-50 border border-slate-200/70 p-3.5 space-y-1.5">
            <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
              {resolvedItem.body}
            </p>
            <p className="text-[11px] text-slate-400">
              Event: <span className="font-mono">{resolvedItem.eventType}</span> • Received{" "}
              {formatFullNotificationTime(resolvedItem.createdAt)}
            </p>
          </div>

          {/* Loading State */}
          {isLoading && (
            <div className="flex items-center justify-center py-8 text-slate-400 gap-2">
              <Loader2 className="h-5 w-5 animate-spin text-blue-600" />
              <span className="text-xs">Loading full details...</span>
            </div>
          )}

          {/* Error State */}
          {!isLoading && errorMsg && (
            <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5 text-xs text-amber-900">
                <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
              <button
                type="button"
                onClick={() => setReloadTick((t) => t + 1)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-amber-800 hover:text-amber-950 shrink-0 cursor-pointer"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Retry</span>
              </button>
            </div>
          )}

          {/* 1. APPOINTMENT BOOKING DETAILS */}
          {!isLoading && !errorMsg && activeDetail?.category === "APPOINTMENT" && (
            activeDetail.appointment ? (
              <div className="space-y-4">
                {/* Status + Source + Total */}
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
                  <div className="flex items-center gap-2">
                    <span
                      className={`text-xs font-bold px-2.5 py-0.5 rounded-full ${getAppointmentStatusStyle(
                        activeDetail.appointment.status,
                      )}`}
                    >
                      {formatAppointmentStatus(activeDetail.appointment.status)}
                    </span>
                    <span className="text-xs font-medium text-slate-600 bg-slate-100 px-2.5 py-0.5 rounded-full">
                      {activeDetail.appointment.source === "WALK_IN"
                        ? "Walk-in"
                        : "Online Booking"}
                    </span>
                  </div>
                  <div className="text-right">
                    <span className="text-sm font-bold text-slate-900">
                      ${activeDetail.appointment.totalPrice}
                    </span>
                    <span className="text-xs text-slate-500 ml-1.5">
                      ({getServiceDurationMinutes(activeDetail.appointment)} min)
                    </span>
                  </div>
                </div>

                {/* Customer & Time Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="rounded-xl border border-slate-200/80 p-3.5 space-y-2 bg-white">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      Customer
                    </div>
                    <p className="text-sm font-bold text-slate-900">
                      {activeDetail.appointment.customerName}
                    </p>
                    <div className="space-y-1 text-slate-600">
                      <div className="flex items-center gap-1.5">
                        <Phone className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                        <span>{activeDetail.appointment.customerPhone}</span>
                      </div>
                      {activeDetail.appointment.customerEmail && (
                        <div className="flex items-center gap-1.5 truncate">
                          <Mail className="h-3.5 w-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                          <span className="truncate">{activeDetail.appointment.customerEmail}</span>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="rounded-xl border border-slate-200/80 p-3.5 space-y-2 bg-white">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      Schedule ({salonTimezone})
                    </div>
                    <div className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                      <Calendar className="h-3.5 w-3.5 text-blue-600 shrink-0" aria-hidden="true" />
                      <span>
                        {formatInTimezoneSafe(
                          activeDetail.appointment.startAt,
                          salonTimezone,
                          "EEE, MMM d, yyyy",
                        )}
                      </span>
                    </div>
                    <div className="space-y-1 text-slate-600">
                      <div className="flex items-center gap-1.5">
                        <Clock className="h-3.5 w-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                        <span>
                          {formatInTimezoneSafe(
                            activeDetail.appointment.startAt,
                            salonTimezone,
                            "h:mm a",
                          )}{" "}
                          –{" "}
                          {formatInTimezoneSafe(
                            activeDetail.appointment.endAt,
                            salonTimezone,
                            "h:mm a",
                          )}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Users className="h-3.5 w-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                        <span>
                          {activeDetail.appointment.partySize}{" "}
                          {activeDetail.appointment.partySize === 1 ? "guest" : "guests"}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Guest Services Breakdown */}
                <div className="rounded-xl border border-slate-200/80 overflow-hidden">
                  <div className="px-3.5 py-2.5 bg-slate-50/80 border-b border-slate-100 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Selected Services
                  </div>
                  <div className="divide-y divide-slate-100">
                    {activeDetail.appointment.guests.map((guest) => (
                      <div key={guest.guestIndex} className="p-3.5 space-y-2">
                        {activeDetail.appointment!.partySize > 1 && (
                          <div className="text-[11px] font-bold text-slate-500">
                            Guest {guest.guestIndex} ({getServiceDurationMinutes(guest)} min • ${guest.totalPrice})
                          </div>
                        )}
                        <div className="space-y-3">
                          {groupServicesByCategory(guest.services).map((group, groupIdx) => (
                            <div
                              key={`${guest.guestIndex}-cat-${groupIdx}`}
                              className="space-y-1.5"
                            >
                              {group.categoryName && (
                                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                                  {group.categoryName}
                                </div>
                              )}
                              {group.items.map((svc, idx) => (
                                <div
                                  key={`${guest.guestIndex}-${groupIdx}-${idx}`}
                                  className="flex items-center justify-between gap-2 text-xs"
                                >
                                  <span className="font-medium text-slate-800 flex flex-wrap items-center gap-1.5">
                                    <span>{svc.serviceName}</span>
                                    {svc.variantName && (
                                      <span className="text-[10px] font-semibold text-blue-700 bg-blue-50 px-1.5 py-0.5 rounded">
                                        {svc.variantName}
                                      </span>
                                    )}
                                  </span>
                                  <span className="text-slate-500 shrink-0 tabular-nums">
                                    {svc.duration}m •{" "}
                                    <strong className="text-slate-800">${svc.price}</strong>
                                  </span>
                                </div>
                              ))}
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Notes */}
                {activeDetail.appointment.notes && (
                  <div className="rounded-xl bg-amber-50/60 border border-amber-200/70 p-3.5 text-xs space-y-1">
                    <div className="flex items-center gap-1.5 font-bold text-amber-900">
                      <FileText className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
                      <span>Booking Notes</span>
                    </div>
                    <p className="text-amber-950/90 leading-relaxed whitespace-pre-wrap">
                      {activeDetail.appointment.notes}
                    </p>
                  </div>
                )}
              </div>
            ) : (
              <div className="rounded-xl border border-slate-200/80 bg-slate-50 p-4 text-xs text-slate-600">
                This appointment record is no longer available in the database.
              </div>
            )
          )}

          {/* 2. SECURITY ALERT DETAILS */}
          {!isLoading && !errorMsg && activeDetail?.category === "SECURITY" && activeDetail.security && (
            <div className="rounded-xl border border-rose-200/80 bg-rose-50/35 p-4 space-y-3 text-xs">
              <div className="flex items-center gap-2 font-bold text-rose-900">
                <ShieldAlert className="h-4 w-4 text-rose-600" aria-hidden="true" />
                <span>Account &amp; Security Context</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 bg-white rounded-lg border border-rose-100 p-3">
                <div>
                  <span className="text-slate-400 block text-[11px]">Target Account</span>
                  <span className="font-semibold text-slate-900 break-all">
                    {activeDetail.security.email || activeDetail.security.adminUserId || "—"}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[11px]">Current Status</span>
                  <span className="font-semibold text-slate-900">
                    {activeDetail.security.isActive === null
                      ? "Unknown"
                      : activeDetail.security.isActive
                        ? "Active"
                        : "Deactivated"}
                    {activeDetail.security.currentRole ? ` (${activeDetail.security.currentRole})` : ""}
                  </span>
                </div>
                {(activeDetail.security.previousRole || activeDetail.security.newRole) && (
                  <div>
                    <span className="text-slate-400 block text-[11px]">Role Transition</span>
                    <span className="font-semibold text-slate-900">
                      {activeDetail.security.previousRole || "—"} → {activeDetail.security.newRole || "—"}
                    </span>
                  </div>
                )}
                {activeDetail.security.failedLoginAttempts !== null && (
                  <div>
                    <span className="text-slate-400 block text-[11px]">Failed Login Attempts</span>
                    <span className="font-semibold text-slate-900">
                      {activeDetail.security.failedLoginAttempts}
                    </span>
                  </div>
                )}
                {activeDetail.security.lockedUntil && (
                  <div className="sm:col-span-2">
                    <span className="text-slate-400 block text-[11px]">Locked Until</span>
                    <span className="font-semibold text-rose-700">
                      {formatInTimezoneSafe(
                        activeDetail.security.lockedUntil,
                        salonTimezone,
                        "MMM d, yyyy h:mm:ss a",
                      )}{" "}
                      ({salonTimezone})
                    </span>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 3. SYSTEM INCIDENT DETAILS */}
          {!isLoading && !errorMsg && activeDetail?.category === "SYSTEM" && activeDetail.system && (
            <div className="space-y-3 text-xs">
              <div className="rounded-xl border border-rose-200 bg-rose-50/75 p-4 space-y-2">
                <div className="flex items-center gap-2 font-bold text-rose-900">
                  <ServerCrash className="h-4 w-4 text-rose-600 shrink-0" aria-hidden="true" />
                  <span>Incident Diagnostic Details</span>
                </div>
                <p className="text-xs sm:text-sm font-medium text-rose-950 leading-relaxed whitespace-pre-wrap break-words">
                  {activeDetail.system.reason || activeDetail.body}
                </p>
              </div>

              <div className="rounded-xl border border-slate-200/80 bg-white p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500">Run ID</span>
                  <span className="font-mono text-[11px] font-semibold text-slate-900">
                    {activeDetail.system.runId || "—"}
                  </span>
                </div>
                {activeDetail.system.occurredAt && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500">Occurred ({salonTimezone})</span>
                    <span className="font-medium text-slate-800">
                      {formatInTimezoneSafe(
                        activeDetail.system.occurredAt,
                        salonTimezone,
                        "MMM d, yyyy h:mm:ss a",
                      )}
                    </span>
                  </div>
                )}
                {activeDetail.system.details && (
                  <div className="pt-2 border-t border-slate-100 space-y-1.5">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
                      Additional Context
                    </span>
                    <div className="rounded-lg bg-slate-50 p-2.5 space-y-1 font-mono text-[11px] text-slate-700">
                      {Object.entries(activeDetail.system.details).map(([k, v]) => (
                        <div key={k} className="flex justify-between gap-3">
                          <span className="text-slate-500">{k}:</span>
                          <span className="font-semibold text-slate-900 text-right break-all">
                            {String(v ?? "null")}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-100 bg-slate-50/70 flex justify-end shrink-0">
          <Button type="button" variant="secondary" size="sm" onClick={onClose}>
            Close
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
