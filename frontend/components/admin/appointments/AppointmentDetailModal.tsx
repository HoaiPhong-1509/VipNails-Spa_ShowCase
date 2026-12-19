"use client";

import * as React from "react";
import { parseISO } from "date-fns";
import { formatInTimeZone } from "date-fns-tz";
import {
  AlertCircle,
  Clock,
  FileText,
  Plus,
  Users,
  X,
} from "lucide-react";
import { fetchApi } from "../../../lib/api-client";
import { useSalonTimezone } from "../SalonTimezoneContext";
import { Badge } from "../../ui/Badge";
import { ConfirmModal } from "../../ui/ConfirmModal";
import { EditAppointmentServicesModal } from "./EditAppointmentServicesModal";
import {
  formatAdminServiceLabel,
  getServiceDurationMinutes,
  groupServicesByCategory,
} from "../../../lib/admin/appointment-display";

export type AdminAppointmentGuestService = {
  id: string;
  serviceId?: string | null;
  orderIndex?: number;
  serviceNameSnapshot: string;
  serviceName?: string;
  variantName?: string | null;
  categoryName?: string | null;
  priceSnapshot: string;
  durationSnapshot: number;
};

export type AdminAppointmentGuest = {
  id: string;
  guestIndex: number;
  totalDuration: number;
  serviceDuration?: number;
  bufferMinutes?: number;
  totalPrice: string;
  services: AdminAppointmentGuestService[];
};

export type AdminAppointmentDetail = {
  id: string;
  customerName: string;
  customerPhone: string;
  customerEmail: string | null;
  serviceNameSnapshot: string;
  priceSnapshot: string;
  durationSnapshot: number;
  serviceDuration?: number;
  bufferMinutes?: number;
  startAt: string;
  endAt: string;
  createdAt?: string;
  status:
    | "PENDING"
    | "CONFIRMED"
    | "CHECKED_IN"
    | "CANCELLED"
    | "COMPLETED"
    | "NO_SHOW";
  source: "ONLINE" | "WALK_IN";
  notes: string | null;
  partySize?: number;
  guests?: AdminAppointmentGuest[];
};

export interface AppointmentDetailModalProps {
  appointment: AdminAppointmentDetail | null;
  onClose: () => void;
  onUpdated: () => void;
  onAppointmentPatched?: (updated: AdminAppointmentDetail) => void;
  onError?: (message: string) => void;
}

function formatBookedAt(iso: string, timezone: string): string {
  try {
    return formatInTimeZone(
      parseISO(iso),
      timezone,
      "EEE, MMM d, yyyy 'at' h:mm a",
    );
  } catch {
    return iso;
  }
}

function formatServiceSummary(appt: AdminAppointmentDetail): string {
  if (appt.guests && appt.guests.length > 0) {
    const services = appt.guests.flatMap((g) =>
      g.services.map((s) => formatAdminServiceLabel(s)),
    );
    if (services.length > 0) {
      if (!appt.partySize || appt.partySize <= 1) {
        return services.join(", ");
      }
      const counts: Record<string, number> = {};
      for (const s of services) {
        counts[s] = (counts[s] || 0) + 1;
      }
      return Object.entries(counts)
        .map(([name, count]) => (count > 1 ? `${count}x ${name}` : name))
        .join(", ");
    }
  }
  if (appt.partySize && appt.partySize > 1) {
    const rawList = appt.serviceNameSnapshot
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (rawList.length > 1) {
      const counts: Record<string, number> = {};
      for (const s of rawList) {
        counts[s] = (counts[s] || 0) + 1;
      }
      return Object.entries(counts)
        .map(([name, count]) => (count > 1 ? `${count}x ${name}` : name))
        .join(", ");
    }
  }
  return appt.serviceNameSnapshot;
}

