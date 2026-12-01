"use client";

import * as React from "react";
import { useRouter, useSearchParams, usePathname } from "next/navigation";
import { fetchApi } from "../../../../lib/api-client";
import { Alert } from "../../../../components/ui/Alert";
import { MiniCalendarModal } from "../../../../components/ui/MiniCalendar";
import { Select } from "../../../../components/ui/Select";
import { ConfirmModal } from "../../../../components/ui/ConfirmModal";
import { AdminPageHeader } from "../../../../components/admin/AdminPageHeader";
import { TableColumnFilter } from "../../../../components/admin/TableColumnFilter";
import { AdminMobileFAB, type MobileFabAction, type MobileFabFilterGroup } from "../../../../components/admin/AdminMobileFAB";
import { AppointmentCalendarView } from "../../../../components/admin/appointments/AppointmentCalendarView";
import { EditAppointmentServicesModal } from "../../../../components/admin/appointments/EditAppointmentServicesModal";
import { CreateAppointmentModal } from "../../../../components/admin/appointments/CreateAppointmentModal";
import {
  Calendar as CalendarIcon,
  CalendarDays,
  List,
  Eye,
  X,
  FileText,
  Users,
  Search,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  FilterX,
  Scissors,
  Plus,
  AlertCircle,
} from "lucide-react";
import {
  format,
  parseISO,
  startOfWeek,
  endOfWeek,
  startOfMonth,
  endOfMonth,
  startOfYear,
  endOfYear,
} from "date-fns";
import { formatInTimeZone, toZonedTime } from "date-fns-tz";
import { useSalonTimezone } from "../../../../components/admin/SalonTimezoneContext";
import { useOperationalRealtime } from "../../../../components/admin/OperationalRealtimeContext";

type AppointmentGuestService = {
  id: string;
  orderIndex?: number;
  serviceNameSnapshot: string;
  priceSnapshot: string;
  durationSnapshot: number;
};

type AppointmentGuest = {
  id: string;
  guestIndex: number;
  totalDuration: number;
  totalPrice: string;
  services: AppointmentGuestService[];
};

type Appointment = {
  id: string;
  customerName: string;
  customerPhone: string;
  customerEmail: string | null;
  serviceNameSnapshot: string;
  priceSnapshot: string;
  durationSnapshot: number;
  startAt: string;
  endAt: string;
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
  guests?: AppointmentGuest[];
};

interface AppointmentsApiResponse {
  data: Appointment[];
  meta: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  };
}

type DateFilterMode = "ALL" | "TODAY" | "TOMORROW" | "CUSTOM";

function formatServiceSummary(appt: Appointment): string {
  if (!appt.partySize || appt.partySize <= 1) {
    return appt.serviceNameSnapshot;
  }
  if (appt.guests && appt.guests.length > 0) {
    const services = appt.guests.flatMap((g) =>
      g.services.map((s) => s.serviceNameSnapshot),
    );
    const counts: Record<string, number> = {};
    for (const s of services) {
      counts[s] = (counts[s] || 0) + 1;
    }
    const parts = Object.entries(counts).map(([name, count]) =>
      count > 1 ? `${count}x ${name}` : name,
    );
    return parts.length > 0 ? parts.join(", ") : appt.serviceNameSnapshot;
  }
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
  return appt.serviceNameSnapshot;
}

const APPOINTMENT_STATUS_OPTIONS = [
  { value: "ALL", label: "All Statuses" },
  { value: "PENDING", label: "Pending" },
  { value: "CONFIRMED", label: "Confirmed" },
  { value: "CHECKED_IN", label: "Checked In" },
  { value: "COMPLETED", label: "Completed" },
  { value: "CANCELLED", label: "Cancelled" },
  { value: "NO_SHOW", label: "No Show" },
];

const APPOINTMENT_SOURCE_OPTIONS = [
  { value: "ALL", label: "All Sources" },
  { value: "ONLINE", label: "Online Booking" },
  { value: "WALK_IN", label: "Walk-in" },
];

