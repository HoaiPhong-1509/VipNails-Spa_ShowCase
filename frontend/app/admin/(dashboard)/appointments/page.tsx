"use client";

import * as React from "react";
import { useRouter, useSearchParams, usePathname } from "next/navigation";
import { fetchApi } from "../../../../lib/api-client";
import { Alert } from "../../../../components/ui/Alert";
import { Badge } from "../../../../components/ui/Badge";
import { Button } from "../../../../components/ui/Button";
import { EmptyState } from "../../../../components/ui/EmptyState";
import { SearchField } from "../../../../components/ui/SearchField";
import { SegmentedControl } from "../../../../components/ui/SegmentedControl";
import { MiniCalendarModal } from "../../../../components/ui/MiniCalendar";
import { Select } from "../../../../components/ui/Select";
import { AdminPageHeader } from "../../../../components/admin/AdminPageHeader";
import { TableColumnFilter } from "../../../../components/admin/TableColumnFilter";
import { AdminMobileFAB, type MobileFabAction, type MobileFabFilterGroup } from "../../../../components/admin/AdminMobileFAB";
import { AppointmentCalendarView } from "../../../../components/admin/appointments/AppointmentCalendarView";
import {
  AppointmentDetailModal,
  type AdminAppointmentDetail,
} from "../../../../components/admin/appointments/AppointmentDetailModal";
import { CreateAppointmentModal } from "../../../../components/admin/appointments/CreateAppointmentModal";
import {
  Calendar as CalendarIcon,
  CalendarDays,
  List,
  X,
  Users,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  FilterX,
  Plus,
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
import {
  formatAdminServiceLabel,
  getServiceDurationMinutes,
} from "../../../../lib/admin/appointment-display";

type Appointment = AdminAppointmentDetail;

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
  const [isCreateAppointmentModalOpen, setIsCreateAppointmentModalOpen] = React.useState(false);
  const [isLoading, setIsLoading] = React.useState(true);
  const [isRefreshing, setIsRefreshing] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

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
        return <Badge tone="warning" size="sm">Pending</Badge>;
      case "CONFIRMED":
        return <Badge tone="info" size="sm">Confirmed</Badge>;
      case "CHECKED_IN":
        return <Badge tone="info" size="sm">Checked In</Badge>;
      case "CANCELLED":
        return <Badge tone="danger" size="sm">Cancelled</Badge>;
      case "COMPLETED":
        return <Badge tone="success" size="sm">Completed</Badge>;
      case "NO_SHOW":
        return <Badge tone="neutral" size="sm">No Show</Badge>;
      default:
        return <Badge tone="neutral" size="sm">{status}</Badge>;
    }
  };

  const getSourceBadge = (source?: string) => {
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
          <SegmentedControl
            label="View mode"
            value={viewMode}
            onValueChange={(next) => setViewMode(next as "list" | "calendar")}
            options={[
              {
                value: "list",
                label: "List",
                accessory: <List className="w-3.5 h-3.5" aria-hidden="true" />,
              },
              {
                value: "calendar",
                label: "Calendar",
                accessory: <CalendarDays className="w-3.5 h-3.5" aria-hidden="true" />,
              },
            ]}
          />

          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={handleRefresh}
            disabled={isRefreshing || isLoading}
            className="hidden md:inline-flex"
            title="Refresh appointments"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 text-slate-500 ${isRefreshing ? "animate-spin" : ""}`}
            />
            <span>Refresh</span>
          </Button>

          {/* New Appointment Button (Desktop only; on mobile it is in the + FAB) */}
          <Button
            type="button"
            variant="accent"
            size="sm"
            onClick={() => setIsCreateAppointmentModalOpen(true)}
            className="hidden md:inline-flex"
            title="Create new appointment"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>New Appointment</span>
          </Button>
        </div>
      </AdminPageHeader>

      {/* Filter / Search Toolbar (Single row, visible only in List View) */}
      {viewMode === "list" && (
        <div className="space-y-2">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5 sm:gap-3">
            {/* Left: Search input */}
            <SearchField
              wrapperClassName="flex-1 max-w-full md:max-w-md"
              aria-label="Search customer, phone, notes"
              placeholder="Search customer, phone, notes..."
              value={searchQuery}
              onValueChange={setSearchQuery}
            />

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
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 font-semibold">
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
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 font-semibold">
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
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 font-semibold">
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
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 font-semibold">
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
        <div className="bg-transparent md:bg-white md:rounded-xl md:border md:border-slate-200/80 overflow-hidden">
        {isLoading ? (
          <div className="p-12 text-center text-sm font-semibold text-slate-500 bg-white rounded-xl border border-slate-200/80">
            <RefreshCw className="h-5 w-5 animate-spin mx-auto mb-2 text-blue-600" />
            Loading appointments...
          </div>
        ) : appointments.length === 0 ? (
          <div className="bg-white rounded-xl border border-slate-200/80">
            <EmptyState
              icon={<CalendarIcon className="h-6 w-6" />}
              title="No appointments found"
              description={
                isAnyFilterActive
                  ? "No bookings match your current search and filter criteria. Try adjusting your filters."
                  : "No appointments have been scheduled yet."
              }
              action={
                isAnyFilterActive ? (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={handleClearAllFilters}
                  >
                    <FilterX className="h-3.5 w-3.5" />
                    <span>Clear all filters</span>
                  </Button>
                ) : undefined
              }
            />
          </div>
        ) : (
          <>
            {/* Desktop Table View */}
            <div className="hidden md:block overflow-x-auto thin-scrollbar">
              <table className="w-full text-left text-xs border-collapse min-w-[820px]">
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
                    <th className="py-2 pl-2.5 pr-4 whitespace-nowrap">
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
                                className="inline-flex items-center gap-1 text-[10px] font-semibold bg-purple-50 text-purple-700 px-1 py-0.2 rounded shrink-0"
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
                          <span className="text-slate-500 text-[11px]">
                            {getServiceDurationMinutes(appt)} mins
                          </span>
                        </td>

                        {/* 9. Status */}
                        <td className="py-2.5 pl-2.5 pr-4 align-middle whitespace-nowrap">
                          {getStatusBadge(appt.status)}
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

                  {/* Row 2: Customer Name, Party Size, Phone & Price */}
                  <div className="flex items-center justify-between gap-2 pt-0.5 text-xs">
                    <div className="flex items-center gap-1.5 min-w-0 truncate">
                      <span className="font-semibold text-slate-900 text-xs sm:text-[13px] truncate">
                        {appt.customerName}
                      </span>
                      {appt.partySize && appt.partySize > 1 && (
                        <span
                          className="inline-flex items-center gap-0.5 text-[10px] font-bold bg-purple-50 text-purple-700 px-1.5 py-0.2 rounded shrink-0"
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
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Server-Side Pagination Bar */}
            {meta.total > 0 && (
              <div className="p-4 sm:p-5 bg-white rounded-xl border border-slate-200/80 md:border-0 md:border-t md:border-slate-100 md:rounded-none mt-2 md:mt-0 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs sm:text-sm">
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

      {/* Shared Booking Detail Modal */}
      <AppointmentDetailModal
        appointment={selectedDetailAppt}
        onClose={() => setSelectedDetailAppt(null)}
        onUpdated={handleRefresh}
        onAppointmentPatched={(updated) => {
          setSelectedDetailAppt(updated);
          setAppointments((prev) =>
            prev.map((a) => (a.id === updated.id ? updated : a)),
          );
        }}
        onError={(message) => setError(message)}
      />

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
          <div className="p-12 text-center text-sm font-semibold text-slate-400 bg-white rounded-xl border border-slate-200/80">
            Loading appointments...
          </div>
        </div>
      }
    >
      <AppointmentsContent />
    </React.Suspense>
  );
}