function renderGroupedServiceRows(
  services: AdminAppointmentGuestService[],
  keyPrefix: string,
): React.ReactNode {
  const groups = groupServicesByCategory(services);
  return groups.map((group, catIdx) => (
    <React.Fragment key={`${keyPrefix}-cat-${catIdx}`}>
      {group.categoryName && (
        <tr className="bg-slate-50/80 border-t border-slate-200/70 first:border-t-0">
          <td
            colSpan={3}
            className="py-1.5 px-3 text-[10px] font-bold uppercase tracking-wider text-slate-500"
          >
            {group.categoryName}
          </td>
        </tr>
      )}
      {group.items.map((s, svcIdx) => (
        <tr
          key={s.id || `${keyPrefix}-${catIdx}-${svcIdx}`}
          className="hover:bg-slate-50/60 transition-colors"
        >
          <td className="py-2 px-3 text-slate-800">
            <div className="flex flex-wrap items-center gap-1.5 leading-snug">
              <span className="font-medium text-slate-800">
                {s.serviceName || s.serviceNameSnapshot}
              </span>
              {s.variantName && (
                <span className="text-[10px] font-semibold text-blue-700 bg-blue-50 px-1.5 py-0.5 rounded shrink-0">
                  {s.variantName}
                </span>
              )}
            </div>
          </td>
          <td className="py-2 px-3 text-right text-slate-500 tabular-nums whitespace-nowrap">
            {s.durationSnapshot} mins
          </td>
          <td className="py-2 px-3 text-right font-semibold text-slate-900 tabular-nums whitespace-nowrap">
            ${s.priceSnapshot}
          </td>
        </tr>
      ))}
    </React.Fragment>
  ));
}

function getStatusBadge(status: string) {
  switch (status) {
    case "PENDING":
      return (
        <Badge tone="warning" size="sm">
          Pending
        </Badge>
      );
    case "CONFIRMED":
      return (
        <Badge tone="info" size="sm">
          Confirmed
        </Badge>
      );
    case "CHECKED_IN":
      return (
        <Badge tone="info" size="sm">
          Checked In
        </Badge>
      );
    case "CANCELLED":
      return (
        <Badge tone="danger" size="sm">
          Cancelled
        </Badge>
      );
    case "COMPLETED":
      return (
        <Badge tone="success" size="sm">
          Completed
        </Badge>
      );
    case "NO_SHOW":
      return (
        <Badge tone="neutral" size="sm">
          No Show
        </Badge>
      );
    default:
      return (
        <Badge tone="neutral" size="sm">
          {status}
        </Badge>
      );
  }
}

function getSourceBadge(source?: string) {
  if (source === "WALK_IN") {
    return (
      <Badge tone="neutral" size="sm" title="Walk-in appointment">
        Walk-in
      </Badge>
    );
  }
  return (
    <Badge tone="info" size="sm" title="Online booking">
      Online
    </Badge>
  );
}