function AppointmentsContent() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { timezone, todayStr, tomorrowStr } = useSalonTimezone();

  // Initialize state from URL search params if present
  const initialPage = React.useMemo(() => {
    const p = Number(searchParams?.get("page"));
    return Number.isInteger(p) && p >= 1 ? p : 1;
  }, [searchParams]);

  const initialLimit = React.useMemo(() => {
    const l = Number(searchParams?.get("limit"));
    return [10, 20, 50].includes(l) ? l : 10;
  }, [searchParams]);

  const initialSearch = React.useMemo(
    () => searchParams?.get("search") || "",
    [searchParams],
  );

  const initialStatus = React.useMemo(
    () => searchParams?.get("status") || "ALL",
    [searchParams],
  );

  const initialSource = React.useMemo(
    () => searchParams?.get("source") || "ALL",
    [searchParams],
  );

  const initialDateMode = React.useMemo<DateFilterMode>(() => {
    const d = searchParams?.get("date");
    if (d === "TODAY" || d === "TOMORROW" || d === "CUSTOM") return d;
    return "ALL";
  }, [searchParams]);

  const initialCustomDate = React.useMemo(
    () => searchParams?.get("customDate") || todayStr,
    [searchParams, todayStr],
  );

  const initialView = React.useMemo(() => {
    return searchParams?.get("view") === "calendar" ? "calendar" : "list";
  }, [searchParams]);

  const initialCalView = React.useMemo(() => {
    const cv = searchParams?.get("calView");
    return cv === "day" || cv === "week" || cv === "month" || cv === "year"
      ? (cv as "day" | "week" | "month" | "year")
      : "month";
  }, [searchParams]);

  // Data & State
  const [viewMode, setViewMode] = React.useState<"list" | "calendar">(initialView);
  const [calendarViewType, setCalendarViewType] =
    React.useState<"day" | "week" | "month" | "year">(initialCalView);
  const [calendarDate, setCalendarDate] = React.useState<string>(initialCustomDate || todayStr);
  const [appointments, setAppointments] = React.useState<Appointment[]>([]);
  const [meta, setMeta] = React.useState({
    total: 0,
    page: initialPage,
    limit: initialLimit,
    totalPages: 1,
  });

  const [page, setPage] = React.useState<number>(initialPage);
  const [limit, setLimit] = React.useState<number>(initialLimit);
  const [searchQuery, setSearchQuery] = React.useState<string>(initialSearch);
  const [searchTerm, setSearchTerm] = React.useState<string>(initialSearch);
  const [statusFilter, setStatusFilter] = React.useState<string>(initialStatus);
  const [sourceFilter, setSourceFilter] = React.useState<string>(initialSource);
  const [dateFilterMode, setDateFilterMode] =
    React.useState<DateFilterMode>(initialDateMode);
  const [customDate, setCustomDate] = React.useState<string>(initialCustomDate);

  const [isCalendarOpen, setIsCalendarOpen] = React.useState(false);
  const [selectedDetailAppt, setSelectedDetailAppt] =
    React.useState<Appointment | null>(null);
  const [isEditServicesModalOpen, setIsEditServicesModalOpen] = React.useState(false);
  const [isCreateAppointmentModalOpen, setIsCreateAppointmentModalOpen] = React.useState(false);
  const [isLoading, setIsLoading] = React.useState(true);
  const [isRefreshing, setIsRefreshing] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  // Confirm dialog state for decisive actions (e.g. Cancel Booking, Mark No-Show)
  const [confirmDialog, setConfirmDialog] = React.useState<{
    isOpen: boolean;
    title: string;
    message: React.ReactNode;
    confirmText?: string;
    cancelText?: string;
    variant?: "danger" | "primary";
    isLoading?: boolean;
    onConfirm?: () => Promise<void> | void;
  }>({
    isOpen: false,
    title: "",
    message: "",
  });

  // Debounce search input (350ms)
  React.useEffect(() => {
    const timer = setTimeout(() => {
      const trimmed = searchQuery.trim();
      if (trimmed !== searchTerm) {
        setSearchTerm(trimmed);
        setPage(1); // Reset to page 1 on search change
      }
    }, 350);
    return () => clearTimeout(timer);
  }, [searchQuery, searchTerm]);

  // Synchronize URL search params with active state (without triggering infinite loops)
  React.useEffect(() => {
    const params = new URLSearchParams();
    if (viewMode === "calendar") {
      params.set("view", "calendar");
      if (calendarViewType !== "month") params.set("calView", calendarViewType);
      if (calendarDate) params.set("calDate", calendarDate);
    }
    if (viewMode === "list" && page > 1) params.set("page", String(page));
    if (viewMode === "list" && limit !== 10) params.set("limit", String(limit));
    if (searchTerm) params.set("search", searchTerm);
    if (statusFilter !== "ALL") params.set("status", statusFilter);
    if (sourceFilter !== "ALL") params.set("source", sourceFilter);
    if (dateFilterMode !== "ALL") params.set("date", dateFilterMode);
    if (dateFilterMode === "CUSTOM" && customDate)
      params.set("customDate", customDate);

    const currentQuery = searchParams?.toString() || "";
    const nextQuery = params.toString();
    if (currentQuery !== nextQuery) {
      router.replace(`${pathname}${nextQuery ? `?${nextQuery}` : ""}`, {
        scroll: false,
      });
    }
  }, [
    viewMode,
    calendarViewType,
    calendarDate,
    page,
    limit,
    searchTerm,
    statusFilter,
    sourceFilter,
    dateFilterMode,
    customDate,
    pathname,
    router,
    searchParams,
  ]);

  const reqSeq = React.useRef(0);
  const [refreshTrigger, setRefreshTrigger] = React.useState(0);
  const { bookingRefreshTick, refreshTick } = useOperationalRealtime();

  const handleRefresh = React.useCallback(() => {
    setIsRefreshing(true);
    setRefreshTrigger((prev) => prev + 1);
  }, []);

  // Fetch appointments effect on filter/page/viewMode/calendarDate/calendarViewType changes
  React.useEffect(() => {
    const seq = ++reqSeq.current;

    const params = new URLSearchParams();

    if (viewMode === "calendar") {
      let calRef: Date;
      try {
        const parts = calendarDate.split("-").map(Number);
        if (
          parts.length === 3 &&
          !isNaN(parts[0]) &&
          !isNaN(parts[1]) &&
          !isNaN(parts[2])
        ) {
          calRef = new Date(parts[0], parts[1] - 1, parts[2], 12, 0, 0);
        } else {
          calRef = toZonedTime(new Date(), timezone);
        }
      } catch {
        calRef = toZonedTime(new Date(), timezone);
      }

      if (calendarViewType === "year") {
        const yStart = format(startOfYear(calRef), "yyyy-MM-dd");
        const yEnd = format(endOfYear(calRef), "yyyy-MM-dd");
        params.set("startDate", yStart);
        params.set("endDate", yEnd);
      } else {
        const mStart = format(
          startOfWeek(startOfMonth(calRef), { weekStartsOn: 0 }),
          "yyyy-MM-dd",
        );
        const mEnd = format(
          endOfWeek(endOfMonth(calRef), { weekStartsOn: 0 }),
          "yyyy-MM-dd",
        );
        params.set("startDate", mStart);
        params.set("endDate", mEnd);
      }

      params.set("limit", "500");
      params.set("page", "1");
    } else {
      params.set("page", String(page));
      params.set("limit", String(limit));

      if (dateFilterMode === "TODAY") {
        params.set("date", todayStr);
      } else if (dateFilterMode === "TOMORROW") {
        params.set("date", tomorrowStr);
      } else if (dateFilterMode === "CUSTOM") {
        params.set("date", customDate);
      } else {
        params.set("date", "ALL");
      }
    }

    if (statusFilter !== "ALL") {
      params.set("status", statusFilter);
    }

    if (sourceFilter !== "ALL") {
      params.set("source", sourceFilter);
    }

    if (searchTerm) {
      params.set("search", searchTerm);
    }

    fetchApi<AppointmentsApiResponse>(
      `/api/admin/appointments?${params.toString()}`,
    )
      .then((response) => {
        if (seq === reqSeq.current) {
          setAppointments(response.data || []);
          setMeta(
            response.meta || {
              total: 0,
              page,
              limit,
              totalPages: 1,
            },
          );
          setIsLoading(false);
          setIsRefreshing(false);
        }
      })
      .catch((err: unknown) => {
        if (seq === reqSeq.current) {
          setError((err as Error).message || "Failed to load appointments.");
          setIsLoading(false);
          setIsRefreshing(false);
        }
      });
  }, [
    viewMode,
    calendarViewType,
    calendarDate,
    page,
    limit,
    dateFilterMode,
    customDate,
    todayStr,
    tomorrowStr,
    statusFilter,
    sourceFilter,
    searchTerm,
    refreshTrigger,
    bookingRefreshTick,
    refreshTick,
    timezone,
  ]);

  const handleUpdateStatus = async (id: string, status: string) => {
    try {
      await fetchApi(`/api/admin/appointments/${id}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      handleRefresh();
    } catch (err: unknown) {
      setError((err as Error).message || "Failed to update status.");
    }
  };

  const promptCancelAppointment = (appt: Appointment) => {
    const formattedTime = (() => {
      try {
        return formatInTimeZone(
          parseISO(appt.startAt),
          timezone,
          "EEEE, MMM d, yyyy 'at' h:mm a",
        );
      } catch {
        return appt.startAt;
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
            <strong className="text-stone-900 font-semibold">{appt.customerName}</strong>?
          </p>
          <div className="bg-stone-50 rounded-2xl p-3.5 border border-stone-200/70 text-xs text-stone-600 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="font-medium text-stone-500">Date & Time:</span>
              <span className="font-semibold text-stone-800">{formattedTime}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="font-medium text-stone-500">Service:</span>
              <span className="font-semibold text-stone-800">{formatServiceSummary(appt)}</span>
            </div>
            {appt.partySize && appt.partySize > 1 ? (
              <div className="flex items-center justify-between">
                <span className="font-medium text-stone-500">Party Size:</span>
                <span className="font-semibold text-stone-800">{appt.partySize} guests</span>
              </div>
            ) : null}
            {appt.customerPhone ? (
              <div className="flex items-center justify-between">
                <span className="font-medium text-stone-500">Phone:</span>
                <span className="font-semibold text-stone-800">{appt.customerPhone}</span>
              </div>
            ) : null}
          </div>
          <p className="text-xs text-red-600 font-medium">
            This booking will be marked as Cancelled and the reserved time slot will be released.
          </p>
        </div>
      ),
      onConfirm: async () => {
        try {
          setConfirmDialog((prev) => ({ ...prev, isLoading: true }));
          await handleUpdateStatus(appt.id, "CANCELLED");
          setSelectedDetailAppt(null);
          setConfirmDialog((prev) => ({ ...prev, isOpen: false, isLoading: false }));
        } catch {
          setConfirmDialog((prev) => ({ ...prev, isLoading: false }));
        }
      },
    });
  };

  const promptNoShowAppointment = (appt: Appointment) => {
    const formattedTime = (() => {
      try {
        return formatInTimeZone(
          parseISO(appt.startAt),
          timezone,
          "EEEE, MMM d, yyyy 'at' h:mm a",
        );
      } catch {
        return appt.startAt;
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
            <strong className="text-stone-900 font-semibold">{appt.customerName}</strong> as No Show?
          </p>
          <div className="bg-stone-50 rounded-2xl p-3.5 border border-stone-200/70 text-xs text-stone-600 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="font-medium text-stone-500">Date & Time:</span>
              <span className="font-semibold text-stone-800">{formattedTime}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="font-medium text-stone-500">Service:</span>
              <span className="font-semibold text-stone-800">{formatServiceSummary(appt)}</span>
            </div>
          </div>
          <p className="text-xs text-orange-700 font-medium">
            This indicates that the customer did not arrive for their scheduled booking.
          </p>
        </div>
      ),
      onConfirm: async () => {
        try {
          setConfirmDialog((prev) => ({ ...prev, isLoading: true }));
          await handleUpdateStatus(appt.id, "NO_SHOW");
          setSelectedDetailAppt(null);
          setConfirmDialog((prev) => ({ ...prev, isOpen: false, isLoading: false }));
        } catch {
          setConfirmDialog((prev) => ({ ...prev, isLoading: false }));
        }
      },
    });
  };

  const handleClearAllFilters = () => {
    setSearchQuery("");
    setSearchTerm("");
    setStatusFilter("ALL");
    setSourceFilter("ALL");
    setDateFilterMode("ALL");
    setPage(1);
  };

  const isAnyFilterActive =
    searchQuery.trim() !== "" ||
    statusFilter !== "ALL" ||
    sourceFilter !== "ALL" ||
    dateFilterMode !== "ALL";

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "PENDING":
        return (
          <span className="bg-amber-50 text-amber-700 border border-amber-200/80 px-2 py-0.5 rounded-md text-[10px] font-medium">
            Pending
          </span>
        );
      case "CONFIRMED":
        return (
          <span className="bg-blue-50 text-blue-700 border border-blue-200/80 px-2 py-0.5 rounded-md text-[10px] font-medium">
            Confirmed
          </span>
        );
      case "CHECKED_IN":
        return (
          <span className="bg-purple-50 text-purple-700 border border-purple-200/80 px-2 py-0.5 rounded-md text-[10px] font-medium">
            Checked In
          </span>
        );
      case "CANCELLED":
        return (
          <span className="bg-rose-50 text-rose-700 border border-rose-200/80 px-2 py-0.5 rounded-md text-[10px] font-medium">
            Cancelled
          </span>
        );
      case "COMPLETED":
        return (
          <span className="bg-emerald-50 text-emerald-700 border border-emerald-200/80 px-2 py-0.5 rounded-md text-[10px] font-medium">
            Completed
          </span>
        );
      case "NO_SHOW":
        return (
          <span className="bg-slate-100 text-slate-700 border border-slate-200 px-2 py-0.5 rounded-md text-[10px] font-medium">
            No Show
          </span>
        );
      default:
        return (
          <span className="bg-slate-100 text-slate-700 border border-slate-200 px-2 py-0.5 rounded-md text-[10px] font-medium">
            {status}
          </span>
        );
    }
  };

  const getSourceBadge = (source?: string) => {
    if (source === "WALK_IN") {
      return (
        <span
          className="bg-purple-50 text-purple-700 border border-purple-200/70 px-1.5 py-0.5 rounded-md text-[10px] font-medium"
          title="Walk-in appointment"
        >
          Walk-in
        </span>
      );
    }
    return (
      <span
        className="bg-blue-50 text-blue-700 border border-blue-200/70 px-1.5 py-0.5 rounded-md text-[10px] font-medium"
        title="Online booking"
      >
        Online
      </span>
    );
  };

  const mobileActions: MobileFabAction[] = [
    {
      id: "new-appointment",
      label: "New Appointment",
      icon: Plus,
      variant: "primary",
      onClick: () => {
        setIsCreateAppointmentModalOpen(true);
      },
    },
    {
      id: "toggle-view",
      label: viewMode === "calendar" ? "Switch to List View" : "Switch to Calendar View",
      icon: viewMode === "calendar" ? List : CalendarDays,
      variant: "secondary",
      onClick: () => {
        setViewMode((prev) => (prev === "calendar" ? "list" : "calendar"));
      },
    },
    {
      id: "refresh-appointments",
      label: "Refresh Bookings",
      icon: RefreshCw,
      variant: "secondary",
      onClick: () => {
        handleRefresh();
      },
    },
  ];

  const mobileFilters: MobileFabFilterGroup[] = [
    {
      id: "date",
      title: "Date",
      value: dateFilterMode,
      activeLabel:
        dateFilterMode === "TODAY"
          ? "Today"
          : dateFilterMode === "TOMORROW"
          ? "Tomorrow"
          : dateFilterMode === "CUSTOM"
          ? format(parseISO(customDate), "MMM d")
          : undefined,
      options: [
        { value: "ALL", label: "All Bookings" },
        { value: "TODAY", label: "Today" },
        { value: "TOMORROW", label: "Tomorrow" },
        { value: "CUSTOM", label: `Pick Date (${format(parseISO(customDate), "MMM d, yyyy")})` },
      ],
      onChange: (val) => {
        if (val === "CUSTOM") {
          setIsCalendarOpen(true);
        } else {
          setDateFilterMode(val as "ALL" | "TODAY" | "TOMORROW" | "CUSTOM");
          if (val === "TODAY") setCalendarDate(todayStr);
          else if (val === "TOMORROW") setCalendarDate(tomorrowStr);
          setPage(1);
        }
      },
    },
    {
      id: "status",
      title: "Status",
      value: statusFilter,
      activeLabel: APPOINTMENT_STATUS_OPTIONS.find((o) => o.value === statusFilter)?.label,
      options: APPOINTMENT_STATUS_OPTIONS,
      onChange: (val) => {
        setStatusFilter(val);
        setPage(1);
      },
    },
    {
      id: "source",
      title: "Source",
      value: sourceFilter,
      activeLabel: APPOINTMENT_SOURCE_OPTIONS.find((o) => o.value === sourceFilter)?.label,
      options: APPOINTMENT_SOURCE_OPTIONS,
      onChange: (val) => {
        setSourceFilter(val);
        setPage(1);
      },
    },
  ];

  return (
    <div className={`space-y-3.5 ${viewMode === "calendar" ? "pb-0 md:pb-8" : "pb-8"}`}>
      {/* Header */}
      <AdminPageHeader badge="Schedule" title="Appointments">
        <div className="flex items-center gap-2">
          {/* Sliding View Switcher Toggle */}
          <div className="flex items-center p-0.5 bg-slate-100 rounded-xl border border-slate-200/80">
            <button
              type="button"
              onClick={() => setViewMode("list")}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                viewMode === "list"
                  ? "bg-white text-blue-600"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <List className="w-3.5 h-3.5" />
              <span>List</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode("calendar")}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                viewMode === "calendar"
                  ? "bg-white text-blue-600"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <CalendarDays className="w-3.5 h-3.5" />
              <span>Calendar</span>
            </button>
          </div>

          <button
            onClick={handleRefresh}
            disabled={isRefreshing || isLoading}
            className="hidden md:inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-slate-200/80 text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:border-slate-300 transition-colors shadow-2xs disabled:opacity-50 cursor-pointer"
            title="Refresh appointments"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 text-slate-500 ${isRefreshing ? "animate-spin" : ""}`}
            />
            <span>Refresh</span>
          </button>

          {/* New Appointment Button (Desktop only; on mobile it is in the + FAB) */}
          <button
            type="button"
            onClick={() => setIsCreateAppointmentModalOpen(true)}
            className="hidden md:inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 border border-transparent text-white text-xs font-semibold transition-colors shadow-2xs cursor-pointer"
            title="Create new appointment"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>New Appointment</span>
          </button>
        </div>
      </AdminPageHeader>

      {/* Filter / Search Toolbar (Single row, visible only in List View) */}
      {viewMode === "list" && (
        <div className="space-y-2">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5 sm:gap-3">
            {/* Left: Search input */}
            <div className="relative flex-1 max-w-full md:max-w-md">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 pointer-events-none stroke-[1.8]" />
              <input
                type="text"
                placeholder="Search customer, phone, notes..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full rounded-xl bg-white border border-slate-200/80 pl-9 pr-8 py-2 text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition-all font-medium"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 text-slate-400 hover:text-slate-600 rounded-md cursor-pointer"
                  aria-label="Clear search"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            {/* Right: Date Filter Buttons & Total count & Reset (Desktop) */}
            <div className="hidden md:flex flex-wrap items-center gap-1.5 sm:gap-2">
            <span className="text-xs font-medium text-slate-500 mr-0.5 shrink-0">
              Date:
            </span>

            <button
              type="button"
              onClick={() => {
                setDateFilterMode("ALL");
                setPage(1);
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer shadow-2xs ${
                dateFilterMode === "ALL"
                  ? "bg-blue-600 text-white"
                  : "bg-white text-slate-600 border border-slate-200/80 hover:bg-slate-50 hover:text-slate-900"
              }`}
            >
              All Bookings
            </button>

            <button
              type="button"
              onClick={() => {
                setDateFilterMode("TODAY");
                setCalendarDate(todayStr);
                setPage(1);
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer shadow-2xs ${
                dateFilterMode === "TODAY"
                  ? "bg-blue-600 text-white"
                  : "bg-white text-slate-600 border border-slate-200/80 hover:bg-slate-50 hover:text-slate-900"
              }`}
            >
              Today
            </button>

            <button
              type="button"
              onClick={() => {
                setDateFilterMode("TOMORROW");
                setCalendarDate(tomorrowStr);
                setPage(1);
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer shadow-2xs ${
                dateFilterMode === "TOMORROW"
                  ? "bg-blue-600 text-white"
                  : "bg-white text-slate-600 border border-slate-200/80 hover:bg-slate-50 hover:text-slate-900"
              }`}
            >
              Tomorrow
            </button>

            <button
              type="button"
              onClick={() => setIsCalendarOpen(true)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer inline-flex items-center gap-1.5 shadow-2xs ${
                dateFilterMode === "CUSTOM"
                  ? "bg-blue-600 text-white"
                  : "bg-white text-slate-600 border border-slate-200/80 hover:bg-slate-50 hover:text-slate-900"
              }`}
            >
              <CalendarIcon
                size={13}
                className={
                  dateFilterMode === "CUSTOM" ? "text-white" : "text-slate-400"
                }
              />
              <span>
                {dateFilterMode === "CUSTOM"
                  ? format(parseISO(customDate), "MMM d, yyyy")
                  : "Pick Date"}
              </span>
            </button>

            {/* Bookings count */}
            <div className="text-xs font-semibold text-slate-500 pl-2 shrink-0">
              {meta.total} {meta.total === 1 ? "booking" : "bookings"}
            </div>
          </div>
        </div>

        {/* Active Filter Chips & Reset */}
        {isAnyFilterActive && (
          <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
            <span className="text-slate-400 font-medium">Active filters:</span>
            {searchQuery && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white text-slate-700 font-semibold border border-slate-200/80 shadow-2xs">
                Search: &ldquo;{searchQuery}&rdquo;
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  className="hover:text-rose-600 cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            )}
            {dateFilterMode !== "ALL" && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white text-slate-700 font-semibold border border-slate-200/80 shadow-2xs">
                Date: {dateFilterMode === "TODAY" ? "Today" : dateFilterMode === "TOMORROW" ? "Tomorrow" : customDate}
                <button
                  type="button"
                  onClick={() => setDateFilterMode("ALL")}
                  className="hover:text-rose-600 cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            )}
            {statusFilter !== "ALL" && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white text-slate-700 font-semibold border border-slate-200/80 shadow-2xs">
                Status: {APPOINTMENT_STATUS_OPTIONS.find((o) => o.value === statusFilter)?.label}
                <button
                  type="button"
                  onClick={() => setStatusFilter("ALL")}
                  className="hover:text-rose-600 cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            )}
            {sourceFilter !== "ALL" && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white text-slate-700 font-semibold border border-slate-200/80 shadow-2xs">
                Source: {APPOINTMENT_SOURCE_OPTIONS.find((o) => o.value === sourceFilter)?.label}
                <button
                  type="button"
                  onClick={() => setSourceFilter("ALL")}
                  className="hover:text-rose-600 cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            )}
            <button
              type="button"
              onClick={handleClearAllFilters}
              className="text-blue-600 font-semibold hover:underline ml-auto cursor-pointer"
            >
              Reset all filters
            </button>
          </div>
        )}
      </div>
      )}

      <MiniCalendarModal
        isOpen={isCalendarOpen}
        onClose={() => setIsCalendarOpen(false)}
        selectedDate={customDate}
        todayDateStr={todayStr}
        onChange={(newDate) => {
          setCustomDate(newDate);
          setCalendarDate(newDate);
          if (newDate === todayStr) {
            setDateFilterMode("TODAY");
          } else if (newDate === tomorrowStr) {
            setDateFilterMode("TOMORROW");
          } else {
            setDateFilterMode("CUSTOM");
          }
          setPage(1);
          setIsCalendarOpen(false);
        }}
        title="Choose Booking Date"
      />

      {error && (
        <Alert
          type="error"
          message={error}
          action={
            <button
              type="button"
              onClick={handleRefresh}
              className="text-xs font-bold underline ml-2 cursor-pointer"
            >
              Try again
            </button>
          }
        />
      )}

      {/* Main View: Calendar View or Table / List Card */}
      {viewMode === "calendar" ? (
        <div className="-mx-4 -mb-20 md:mx-0 md:mb-0">
          <AppointmentCalendarView
            appointments={appointments}
            onSelectAppointment={(appt) => setSelectedDetailAppt(appt)}
            selectedDate={calendarDate}
            onDateChange={(newDateStr) => {
              setCalendarDate(newDateStr);
              if (dateFilterMode !== "ALL") {
                setCustomDate(newDateStr);
              }
            }}
            isLoading={isLoading}
            onRefresh={handleRefresh}
            statusFilter={statusFilter}
            sourceFilter={sourceFilter}
            searchTerm={searchTerm}
            onClearFilters={handleClearAllFilters}
            timezone={timezone}
            viewType={calendarViewType}
            onViewTypeChange={setCalendarViewType}
          />
        </div>
      ) : (
        <div className="bg-transparent md:bg-white md:rounded-xl md:border md:border-slate-200/80 md:shadow-2xs overflow-hidden">
        {isLoading ? (
          <div className="p-12 text-center text-sm font-semibold text-slate-500 bg-white rounded-xl border border-slate-200/80 shadow-2xs">
            <RefreshCw className="h-5 w-5 animate-spin mx-auto mb-2 text-blue-600" />
            Loading appointments...
          </div>
        ) : appointments.length === 0 ? (
          <div className="p-12 text-center bg-white rounded-xl border border-slate-200/80 shadow-2xs space-y-3">
            <div className="w-12 h-12 rounded-xl bg-slate-100 flex items-center justify-center text-slate-400 mx-auto">
              <CalendarIcon className="h-6 w-6" />
            </div>
            <div className="space-y-1">
              <h3 className="text-sm font-bold text-slate-900">
                No appointments found
              </h3>
              <p className="text-xs text-slate-500 max-w-sm mx-auto">
                {isAnyFilterActive
                  ? "No bookings match your current search and filter criteria. Try adjusting your filters."
                  : "No appointments have been scheduled yet."}
              </p>
            </div>
            {isAnyFilterActive && (
              <button
                type="button"
                onClick={handleClearAllFilters}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-50 text-xs font-semibold text-blue-700 hover:bg-blue-100 cursor-pointer transition-colors"
              >
                <FilterX className="h-3.5 w-3.5" />
                <span>Clear all filters</span>
              </button>
            )}
          </div>
        ) : (
          <>
            {/* Desktop Table View */}
            <div className="hidden md:block overflow-x-auto thin-scrollbar">
              <table className="w-full text-left text-xs border-collapse min-w-[960px]">
                <thead>
                  <tr className="bg-slate-50/80 text-[10px] font-medium text-slate-500 border-b border-slate-200/80">
                    <th className="py-2 px-2.5 whitespace-nowrap">Date</th>
                    <th className="py-2 px-2.5 whitespace-nowrap">Time</th>
                    <th className="py-2 px-2.5 whitespace-nowrap">Customer</th>
                    <th className="py-2 px-2.5 whitespace-nowrap">
                      <TableColumnFilter
                        title="Source"
                        value={sourceFilter}
                        onChange={(val) => {
                          setSourceFilter(val);
                          setPage(1);
                        }}
                        options={APPOINTMENT_SOURCE_OPTIONS}
                      />
                    </th>
                    <th className="py-2 px-2.5 whitespace-nowrap">Phone</th>
                    <th className="py-2 px-2.5 whitespace-nowrap">Service</th>
                    <th className="py-2 px-2.5 whitespace-nowrap">Price</th>
                    <th className="py-2 px-2.5 whitespace-nowrap">Duration</th>
                    <th className="py-2 px-2.5 whitespace-nowrap">
                      <TableColumnFilter
                        title="Status"
                        value={statusFilter}
                        onChange={(val) => {
                          setStatusFilter(val);
                          setPage(1);
                        }}
                        options={APPOINTMENT_STATUS_OPTIONS}
                      />
                    </th>
                    <th className="py-2 pl-2 pr-4 text-right whitespace-nowrap">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {appointments.map((appt) => (
                    <tr
                      key={appt.id}
                      onClick={() => setSelectedDetailAppt(appt)}
                      className="group hover:bg-slate-50/70 transition-colors cursor-pointer"
                    >
                        {/* 1. Date */}
                        <td className="py-2.5 px-2.5 align-middle whitespace-nowrap">
                          <span className="font-medium text-slate-600 text-[11px]">
                            {formatInTimeZone(
                              parseISO(appt.startAt),
                              timezone,
                              "EEE, MMM d, yyyy",
                            )}
                          </span>
                        </td>

                        {/* 2. Time */}
                        <td className="py-2.5 px-2.5 align-middle whitespace-nowrap">
                          <span className="font-semibold text-blue-600 text-[11px]">
                            {formatInTimeZone(
                              parseISO(appt.startAt),
                              timezone,
                              "h:mm a",
                            )}{" "}
                            –{" "}
                            {formatInTimeZone(
                              parseISO(appt.endAt),
                              timezone,
                              "h:mm a",
                            )}
                          </span>
                        </td>

                        {/* 3. Customer Name & Party */}
                        <td className="py-2.5 px-2.5 align-middle whitespace-nowrap max-w-[140px]">
                          <div
                            className="flex items-center gap-1.5 truncate"
                            title={appt.customerName}
                          >
                            <span className="font-medium text-slate-900 text-[12px] truncate">
                              {appt.customerName}
                            </span>
                            {appt.partySize && appt.partySize > 1 && (
                              <span
                                className="inline-flex items-center gap-1 text-[10px] font-semibold bg-purple-50 text-purple-700 px-1 py-0.2 rounded border border-purple-200/80 shrink-0"
                                title={`Group Booking: ${appt.partySize} guests`}
                              >
                                <Users size={10} className="shrink-0" />
                                <span>{appt.partySize}p</span>
                              </span>
                            )}
                          </div>
                        </td>

                        {/* 4. Source */}
                        <td className="py-2.5 px-2.5 align-middle whitespace-nowrap">
                          {getSourceBadge(appt.source)}
                        </td>

                        {/* 5. Phone */}
                        <td className="py-2.5 px-2.5 align-middle whitespace-nowrap">
                          <span className="text-slate-400 font-mono text-[11px]">
                            {appt.customerPhone}
                          </span>
                        </td>

                        {/* 6. Service */}
                        <td className="py-2.5 px-2.5 align-middle whitespace-nowrap max-w-[150px]">
                          <span
                            className="font-normal text-slate-600 text-[11px] truncate block"
                            title={formatServiceSummary(appt)}
                          >
                            {formatServiceSummary(appt)}
                          </span>
                        </td>

                        {/* 7. Price */}
                        <td className="py-2.5 px-2.5 align-middle whitespace-nowrap">
                          <span className="font-semibold text-slate-900 text-[12px]">
                            ${appt.priceSnapshot}
                          </span>
                        </td>

                        {/* 8. Duration */}
                        <td className="py-2.5 px-2.5 align-middle whitespace-nowrap">
                          <span className="text-slate-400 text-[11px]">
                            {appt.durationSnapshot} mins
                          </span>
                        </td>

                        {/* 9. Status */}
                        <td className="py-2.5 px-2.5 align-middle whitespace-nowrap">
                          {getStatusBadge(appt.status)}
                        </td>

                        {/* 10. Actions */}
                        <td
                          className="py-2.5 pl-2 pr-4 align-middle whitespace-nowrap text-right"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex items-center justify-end gap-1">
                            {appt.status === "PENDING" && (
                              <>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleUpdateStatus(appt.id, "CONFIRMED")
                                  }
                                  className="px-2 py-1 text-[11px] font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white transition-colors cursor-pointer shrink-0 shadow-2xs"
                                >
                                  Confirm
                                </button>
                                <button
                                  type="button"
                                  onClick={() => promptCancelAppointment(appt)}
                                  className="px-2 py-1 text-[11px] font-semibold rounded-lg bg-slate-100 hover:bg-rose-50 hover:text-rose-700 text-slate-700 transition-colors cursor-pointer shrink-0"
                                >
                                  Cancel
                                </button>
                              </>
                            )}

                            {appt.status === "CONFIRMED" && (
                              <>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleUpdateStatus(appt.id, "COMPLETED")
                                  }
                                  className="px-2 py-1 text-[11px] font-semibold rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200/60 transition-colors cursor-pointer shrink-0"
                                >
                                  Completed
                                </button>
                                <button
                                  type="button"
                                  onClick={() => promptCancelAppointment(appt)}
                                  className="px-2 py-1 text-[11px] font-semibold rounded-lg bg-slate-100 hover:bg-rose-50 hover:text-rose-700 text-slate-700 transition-colors cursor-pointer shrink-0"
                                >
                                  Cancel
                                </button>
                                <button
                                  type="button"
                                  onClick={() => promptNoShowAppointment(appt)}
                                  className="px-2 py-1 text-[11px] font-semibold rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors cursor-pointer shrink-0"
                                >
                                  No Show
                                </button>
                              </>
                            )}

                            {appt.status === "CHECKED_IN" && (
                              <>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleUpdateStatus(appt.id, "COMPLETED")
                                  }
                                  className="px-2 py-1 text-[11px] font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white transition-colors cursor-pointer shrink-0 shadow-2xs"
                                >
                                  Completed
                                </button>
                                <button
                                  type="button"
                                  onClick={() => promptCancelAppointment(appt)}
                                  className="px-2 py-1 text-[11px] font-semibold rounded-lg bg-slate-100 hover:bg-rose-50 hover:text-rose-700 text-slate-700 transition-colors cursor-pointer shrink-0"
                                >
                                  Cancel
                                </button>
                                <button
                                  type="button"
                                  onClick={() => promptNoShowAppointment(appt)}
                                  className="px-2 py-1 text-[11px] font-semibold rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors cursor-pointer shrink-0"
                                >
                                  No Show
                                </button>
                              </>
                            )}

                            <button
                              type="button"
                              onClick={() => setSelectedDetailAppt(appt)}
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold rounded-lg bg-slate-50 hover:bg-blue-50 hover:text-blue-600 hover:border-blue-200/80 text-slate-700 border border-slate-200/80 cursor-pointer shrink-0 transition-colors"
                              title="View full booking details"
                            >
                              <Eye size={12} className="shrink-0" />
                              <span>Detail</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Card View */}
            <div className="md:hidden space-y-2">
              {appointments.map((appt) => (
                <div
                  key={appt.id}
                  onClick={() => setSelectedDetailAppt(appt)}
                  className="bg-white rounded-xl p-3 space-y-1.5 hover:bg-slate-50/80 transition-colors cursor-pointer"
                >
                  {/* Row 1: Time, Date & Badges */}
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0 truncate">
                      <span className="font-semibold text-blue-600 text-xs sm:text-[13px] tracking-tight">
                        {formatInTimeZone(
                          parseISO(appt.startAt),
                          timezone,
                          "h:mm a",
                        )}{" "}
                        –{" "}
                        {formatInTimeZone(
                          parseISO(appt.endAt),
                          timezone,
                          "h:mm a",
                        )}
                      </span>
                      <span className="text-slate-300">•</span>
                      <span className="text-[11px] font-medium text-slate-500 truncate">
                        {formatInTimeZone(
                          parseISO(appt.startAt),
                          timezone,
                          "EEE, MMM d",
                        )}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {getSourceBadge(appt.source)}
                      {getStatusBadge(appt.status)}
                    </div>
                  </div>

                  {/* Row 2: Customer Name, Party Size, Phone & Price + Detail Button */}
                  <div className="flex items-center justify-between gap-2 pt-0.5 text-xs">
                    <div className="flex items-center gap-1.5 min-w-0 truncate">
                      <span className="font-semibold text-slate-900 text-xs sm:text-[13px] truncate">
                        {appt.customerName}
                      </span>
                      {appt.partySize && appt.partySize > 1 && (
                        <span
                          className="inline-flex items-center gap-0.5 text-[10px] font-bold bg-purple-50 text-purple-700 px-1.5 py-0.2 rounded border border-purple-200 shrink-0"
                          title={`Group Booking: ${appt.partySize} guests`}
                        >
                          <Users size={9} className="shrink-0" />
                          <span>{appt.partySize}p</span>
                        </span>
                      )}
                      {appt.customerPhone && (
                        <>
                          <span className="text-slate-300">•</span>
                          <span className="text-[11px] font-mono text-slate-500 truncate">
                            {appt.customerPhone}
                          </span>
                        </>
                      )}
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-bold text-slate-900 text-xs sm:text-sm">
                        ${appt.priceSnapshot}
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedDetailAppt(appt);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-lg bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200/80 cursor-pointer transition-colors"
                      >
                        <Eye size={12} className="text-slate-500" />
                        <span>Detail</span>
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Server-Side Pagination Bar */}
            {meta.total > 0 && (
              <div className="p-4 sm:p-5 bg-white rounded-xl border border-slate-200/80 md:border-0 md:border-t md:border-slate-100 md:rounded-none shadow-2xs md:shadow-none mt-2 md:mt-0 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs sm:text-sm">
                <div className="flex items-center gap-4 flex-wrap">
                  <span className="text-xs text-slate-500">
                    Showing{" "}
                    <strong className="text-slate-900 font-semibold">
                      {(meta.page - 1) * meta.limit + 1}
                    </strong>{" "}
                    to{" "}
                    <strong className="text-slate-900 font-semibold">
                      {Math.min(meta.page * meta.limit, meta.total)}
                    </strong>{" "}
                    of <strong className="text-slate-900 font-semibold">{meta.total}</strong>{" "}
                    bookings
                  </span>

                  <div className="flex items-center gap-2 pl-3 border-l border-slate-200">
                    <span className="text-xs text-slate-500 whitespace-nowrap">Rows per page:</span>
                    <Select
                      value={limit}
                      onValueChange={(val) => {
                        setLimit(Number(val));
                        setPage(1);
                      }}
                      dropdownPosition="top"
                      containerClassName="w-20"
                      className="py-1 px-2.5 text-xs font-semibold bg-slate-50 rounded-lg border border-slate-200/80"
                      menuClassName="w-24 min-w-[90px]"
                      options={[
                        { value: 10, label: "10" },
                        { value: 20, label: "20" },
                        { value: 50, label: "50" },
                      ]}
                    />
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    disabled={meta.page <= 1 || isLoading}
                    className="p-1.5 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                    aria-label="Previous page"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>

                  {Array.from({ length: meta.totalPages }, (_, i) => i + 1)
                    .filter((p) => {
                      return (
                        p === 1 ||
                        p === meta.totalPages ||
                        Math.abs(p - meta.page) <= 1
                      );
                    })
                    .map((p, idx, arr) => {
                      const prev = arr[idx - 1];
                      const showEllipsis = prev && p - prev > 1;

                      return (
                        <React.Fragment key={p}>
                          {showEllipsis && (
                            <span className="px-2 text-xs text-slate-400">...</span>
                          )}
                          <button
                            type="button"
                            onClick={() => setPage(p)}
                            className={`min-w-8 h-8 px-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                              p === meta.page
                                ? "bg-blue-600 text-white shadow-2xs"
                                : "bg-slate-50 text-slate-700 border border-slate-200/70 hover:bg-slate-100"
                            }`}
                          >
                            {p}
                          </button>
                        </React.Fragment>
                      );
                    })}

                  <button
                    type="button"
                    onClick={() =>
                      setPage((p) => Math.min(meta.totalPages, p + 1))
                    }
                    disabled={meta.page >= meta.totalPages || isLoading}
                    className="p-2 rounded-xl border border-stone-200 text-foreground hover:bg-stone-50 transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                    aria-label="Next page"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
      )}

      {/* Booking Detail Modal */}
      {selectedDetailAppt && (
        <div
          className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs z-50 flex items-center justify-center p-3 sm:p-4"
          onClick={() => setSelectedDetailAppt(null)}
        >
          <div
            className="bg-white rounded-xl p-5 sm:p-6 max-w-lg w-full max-h-[92vh] overflow-y-auto shadow-xl border border-slate-200/80 space-y-4 sm:space-y-5 animate-in fade-in zoom-in-95 duration-150"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="flex items-start justify-between pb-3.5 border-b border-slate-100">
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-base sm:text-lg font-bold text-slate-900">
                    {selectedDetailAppt.customerName}
                  </h3>
                  {Boolean(
                    (selectedDetailAppt.partySize &&
                      selectedDetailAppt.partySize > 1) ||
                      (selectedDetailAppt.guests &&
                        selectedDetailAppt.guests.length > 1),
                  ) && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold bg-purple-50 text-purple-700 px-2.5 py-0.5 rounded-full border border-purple-200/80">
                      <Users size={11} />{" "}
                      {selectedDetailAppt.partySize ||
                        selectedDetailAppt.guests?.length ||
                        2}{" "}
                      Guests
                    </span>
                  )}
                  {getSourceBadge(selectedDetailAppt.source)}
                  {getStatusBadge(selectedDetailAppt.status)}
                </div>

                <div className="text-xs text-slate-500 flex flex-wrap items-center gap-x-2.5 gap-y-1">
                  <span className="font-semibold text-slate-700">
                    {formatInTimeZone(
                      parseISO(selectedDetailAppt.startAt),
                      timezone,
                      "EEE, MMM d, yyyy",
                    )}{" "}
                    •{" "}
                    {formatInTimeZone(
                      parseISO(selectedDetailAppt.startAt),
                      timezone,
                      "h:mm a",
                    )}{" "}
                    –{" "}
                    {formatInTimeZone(
                      parseISO(selectedDetailAppt.endAt),
                      timezone,
                      "h:mm a",
                    )}
                  </span>
                  <span className="text-slate-300">•</span>
                  <a
                    href={`tel:${selectedDetailAppt.customerPhone}`}
                    className="hover:text-blue-600 transition-colors font-mono"
                  >
                    {selectedDetailAppt.customerPhone}
                  </a>
                  {selectedDetailAppt.customerEmail && (
                    <>
                      <span className="text-slate-300">•</span>
                      <a
                        href={`mailto:${selectedDetailAppt.customerEmail}`}
                        className="hover:text-blue-600 transition-colors"
                      >
                        {selectedDetailAppt.customerEmail}
                      </a>
                    </>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={() => setSelectedDetailAppt(null)}
                className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer shrink-0 ml-2"
                title="Close"
              >
                <X size={18} />
              </button>
            </div>

            {/* Services Header & Add/Edit Services Button */}
            <div className="flex items-center justify-between pt-1">
              <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                <Scissors size={14} className="text-blue-600" />
                <span>Selected Services</span>
              </div>
              <button
                type="button"
                onClick={() => setIsEditServicesModalOpen(true)}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-lg bg-blue-50 text-blue-700 hover:bg-blue-100 border border-blue-200/80 transition-colors cursor-pointer"
              >
                <Plus size={13} />
                <span>
                  {(!selectedDetailAppt.priceSnapshot || Number(selectedDetailAppt.priceSnapshot) === 0)
                    ? "Add Services"
                    : "Edit Services"}
                </span>
              </button>
            </div>

            {/* Zero-price / Missing service prompt banner */}
            {(!selectedDetailAppt.priceSnapshot || Number(selectedDetailAppt.priceSnapshot) === 0) && (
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
                    {Boolean(
                      (selectedDetailAppt.partySize &&
                        selectedDetailAppt.partySize > 1) ||
                        (selectedDetailAppt.guests &&
                          selectedDetailAppt.guests.length > 1),
                    ) && <th className="py-2.5 px-3">Guest</th>}
                    <th className="py-2.5 px-3">Service</th>
                    <th className="py-2.5 px-3 text-right">Duration</th>
                    <th className="py-2.5 px-3 text-right">Price</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {Boolean(
                    (selectedDetailAppt.partySize &&
                      selectedDetailAppt.partySize > 1) ||
                      (selectedDetailAppt.guests &&
                        selectedDetailAppt.guests.length > 1),
                  ) &&
                  selectedDetailAppt.guests &&
                  selectedDetailAppt.guests.length > 0 ? (
                    selectedDetailAppt.guests.map((guest, idx) => (
                      <tr
                        key={guest.id || idx}
                        className="hover:bg-slate-50/60 transition-colors"
                      >
                        <td className="py-2.5 px-3 font-semibold text-slate-900 whitespace-nowrap">
                          Guest {idx + 1}{" "}
                          {idx === 0 && (
                            <span className="text-[10px] text-slate-400 font-normal">
                              ({selectedDetailAppt.customerName})
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-slate-800">
                          {guest.services && guest.services.length > 0
                            ? guest.services
                                .map((s) => s.serviceNameSnapshot)
                                .join(", ")
                            : "Service"}
                        </td>
                        <td className="py-2.5 px-3 text-right text-slate-500 whitespace-nowrap">
                          {guest.totalDuration} mins
                        </td>
                        <td className="py-2.5 px-3 text-right font-semibold text-slate-900 whitespace-nowrap">
                          ${guest.totalPrice}
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr className="hover:bg-slate-50/60 transition-colors">
                      {Boolean(
                        (selectedDetailAppt.partySize &&
                          selectedDetailAppt.partySize > 1) ||
                          (selectedDetailAppt.guests &&
                            selectedDetailAppt.guests.length > 1),
                      ) && (
                        <td className="py-2.5 px-3 font-semibold text-slate-900 whitespace-nowrap">
                          All Guests
                        </td>
                      )}
                      <td className="py-2.5 px-3 text-slate-800">
                        {formatServiceSummary(selectedDetailAppt)}
                      </td>
                      <td className="py-2.5 px-3 text-right text-slate-500 whitespace-nowrap">
                        {selectedDetailAppt.durationSnapshot} mins
                      </td>
                      <td className="py-2.5 px-3 text-right font-semibold text-slate-900 whitespace-nowrap">
                        ${selectedDetailAppt.priceSnapshot}
                      </td>
                    </tr>
                  )}
                </tbody>
                <tfoot>
                  <tr className="bg-slate-50/90 font-bold text-slate-900 border-t border-slate-200/80">
                    <td
                      colSpan={
                        Boolean(
                          (selectedDetailAppt.partySize &&
                            selectedDetailAppt.partySize > 1) ||
                            (selectedDetailAppt.guests &&
                              selectedDetailAppt.guests.length > 1),
                        )
                          ? 2
                          : 1
                      }
                      className="py-2.5 px-3 text-left"
                    >
                      Total{" "}
                      {Boolean(
                        (selectedDetailAppt.partySize &&
                          selectedDetailAppt.partySize > 1) ||
                          (selectedDetailAppt.guests &&
                            selectedDetailAppt.guests.length > 1),
                      )
                        ? `(${selectedDetailAppt.partySize || selectedDetailAppt.guests?.length || 2} Guests)`
                        : ""}
                    </td>
                    <td className="py-2.5 px-3 text-right text-slate-500 font-medium">
                      {selectedDetailAppt.durationSnapshot} mins
                    </td>
                    <td className="py-2.5 px-3 text-right text-blue-600 text-sm">
                      ${selectedDetailAppt.priceSnapshot}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>

            {/* Customer Notes */}
            {selectedDetailAppt.notes && (
              <div className="text-xs text-slate-600 bg-slate-50 px-3.5 py-2.5 rounded-lg border border-slate-200/80 flex items-start gap-2">
                <FileText size={13} className="text-blue-600 shrink-0 mt-0.5" />
                <div>
                  <span className="font-semibold text-slate-700">Note:</span>{" "}
                  &quot;{selectedDetailAppt.notes}&quot;
                </div>
              </div>
            )}

            {/* Modal Actions Footer */}
            <div className="pt-3 border-t border-slate-100">
              {selectedDetailAppt.status === "PENDING" && (
                <div className="flex items-center gap-2 w-full">
                  <button
                    type="button"
                    onClick={() => {
                      handleUpdateStatus(selectedDetailAppt.id, "CONFIRMED");
                      setSelectedDetailAppt(null);
                    }}
                    className="flex-1 py-2 px-3 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white transition-colors cursor-pointer shadow-2xs text-center"
                  >
                    Confirm <span className="hidden sm:inline">Booking</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => promptCancelAppointment(selectedDetailAppt)}
                    className="flex-1 py-2 px-3 text-xs font-semibold rounded-lg bg-slate-100 hover:bg-rose-50 hover:text-rose-700 text-slate-700 transition-colors cursor-pointer text-center"
                  >
                    Cancel <span className="hidden sm:inline">Booking</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedDetailAppt(null)}
                    className="py-2 px-3.5 text-xs font-semibold rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors cursor-pointer text-center shrink-0"
                  >
                    Close
                  </button>
                </div>
              )}

              {selectedDetailAppt.status === "CONFIRMED" && (
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 w-full">
                  <div className="grid grid-cols-3 gap-2 flex-1 w-full sm:flex sm:items-center">
                    <button
                      type="button"
                      onClick={() => {
                        handleUpdateStatus(selectedDetailAppt.id, "COMPLETED");
                        setSelectedDetailAppt(null);
                      }}
                      className="py-2 px-2.5 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white transition-colors cursor-pointer shadow-2xs text-center"
                    >
                      Completed
                    </button>
                    <button
                      type="button"
                      onClick={() => promptCancelAppointment(selectedDetailAppt)}
                      className="py-2 px-2.5 text-xs font-semibold rounded-lg bg-slate-100 hover:bg-rose-50 hover:text-rose-700 text-slate-700 transition-colors cursor-pointer text-center"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => promptNoShowAppointment(selectedDetailAppt)}
                      className="py-2 px-2.5 text-xs font-semibold rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200/80 transition-colors cursor-pointer text-center"
                    >
                      No Show
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedDetailAppt(null)}
                    className="w-full sm:w-auto py-2 px-3.5 text-xs font-semibold rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors cursor-pointer text-center shrink-0"
                  >
                    Close
                  </button>
                </div>
              )}

              {selectedDetailAppt.status === "CHECKED_IN" && (
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 w-full">
                  <div className="grid grid-cols-3 gap-2 flex-1 w-full sm:flex sm:items-center">
                    <button
                      type="button"
                      onClick={() => {
                        handleUpdateStatus(selectedDetailAppt.id, "COMPLETED");
                        setSelectedDetailAppt(null);
                      }}
                      className="py-2 px-2.5 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white transition-colors cursor-pointer shadow-2xs text-center"
                    >
                      Completed
                    </button>
                    <button
                      type="button"
                      onClick={() => promptCancelAppointment(selectedDetailAppt)}
                      className="py-2 px-2.5 text-xs font-semibold rounded-lg bg-slate-100 hover:bg-rose-50 hover:text-rose-700 text-slate-700 transition-colors cursor-pointer text-center"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => promptNoShowAppointment(selectedDetailAppt)}
                      className="py-2 px-2.5 text-xs font-semibold rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200/80 transition-colors cursor-pointer text-center"
                    >
                      No Show
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedDetailAppt(null)}
                    className="w-full sm:w-auto py-2 px-3.5 text-xs font-semibold rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors cursor-pointer text-center shrink-0"
                  >
                    Close
                  </button>
                </div>
              )}

              {selectedDetailAppt.status !== "PENDING" &&
                selectedDetailAppt.status !== "CONFIRMED" &&
                selectedDetailAppt.status !== "CHECKED_IN" && (
                <div className="flex items-center justify-end w-full">
                  <button
                    type="button"
                    onClick={() => setSelectedDetailAppt(null)}
                    className="w-full sm:w-auto py-2 px-4 text-xs font-semibold rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors cursor-pointer text-center"
                  >
                    Close
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Edit Appointment Services Modal */}
      {selectedDetailAppt && (
        <EditAppointmentServicesModal
          isOpen={isEditServicesModalOpen}
          onClose={() => setIsEditServicesModalOpen(false)}
          appointmentId={selectedDetailAppt.id}
          appointmentCustomerName={selectedDetailAppt.customerName}
          currentServices={selectedDetailAppt.guests?.[0]?.services || []}
          onSuccess={(updated) => {
            setSelectedDetailAppt((prev) =>
              prev
                ? {
                    ...prev,
                    serviceNameSnapshot: updated.serviceNameSnapshot,
                    priceSnapshot: updated.priceSnapshot,
                    durationSnapshot: updated.durationSnapshot,
                    guests: updated.guests as unknown as AppointmentGuest[],
                  }
                : null
            );
            setAppointments((prev) =>
              prev.map((a) =>
                a.id === selectedDetailAppt.id
                  ? {
                      ...a,
                      serviceNameSnapshot: updated.serviceNameSnapshot,
                      priceSnapshot: updated.priceSnapshot,
                      durationSnapshot: updated.durationSnapshot,
                      guests: updated.guests as unknown as AppointmentGuest[],
                    }
                  : a
              )
            );
            handleRefresh();
          }}
        />
      )}

      {/* Receptionist / Admin Create Appointment Modal */}
      {isCreateAppointmentModalOpen && (
        <CreateAppointmentModal
          isOpen={isCreateAppointmentModalOpen}
          onClose={() => setIsCreateAppointmentModalOpen(false)}
          initialDate={calendarDate}
          onSuccess={() => {
            handleRefresh();
          }}
        />
      )}

      {/* Centered Confirmation Modal for Decisive Actions */}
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

      {/* Floating Action Button (FAB) Speed Dial for Mobile */}
      <AdminMobileFAB
        actions={mobileActions}
        filters={mobileFilters}
        onResetAllFilters={handleClearAllFilters}
      />
    </div>
  );
}

export default function AdminAppointmentsPage() {
  return (
    <React.Suspense
      fallback={
        <div className="space-y-3.5 pb-8">
          <AdminPageHeader badge="Schedule" title="Appointments" />
          <div className="p-12 text-center text-sm font-semibold text-slate-400 bg-white rounded-xl border border-slate-200/80 shadow-2xs">
            Loading appointments...
          </div>
        </div>
      }
    >
      <AppointmentsContent />
    </React.Suspense>
  );
}