function AppointmentDetailContent({
  appointment,
  onClose,
  onUpdated,
  onAppointmentPatched,
  onError,
}: Omit<AppointmentDetailModalProps, "appointment"> & {
  appointment: AdminAppointmentDetail;
}) {
  const { timezone } = useSalonTimezone();
  const [isEditServicesModalOpen, setIsEditServicesModalOpen] =
    React.useState(false);
  const [isUpdatingStatus, setIsUpdatingStatus] = React.useState(false);
  const [confirmDialog, setConfirmDialog] = React.useState<{
    isOpen: boolean;
    title: string;
    message: React.ReactNode;
    confirmText?: string;
    cancelText?: string;
    variant?: "danger" | "primary";
    isLoading?: boolean;
    onConfirm?: () => void;
  }>({
    isOpen: false,
    title: "",
    message: "",
  });

  React.useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (
        event.key === "Escape" &&
        !isEditServicesModalOpen &&
        !confirmDialog.isOpen
      ) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [confirmDialog.isOpen, isEditServicesModalOpen, onClose]);

  const updateStatus = async (status: string) => {
    if (isUpdatingStatus) return;
    setIsUpdatingStatus(true);
    try {
      await fetchApi(`/api/admin/appointments/${appointment.id}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      onUpdated();
      onClose();
    } catch (err: unknown) {
      onError?.(
        err instanceof Error ? err.message : "Failed to update status.",
      );
      throw err;
    } finally {
      setIsUpdatingStatus(false);
    }
  };

  const promptCancelAppointment = () => {
    const formattedTime = (() => {
      try {
        return formatInTimeZone(
          parseISO(appointment.startAt),
          timezone,
          "EEEE, MMM d, yyyy 'at' h:mm a",
        );
      } catch {
        return appointment.startAt;
      }
    })();

    setConfirmDialog({
      isOpen: true,
      title: "Cancel Appointment",
      variant: "danger",
      confirmText: "Yes, Cancel Booking",
      cancelText: "Keep Booking",
      message: (
        <div className="space-y-3">
          <p>
            Are you sure you want to cancel the appointment for{" "}
            <strong className="text-stone-900 font-semibold">
              {appointment.customerName}
            </strong>
            ?
          </p>
          <div className="bg-stone-50 rounded-2xl p-3.5 border border-stone-200/70 text-xs text-stone-600 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="font-medium text-stone-500">Date & Time:</span>
              <span className="font-semibold text-stone-800">
                {formattedTime}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="font-medium text-stone-500">Service:</span>
              <span className="font-semibold text-stone-800">
                {formatServiceSummary(appointment)}
              </span>
            </div>
            {appointment.partySize && appointment.partySize > 1 ? (
              <div className="flex items-center justify-between">
                <span className="font-medium text-stone-500">Party Size:</span>
                <span className="font-semibold text-stone-800">
                  {appointment.partySize} guests
                </span>
              </div>
            ) : null}
            {appointment.customerPhone ? (
              <div className="flex items-center justify-between">
                <span className="font-medium text-stone-500">Phone:</span>
                <span className="font-semibold text-stone-800">
                  {appointment.customerPhone}
                </span>
              </div>
            ) : null}
          </div>
          <p className="text-xs text-red-600 font-medium">
            This booking will be marked as Cancelled and the reserved time slot
            will be released.
          </p>
        </div>
      ),
      onConfirm: async () => {
        try {
          setConfirmDialog((prev) => ({ ...prev, isLoading: true }));
          await updateStatus("CANCELLED");
          setConfirmDialog((prev) => ({
            ...prev,
            isOpen: false,
            isLoading: false,
          }));
        } catch {
          setConfirmDialog((prev) => ({ ...prev, isLoading: false }));
        }
      },
    });
  };

  const promptNoShowAppointment = () => {
    const formattedTime = (() => {
      try {
        return formatInTimeZone(
          parseISO(appointment.startAt),
          timezone,
          "EEEE, MMM d, yyyy 'at' h:mm a",
        );
      } catch {
        return appointment.startAt;
      }
    })();

    setConfirmDialog({
      isOpen: true,
      title: "Mark as No Show",
      variant: "danger",
      confirmText: "Mark No Show",
      cancelText: "Cancel",
      message: (
        <div className="space-y-3">
          <p>
            Are you sure you want to mark the appointment for{" "}
            <strong className="text-stone-900 font-semibold">
              {appointment.customerName}
            </strong>{" "}
            as No Show?
          </p>
          <div className="bg-stone-50 rounded-2xl p-3.5 border border-stone-200/70 text-xs text-stone-600 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="font-medium text-stone-500">Date & Time:</span>
              <span className="font-semibold text-stone-800">
                {formattedTime}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="font-medium text-stone-500">Service:</span>
              <span className="font-semibold text-stone-800">
                {formatServiceSummary(appointment)}
              </span>
            </div>
          </div>
          <p className="text-xs text-orange-700 font-medium">
            This indicates that the customer did not arrive for their scheduled
            booking.
          </p>
        </div>
      ),
      onConfirm: async () => {
        try {
          setConfirmDialog((prev) => ({ ...prev, isLoading: true }));
          await updateStatus("NO_SHOW");
          setConfirmDialog((prev) => ({
            ...prev,
            isOpen: false,
            isLoading: false,
          }));
        } catch {
          setConfirmDialog((prev) => ({ ...prev, isLoading: false }));
        }
      },
    });
  };

  const isMultiGuest = Boolean(
    (appointment.partySize && appointment.partySize > 1) ||
      (appointment.guests && appointment.guests.length > 1),
  );
  const guestCount =
    appointment.partySize || appointment.guests?.length || 2;
  const singleGuestServices = appointment.guests?.[0]?.services || [];

  return (
    <>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="appointment-detail-modal-title"
        className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs z-50 flex items-center justify-center p-3 sm:p-4"
        onClick={onClose}
      >
        <div
          className="bg-white rounded-xl p-5 sm:p-6 max-w-lg w-full max-h-[92vh] overflow-y-auto shadow-xl border border-slate-200/80 space-y-4 sm:space-y-5 animate-in fade-in zoom-in-95 duration-150"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Modal Header */}
          <div className="flex items-start justify-between pb-3.5 border-b border-slate-100">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 flex-wrap">
                <h3
                  id="appointment-detail-modal-title"
                  className="text-base sm:text-lg font-bold text-slate-900"
                >
                  {appointment.customerName}
                </h3>
                {Boolean(
                  (appointment.partySize && appointment.partySize > 1) ||
                    (appointment.guests && appointment.guests.length > 1),
                ) && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold bg-purple-50 text-purple-700 px-2.5 py-0.5 rounded-full">
                    <Users size={11} />{" "}
                    {appointment.partySize ||
                      appointment.guests?.length ||
                      2}{" "}
                    Guests
                  </span>
                )}
                {getSourceBadge(appointment.source)}
                {getStatusBadge(appointment.status)}
              </div>

              <div className="text-xs text-slate-500 flex flex-wrap items-center gap-x-2.5 gap-y-1">
                <span className="font-semibold text-slate-700">
                  {formatInTimeZone(
                    parseISO(appointment.startAt),
                    timezone,
                    "EEE, MMM d, yyyy",
                  )}{" "}
                  •{" "}
                  {formatInTimeZone(
                    parseISO(appointment.startAt),
                    timezone,
                    "h:mm a",
                  )}{" "}
                  –{" "}
                  {formatInTimeZone(
                    parseISO(appointment.endAt),
                    timezone,
                    "h:mm a",
                  )}
                </span>
                <span className="text-slate-300">•</span>
                <a
                  href={`tel:${appointment.customerPhone}`}
                  className="hover:text-blue-600 transition-colors font-mono"
                >
                  {appointment.customerPhone}
                </a>
                {appointment.customerEmail && (
                  <>
                    <span className="text-slate-300">•</span>
                    <a
                      href={`mailto:${appointment.customerEmail}`}
                      className="hover:text-blue-600 transition-colors"
                    >
                      {appointment.customerEmail}
                    </a>
                  </>
                )}
              </div>

              {appointment.createdAt && (
                <div className="text-[11px] text-slate-500 flex items-center gap-1.5">
                  <Clock
                    size={12}
                    className="shrink-0 text-slate-400"
                    aria-hidden="true"
                  />
                  <span>
                    Booked on{" "}
                    <span className="font-medium text-slate-700">
                      {formatBookedAt(appointment.createdAt, timezone)}
                    </span>
                  </span>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close appointment details"
              className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer shrink-0 ml-2"
              title="Close"
            >
              <X size={18} />
            </button>
          </div>

          {/* Add/Edit Services Button */}
          <div className="flex items-center justify-end pt-1">
            <button
              type="button"
              onClick={() => setIsEditServicesModalOpen(true)}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-lg bg-blue-50 text-blue-700 hover:bg-blue-100 border border-blue-200/80 transition-colors cursor-pointer"
            >
              <Plus size={13} />
              <span>
                {!appointment.priceSnapshot ||
                Number(appointment.priceSnapshot) === 0
                  ? "Add Services"
                  : "Edit Services"}
              </span>
            </button>
          </div>

          {/* Zero-price / Missing service prompt banner */}
          {(!appointment.priceSnapshot ||
            Number(appointment.priceSnapshot) === 0) && (
            <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200 text-amber-900 flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
                <span>No services assigned to this check-in yet ($0.00).</span>
              </div>
              <button
                type="button"
                onClick={() => setIsEditServicesModalOpen(true)}
                className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold text-xs shrink-0 cursor-pointer transition-colors shadow-2xs"
              >
                + Add Services
              </button>
            </div>
          )}

          {/* Services Breakdown Table */}
          <div className="rounded-lg border border-slate-200/80 overflow-x-auto text-xs">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 text-[10px] font-medium text-slate-500 border-b border-slate-200/80">
                  <th className="py-2.5 px-3">Service</th>
                  <th className="py-2.5 px-3 text-right">Duration</th>
                  <th className="py-2.5 px-3 text-right">Price</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {isMultiGuest &&
                appointment.guests &&
                appointment.guests.length > 0 ? (
                  appointment.guests.map((guest, idx) => (
                    <React.Fragment key={guest.id || idx}>
                      <tr className="bg-blue-50/40 border-t border-slate-200/80 first:border-t-0">
                        <td className="py-2 px-3 font-semibold text-slate-900">
                          Guest {idx + 1}{" "}
                          {idx === 0 && (
                            <span className="text-[10px] text-slate-500 font-normal">
                              ({appointment.customerName})
                            </span>
                          )}
                        </td>
                        <td className="py-2 px-3 text-right text-slate-600 font-medium tabular-nums whitespace-nowrap">
                          {getServiceDurationMinutes(guest)} mins
                        </td>
                        <td className="py-2 px-3 text-right font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                          ${guest.totalPrice}
                        </td>
                      </tr>
                      {guest.services && guest.services.length > 0 ? (
                        renderGroupedServiceRows(
                          guest.services,
                          guest.id || `g-${idx}`,
                        )
                      ) : (
                        <tr className="hover:bg-slate-50/60 transition-colors">
                          <td className="py-2 px-3 text-slate-500 italic">
                            No services assigned
                          </td>
                          <td className="py-2 px-3 text-right text-slate-500 tabular-nums whitespace-nowrap">
                            0 mins
                          </td>
                          <td className="py-2 px-3 text-right font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                            $0.00
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  ))
                ) : singleGuestServices.length > 0 ? (
                  renderGroupedServiceRows(singleGuestServices, "single")
                ) : (
                  <tr className="hover:bg-slate-50/60 transition-colors">
                    <td className="py-2.5 px-3 text-slate-800">
                      {formatServiceSummary(appointment)}
                    </td>
                    <td className="py-2.5 px-3 text-right text-slate-600 tabular-nums whitespace-nowrap">
                      {getServiceDurationMinutes(appointment)} mins
                    </td>
                    <td className="py-2.5 px-3 text-right font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                      ${appointment.priceSnapshot}
                    </td>
                  </tr>
                )}
              </tbody>
              <tfoot>
                <tr className="bg-slate-50/90 font-bold text-slate-900 border-t border-slate-200/80">
                  <td className="py-2.5 px-3 text-left">
                    Total{isMultiGuest ? ` (${guestCount} Guests)` : ""}
                  </td>
                  <td className="py-2.5 px-3 text-right text-slate-600 font-medium tabular-nums whitespace-nowrap">
                    {getServiceDurationMinutes(appointment)} mins
                  </td>
                  <td className="py-2.5 px-3 text-right text-blue-600 text-sm tabular-nums whitespace-nowrap">
                    ${appointment.priceSnapshot}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>

          {/* Customer Notes */}
          {appointment.notes && (
            <div className="text-xs text-slate-600 bg-slate-50 px-3.5 py-2.5 rounded-lg border border-slate-200/80 flex items-start gap-2">
              <FileText size={13} className="text-blue-600 shrink-0 mt-0.5" />
              <div>
                <span className="font-semibold text-slate-700">Note:</span>{" "}
                &quot;{appointment.notes}&quot;
              </div>
            </div>
          )}

          {/* Modal Actions Footer */}
          <div className="pt-3 border-t border-slate-100">
            {appointment.status === "PENDING" && (
              <div className="flex items-center gap-2 w-full">
                <button
                  type="button"
                  disabled={isUpdatingStatus}
                  onClick={() => void updateStatus("CONFIRMED")}
                  className="flex-1 py-2 px-3 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white transition-colors cursor-pointer shadow-2xs text-center"
                >
                  Confirm <span className="hidden sm:inline">Booking</span>
                </button>
                <button
                  type="button"
                  disabled={isUpdatingStatus}
                  onClick={promptCancelAppointment}
                  className="flex-1 py-2 px-3 text-xs font-semibold rounded-lg bg-slate-100 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-50 text-slate-700 transition-colors cursor-pointer text-center"
                >
                  Cancel <span className="hidden sm:inline">Booking</span>
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="py-2 px-3.5 text-xs font-semibold rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors cursor-pointer text-center shrink-0"
                >
                  Close
                </button>
              </div>
            )}

            {appointment.status === "CONFIRMED" && (
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 w-full">
                <div className="grid grid-cols-3 gap-2 flex-1 w-full sm:flex sm:items-center">
                  <button
                    type="button"
                    disabled={isUpdatingStatus}
                    onClick={() => void updateStatus("COMPLETED")}
                    className="py-2 px-2.5 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white transition-colors cursor-pointer shadow-2xs text-center"
                  >
                    Completed
                  </button>
                  <button
                    type="button"
                    disabled={isUpdatingStatus}
                    onClick={promptCancelAppointment}
                    className="py-2 px-2.5 text-xs font-semibold rounded-lg bg-slate-100 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-50 text-slate-700 transition-colors cursor-pointer text-center"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={isUpdatingStatus}
                    onClick={promptNoShowAppointment}
                    className="py-2 px-2.5 text-xs font-semibold rounded-lg bg-amber-50 hover:bg-amber-100 disabled:opacity-50 text-amber-800 border border-amber-200/80 transition-colors cursor-pointer text-center"
                  >
                    No Show
                  </button>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  className="w-full sm:w-auto py-2 px-3.5 text-xs font-semibold rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors cursor-pointer text-center shrink-0"
                >
                  Close
                </button>
              </div>
            )}

            {appointment.status === "CHECKED_IN" && (
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 w-full">
                <div className="grid grid-cols-3 gap-2 flex-1 w-full sm:flex sm:items-center">
                  <button
                    type="button"
                    disabled={isUpdatingStatus}
                    onClick={() => void updateStatus("COMPLETED")}
                    className="py-2 px-2.5 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white transition-colors cursor-pointer shadow-2xs text-center"
                  >
                    Completed
                  </button>
                  <button
                    type="button"
                    disabled={isUpdatingStatus}
                    onClick={promptCancelAppointment}
                    className="py-2 px-2.5 text-xs font-semibold rounded-lg bg-slate-100 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-50 text-slate-700 transition-colors cursor-pointer text-center"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={isUpdatingStatus}
                    onClick={promptNoShowAppointment}
                    className="py-2 px-2.5 text-xs font-semibold rounded-lg bg-amber-50 hover:bg-amber-100 disabled:opacity-50 text-amber-800 border border-amber-200/80 transition-colors cursor-pointer text-center"
                  >
                    No Show
                  </button>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  className="w-full sm:w-auto py-2 px-3.5 text-xs font-semibold rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors cursor-pointer text-center shrink-0"
                >
                  Close
                </button>
              </div>
            )}

            {appointment.status !== "PENDING" &&
              appointment.status !== "CONFIRMED" &&
              appointment.status !== "CHECKED_IN" && (
                <div className="flex items-center justify-end w-full">
                  <button
                    type="button"
                    onClick={onClose}
                    className="w-full sm:w-auto py-2 px-4 text-xs font-semibold rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors cursor-pointer text-center"
                  >
                    Close
                  </button>
                </div>
              )}
          </div>
        </div>
      </div>

      {/* Edit Appointment Services Modal */}
      <EditAppointmentServicesModal
        isOpen={isEditServicesModalOpen}
        onClose={() => setIsEditServicesModalOpen(false)}
        appointmentId={appointment.id}
        appointmentCustomerName={appointment.customerName}
        currentServices={appointment.guests?.[0]?.services || []}
        onSuccess={(updated) => {
          const patched: AdminAppointmentDetail = {
            ...appointment,
            serviceNameSnapshot: updated.serviceNameSnapshot,
            priceSnapshot: updated.priceSnapshot,
            durationSnapshot: updated.durationSnapshot,
            serviceDuration: updated.serviceDuration,
            bufferMinutes: updated.bufferMinutes,
            guests: updated.guests as unknown as AdminAppointmentGuest[],
          };
          onAppointmentPatched?.(patched);
          onUpdated();
        }}
      />

      {/* Confirmation Modal for Cancel / No Show */}
      <ConfirmModal
        isOpen={confirmDialog.isOpen}
        title={confirmDialog.title}
        message={confirmDialog.message}
        confirmText={confirmDialog.confirmText}
        cancelText={confirmDialog.cancelText}
        variant={confirmDialog.variant}
        isLoading={confirmDialog.isLoading}
        onConfirm={confirmDialog.onConfirm || (() => {})}
        onCancel={() =>
          setConfirmDialog((prev) => ({ ...prev, isOpen: false }))
        }
      />
    </>
  );
}

export function AppointmentDetailModal(props: AppointmentDetailModalProps) {
  if (!props.appointment) {
    return null;
  }

  return (
    <AppointmentDetailContent
      key={props.appointment.id}
      {...props}
      appointment={props.appointment}
    />
  );
}
