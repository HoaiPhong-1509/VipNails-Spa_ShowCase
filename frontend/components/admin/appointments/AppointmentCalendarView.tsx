"use client";

import React from "react";
import { createPortal } from "react-dom";
import {
  format,
  parseISO,
  startOfWeek,
  endOfWeek,
  startOfMonth,
  endOfMonth,
  eachDayOfInterval,
  isSameMonth,
  addDays,
  subDays,
  addWeeks,
  subWeeks,
  addMonths,
  subMonths,
  addYears,
  subYears,
  differenceInMinutes,
  getDaysInMonth,
} from "date-fns";
import { formatInTimeZone, toZonedTime } from "date-fns-tz";
import {
  ChevronLeft,
  ChevronRight,
  Users,
  Eye,
  FilterX,
  Calendar as CalendarIcon,
  ListFilter,
  X,
} from "lucide-react";
import { Select } from "../../ui/Select";

export type CalendarAppointment = {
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
  guests?: Array<{
    id: string;
    guestIndex: number;
    totalDuration: number;
    totalPrice: string;
    services: Array<{
      id: string;
      serviceNameSnapshot: string;
      priceSnapshot: string;
      durationSnapshot: number;
    }>;
  }>;
};

export type CalendarViewType = "day" | "week" | "month" | "year";

interface AppointmentCalendarViewProps {
  appointments: CalendarAppointment[];
  onSelectAppointment: (appt: CalendarAppointment) => void;
  selectedDate: string; // YYYY-MM-DD
  onDateChange: (dateStr: string) => void;
  isLoading?: boolean;
  onRefresh?: () => void;
  statusFilter?: string;
  sourceFilter?: string;
  searchTerm?: string;
  onClearFilters?: () => void;
  timezone?: string;
  viewType?: CalendarViewType;
  onViewTypeChange?: (viewType: CalendarViewType) => void;
}

// Operating display range: 8:00 AM (480 mins) to 8:00 PM (1200 mins) = 12 hours
const START_HOUR = 8;
const END_HOUR = 20;
const TOTAL_HOURS = END_HOUR - START_HOUR;
const HOUR_HEIGHT_PX = 60; // 60px per hour => 1px per minute
const GRID_HEIGHT_PX = TOTAL_HOURS * HOUR_HEIGHT_PX;

const VIEW_TYPE_OPTIONS = [
  { value: "day", label: "Day" },
  { value: "week", label: "Week" },
  { value: "month", label: "Month" },
  { value: "year", label: "Year" },
];

interface PositionedEvent {
  appointment: CalendarAppointment;
  top: number;
  height: number;
  colIndex: number;
  totalCols: number;
}

const emptySubscribe = () => () => {};

export function AppointmentCalendarView({
  appointments,
  onSelectAppointment,
  selectedDate,
  onDateChange,
  isLoading = false,
  statusFilter = "ALL",
  sourceFilter = "ALL",
  searchTerm = "",
  onClearFilters,
  timezone = "America/New_York",
  viewType: controlledViewType,
  onViewTypeChange,
}: AppointmentCalendarViewProps) {
  // Controlled or uncontrolled view mode
  const [internalViewType, setInternalViewType] =
    React.useState<CalendarViewType>("month");
  const viewType = controlledViewType || internalViewType;
  const setViewType = (vt: CalendarViewType) => {
    if (onViewTypeChange) {
      onViewTypeChange(vt);
    } else {
      setInternalViewType(vt);
    }
  };

  const mounted = React.useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );

  // Bottom Sheet Day Detail Panel on mobile
  const [isDayDetailOpen, setIsDayDetailOpen] = React.useState(false);
  const [activeDayDetailKey, setActiveDayDetailKey] = React.useState<string>(
    selectedDate || "",
  );

  // Current active date reference in salon timezone
  const currentDate = React.useMemo(() => {
    try {
      if (!selectedDate || selectedDate === "ALL") {
        return toZonedTime(new Date(), timezone);
      }
      const parts = selectedDate.split("-").map(Number);
      if (
        parts.length === 3 &&
        !isNaN(parts[0]) &&
        !isNaN(parts[1]) &&
        !isNaN(parts[2])
      ) {
        return new Date(parts[0], parts[1] - 1, parts[2], 12, 0, 0);
      }
      return toZonedTime(new Date(), timezone);
    } catch {
      return toZonedTime(new Date(), timezone);
    }
  }, [selectedDate, timezone]);

  // Today in salon timezone
  const todayInSalon = React.useMemo(() => {
    try {
      return formatInTimeZone(new Date(), timezone, "yyyy-MM-dd");
    } catch {
      return format(new Date(), "yyyy-MM-dd");
    }
  }, [timezone]);

  // Calculate week start (Sunday) and end (Saturday)
  const weekStart = React.useMemo(() => {
    return startOfWeek(currentDate, { weekStartsOn: 0 });
  }, [currentDate]);

  const weekDays = React.useMemo(() => {
    return Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  }, [weekStart]);

  // Month grid calculation
  const monthStart = React.useMemo(() => {
    return startOfMonth(currentDate);
  }, [currentDate]);

  const monthEnd = React.useMemo(() => {
    return endOfMonth(currentDate);
  }, [currentDate]);

  const monthGridStart = React.useMemo(() => {
    return startOfWeek(monthStart, { weekStartsOn: 0 });
  }, [monthStart]);

  const monthGridEnd = React.useMemo(() => {
    return endOfWeek(monthEnd, { weekStartsOn: 0 });
  }, [monthEnd]);

  const monthGridDays = React.useMemo(() => {
    return eachDayOfInterval({ start: monthGridStart, end: monthGridEnd });
  }, [monthGridStart, monthGridEnd]);

  // Map appointments by salon date string YYYY-MM-DD
  const appointmentsByDateKey = React.useMemo(() => {
    const map = new Map<string, CalendarAppointment[]>();
    appointments.forEach((appt) => {
      try {
        const dKey = formatInTimeZone(
          parseISO(appt.startAt),
          timezone,
          "yyyy-MM-dd",
        );
        const list = map.get(dKey) || [];
        list.push(appt);
        map.set(dKey, list);
      } catch {
        // ignore corrupted timestamp
      }
    });

    map.forEach((list) => {
      list.sort(
        (a, b) =>
          new Date(a.startAt).getTime() - new Date(b.startAt).getTime(),
      );
    });

    return map;
  }, [appointments, timezone]);

  // Current time marker calculation (for today)
  const [now, setNow] = React.useState<Date>(new Date());
  React.useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60000);
    return () => clearInterval(timer);
  }, []);

  const currentMinutesFromStart = React.useMemo(() => {
    const nowZoned = toZonedTime(now, timezone);
    const hours = nowZoned.getHours();
    const minutes = nowZoned.getMinutes();
    const totalMinutes = hours * 60 + minutes;
    const startMinutes = START_HOUR * 60;
    return totalMinutes - startMinutes;
  }, [now, timezone]);

  const timezoneLabel = React.useMemo(() => {
    try {
      return formatInTimeZone(new Date(), timezone, "zzz");
    } catch {
      return "EST";
    }
  }, [timezone]);

  // Navigation handlers
  const handlePrev = () => {
    if (viewType === "year") {
      onDateChange(format(subYears(currentDate, 1), "yyyy-MM-dd"));
    } else if (viewType === "month") {
      onDateChange(format(subMonths(currentDate, 1), "yyyy-MM-dd"));
    } else if (viewType === "week") {
      onDateChange(format(subWeeks(currentDate, 1), "yyyy-MM-dd"));
    } else {
      onDateChange(format(subDays(currentDate, 1), "yyyy-MM-dd"));
    }
  };

  const handleNext = () => {
    if (viewType === "year") {
      onDateChange(format(addYears(currentDate, 1), "yyyy-MM-dd"));
    } else if (viewType === "month") {
      onDateChange(format(addMonths(currentDate, 1), "yyyy-MM-dd"));
    } else if (viewType === "week") {
      onDateChange(format(addWeeks(currentDate, 1), "yyyy-MM-dd"));
    } else {
      onDateChange(format(addDays(currentDate, 1), "yyyy-MM-dd"));
    }
  };

  const handleToday = () => {
    onDateChange(todayInSalon);
  };

  // Status visual styles (clean rounded, no border)
  const getEventStyle = (status: string) => {
    switch (status) {
      case "PENDING":
        return {
          bg: "bg-amber-100 hover:bg-amber-200/90 text-amber-950",
          accent: "bg-amber-500",
        };
      case "CONFIRMED":
        return {
          bg: "bg-blue-100 hover:bg-blue-200/90 text-blue-950",
          accent: "bg-blue-600",
        };
      case "CHECKED_IN":
        return {
          bg: "bg-purple-100 hover:bg-purple-200/90 text-purple-950",
          accent: "bg-purple-600",
        };
      case "COMPLETED":
        return {
          bg: "bg-emerald-100 hover:bg-emerald-200/90 text-emerald-950",
          accent: "bg-emerald-600",
        };
      case "CANCELLED":
        return {
          bg: "bg-rose-100/80 hover:bg-rose-200/90 text-rose-800 line-through opacity-70",
          accent: "bg-rose-400",
        };
      case "NO_SHOW":
        return {
          bg: "bg-slate-200/80 hover:bg-slate-300/80 text-slate-700 opacity-80",
          accent: "bg-slate-500",
        };
      default:
        return {
          bg: "bg-slate-100 hover:bg-slate-200 text-slate-800",
          accent: "bg-slate-400",
        };
    }
  };

  // Compute positioned events per day with overlap resolution
  const positionedEventsByDay = React.useMemo(() => {
    const map = new Map<string, PositionedEvent[]>();

    weekDays.forEach((day) => {
      const dateKey = format(day, "yyyy-MM-dd");

      // Find appointments on this day using salon timezone
      const dayAppts = appointments.filter((appt) => {
        try {
          const apptDateKey = formatInTimeZone(
            parseISO(appt.startAt),
            timezone,
            "yyyy-MM-dd",
          );
          return apptDateKey === dateKey;
        } catch {
          return false;
        }
      });

      // Sort by start time ascending, then duration descending
      dayAppts.sort((a, b) => {
        const timeA = new Date(a.startAt).getTime();
        const timeB = new Date(b.startAt).getTime();
        if (timeA !== timeB) return timeA - timeB;
        return (b.durationSnapshot || 30) - (a.durationSnapshot || 30);
      });

      // Cluster overlapping events to assign horizontal columns
      const clusters: Array<
        Array<{ appt: CalendarAppointment; startMin: number; endMin: number }>
      > = [];
      let currentCluster: Array<{
        appt: CalendarAppointment;
        startMin: number;
        endMin: number;
      }> = [];
      let clusterMaxEnd = -1;

      dayAppts.forEach((appt) => {
        try {
          const startZoned = toZonedTime(parseISO(appt.startAt), timezone);
          const endZoned = toZonedTime(parseISO(appt.endAt), timezone);
          const startHour = startZoned.getHours();
          const startMin =
            startHour * 60 + startZoned.getMinutes() - START_HOUR * 60;
          const duration = Math.max(
            15,
            differenceInMinutes(endZoned, startZoned) ||
              appt.durationSnapshot ||
              30,
          );
          const endMin = startMin + duration;

          if (currentCluster.length === 0 || startMin < clusterMaxEnd) {
            currentCluster.push({ appt, startMin, endMin });
            clusterMaxEnd = Math.max(clusterMaxEnd, endMin);
          } else {
            clusters.push(currentCluster);
            currentCluster = [{ appt, startMin, endMin }];
            clusterMaxEnd = endMin;
          }
        } catch {
          // ignore corrupted timestamps
        }
      });

      if (currentCluster.length > 0) {
        clusters.push(currentCluster);
      }

      // Calculate position for each event within clusters
      const positioned: PositionedEvent[] = [];

      clusters.forEach((cluster) => {
        const columns: Array<Array<{ endMin: number }>> = [];

        cluster.forEach(({ appt, startMin, endMin }) => {
          let placedCol = -1;
          for (let i = 0; i < columns.length; i++) {
            const last = columns[i][columns[i].length - 1];
            if (last.endMin <= startMin) {
              columns[i].push({ endMin });
              placedCol = i;
              break;
            }
          }
          if (placedCol === -1) {
            columns.push([{ endMin }]);
            placedCol = columns.length - 1;
          }

          const topPx = Math.max(
            0,
            Math.min(GRID_HEIGHT_PX - 20, (startMin / 60) * HOUR_HEIGHT_PX),
          );
          const durationMins = Math.max(15, endMin - startMin);
          const heightPx = Math.max(
            22,
            Math.min(
              GRID_HEIGHT_PX - topPx,
              (durationMins / 60) * HOUR_HEIGHT_PX,
            ),
          );

          positioned.push({
            appointment: appt,
            top: topPx,
            height: heightPx,
            colIndex: placedCol,
            totalCols: 1, // updated below
          });
        });

        // Set totalCols for the cluster
        const total = Math.max(1, columns.length);
        cluster.forEach(({ appt }) => {
          const item = positioned.find((p) => p.appointment.id === appt.id);
          if (item) item.totalCols = total;
        });
      });

      map.set(dateKey, positioned);
    });

    return map;
  }, [weekDays, appointments, timezone]);

  // Selected day appointments for Mobile Day View / Desktop Day View
  const selectedDayKey = format(currentDate, "yyyy-MM-dd");
  const selectedDayEvents = positionedEventsByDay.get(selectedDayKey) || [];

  // Active detail appointments for the mobile bottom sheet
  const activeDetailDateStr = activeDayDetailKey || selectedDayKey;
  const activeDayBookings =
    appointmentsByDateKey.get(activeDetailDateStr) || [];
  const activeDayDate = React.useMemo(() => {
    try {
      const parts = activeDetailDateStr.split("-").map(Number);
      if (
        parts.length === 3 &&
        !isNaN(parts[0]) &&
        !isNaN(parts[1]) &&
        !isNaN(parts[2])
      ) {
        return new Date(parts[0], parts[1] - 1, parts[2], 12, 0, 0);
      }
      return currentDate;
    } catch {
      return currentDate;
    }
  }, [activeDetailDateStr, currentDate]);

  const isAnyFilterActive =
    searchTerm.trim() !== "" || statusFilter !== "ALL" || sourceFilter !== "ALL";

  // Navigation Title text depending on active viewType
  const navigationTitle = React.useMemo(() => {
    if (viewType === "year") {
      return format(currentDate, "yyyy");
    }
    if (viewType === "month") {
      return format(currentDate, "MMMM yyyy");
    }
    if (viewType === "week") {
      const startLabel = format(weekStart, "MMM d");
      const endLabel = format(addDays(weekStart, 6), "MMM d, yyyy");
      return `${startLabel} – ${endLabel}`;
    }
    return format(currentDate, "EEE, MMM d, yyyy");
  }, [viewType, currentDate, weekStart]);

  // Year View: 12 months array
  const yearNumber = currentDate.getFullYear();
  const monthsInYear = React.useMemo(() => {
    return Array.from({ length: 12 }, (_, m) => new Date(yearNumber, m, 1));
  }, [yearNumber]);

  return (
    <div className="bg-white rounded-none md:rounded-2xl border-0 md:border md:border-slate-200/90 shadow-none md:shadow-2xs overflow-hidden flex flex-col min-h-[calc(100vh-140px)] md:min-h-0">
      {/* 1. CALENDAR TOP NAVIGATION BAR */}
      <div className="px-2.5 sm:px-5 py-2.5 sm:py-3 border-b border-slate-100 flex items-center justify-between gap-2 bg-white">
        {/* Left: Navigation Controls & Date/Period Label */}
        <div className="flex items-center gap-1.5 sm:gap-2.5 min-w-0 flex-1">
          <button
            type="button"
            onClick={handleToday}
            className="px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200/80 transition-colors shadow-none cursor-pointer shrink-0"
          >
            Today
          </button>

          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={handlePrev}
              className="p-1 sm:p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors cursor-pointer"
              aria-label="Previous period"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleNext}
              className="p-1 sm:p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors cursor-pointer"
              aria-label="Next period"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <h2
            title={navigationTitle}
            className="text-xs sm:text-base font-bold text-slate-900 tracking-tight truncate min-w-0"
          >
            {navigationTitle}
          </h2>

          {isAnyFilterActive && (
            <span className="hidden lg:inline-flex items-center gap-1 text-[11px] font-medium bg-amber-50 text-amber-700 px-2 py-0.5 rounded-md border border-amber-200 shrink-0">
              <ListFilter className="w-3 h-3" />
              <span>Filters Active</span>
            </span>
          )}
        </div>

        {/* Right: Legend (Desktop) & View Mode Select (Day, Week, Month, Year) */}
        <div className="flex items-center justify-end gap-2.5 shrink-0">
          {/* Status Color Legend (Desktop) */}
          <div className="hidden xl:flex items-center gap-2 text-[11px] text-slate-500 pr-2 border-r border-slate-100">
            <span className="flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-amber-500" /> Pending
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-blue-600" /> Confirmed
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-emerald-600" /> Completed
            </span>
          </div>

          {/* Unified View Mode Select: Desktop dropdown / Mobile bottom sheet */}
          <div className="w-24 sm:w-32 shrink-0">
            <Select
              value={viewType}
              onValueChange={(val) => setViewType(val as CalendarViewType)}
              options={VIEW_TYPE_OPTIONS}
              dropdownAlign="right"
              className="py-1.5 px-2.5 sm:px-3 text-xs font-semibold bg-white border border-slate-200/80 shadow-none rounded-lg text-slate-800"
            />
          </div>
        </div>
      </div>

      {/* 2. DESKTOP VIEWS (hidden md:block) */}
      <div className="hidden md:block overflow-x-auto relative">
        {viewType === "year" ? (
          /* DESKTOP YEAR VIEW */
          <div className="p-6 bg-white select-none">
            <div className="grid grid-cols-4 gap-6 max-w-6xl mx-auto">
              {monthsInYear.map((monthDate, mIdx) => {
                const daysInMonth = getDaysInMonth(monthDate);
                const firstDayOffset = startOfMonth(monthDate).getDay();
                const blanks = Array.from(
                  { length: firstDayOffset },
                  (_, i) => i,
                );
                const days = Array.from(
                  { length: daysInMonth },
                  (_, i) => i + 1,
                );

                return (
                  <div
                    key={mIdx}
                    className="p-3 rounded-xl border border-slate-200/70 hover:border-blue-300 transition-all bg-white hover:shadow-xs"
                  >
                    {/* Month Header */}
                    <button
                      type="button"
                      onClick={() => {
                        onDateChange(format(monthDate, "yyyy-MM-dd"));
                        setViewType("month");
                      }}
                      className="text-xs font-bold text-slate-800 hover:text-blue-600 mb-2 w-full text-left cursor-pointer"
                    >
                      {format(monthDate, "MMMM")}
                    </button>

                    {/* Weekday headers */}
                    <div className="grid grid-cols-7 text-center mb-1">
                      {["S", "M", "T", "W", "T", "F", "S"].map((d, i) => (
                        <span
                          key={i}
                          className="text-[9px] font-bold text-slate-400"
                        >
                          {d}
                        </span>
                      ))}
                    </div>

                    {/* Day Grid */}
                    <div className="grid grid-cols-7 gap-y-1 text-center">
                      {blanks.map((b) => (
                        <div key={`blank-${b}`} className="h-6" />
                      ))}
                      {days.map((d) => {
                        const dKey = format(
                          new Date(yearNumber, mIdx, d),
                          "yyyy-MM-dd",
                        );
                        const isCurrentDay = dKey === todayInSalon;
                        const isSelected = dKey === selectedDayKey;
                        const count = (
                          appointmentsByDateKey.get(dKey) || []
                        ).length;

                        return (
                          <button
                            key={d}
                            type="button"
                            onClick={() => {
                              onDateChange(dKey);
                              setViewType("month");
                            }}
                            className={`h-6 flex flex-col items-center justify-center rounded text-[10px] cursor-pointer transition-colors relative ${
                              isSelected
                                ? "bg-blue-50 text-blue-600 font-bold"
                                : "hover:bg-slate-100 text-slate-700"
                            }`}
                          >
                            {isCurrentDay ? (
                              <span className="w-4 h-4 rounded-full bg-blue-600 text-white font-bold text-[9px] flex items-center justify-center">
                                {d}
                              </span>
                            ) : (
                              <span>{d}</span>
                            )}
                            {count > 0 && !isCurrentDay && (
                              <span className="w-1 h-1 rounded-full bg-blue-600 -mt-0.5" />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : viewType === "month" ? (
          /* DESKTOP MONTH VIEW TABLE GRID */
          <div className="min-w-[840px] select-none">
            {/* Header: Day Columns */}
            <div className="grid grid-cols-7 border-b border-slate-200/80 bg-white sticky top-0 z-20 shadow-xs">
              {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map(
                (dayName, idx) => (
                  <div
                    key={idx}
                    className="py-2.5 text-center border-r border-slate-100 last:border-r-0 text-xs font-bold text-slate-600 uppercase tracking-wider"
                  >
                    {dayName}
                  </div>
                ),
              )}
            </div>

            {/* Month Day Cells */}
            <div className="grid grid-cols-7 bg-white">
              {monthGridDays.map((day) => {
                const dateStr = format(day, "yyyy-MM-dd");
                const isCurrentMonth = isSameMonth(day, currentDate);
                const isCurrentDay = dateStr === todayInSalon;
                const isSelected = dateStr === selectedDayKey;
                const isSunday = day.getDay() === 0;
                const dayAppts = appointmentsByDateKey.get(dateStr) || [];
                const maxDesktopChips = 3;
                const visibleChips = dayAppts.slice(0, maxDesktopChips);
                const remaining = dayAppts.length - maxDesktopChips;

                return (
                  <div
                    key={dateStr}
                    onClick={() => onDateChange(dateStr)}
                    className={`min-h-[110px] p-2 border-r border-b border-slate-100 flex flex-col justify-between transition-colors cursor-pointer ${
                      !isCurrentMonth
                        ? "bg-slate-50/40"
                        : isSunday
                        ? "bg-slate-50/20"
                        : "bg-white"
                    } ${
                      isSelected
                        ? "ring-2 ring-inset ring-blue-500/80 bg-blue-50/10"
                        : "hover:bg-slate-50/60"
                    }`}
                  >
                    {/* Top Row: Date Number and Closed tag */}
                    <div className="flex items-center justify-between mb-1.5">
                      {isCurrentDay ? (
                        <span className="w-6 h-6 rounded-full bg-blue-600 text-white font-bold text-xs flex items-center justify-center shadow-xs">
                          {format(day, "d")}
                        </span>
                      ) : (
                        <span
                          className={`text-xs font-semibold ${
                            !isCurrentMonth
                              ? "text-slate-300"
                              : isSelected
                              ? "text-blue-600 font-bold"
                              : "text-slate-700"
                          }`}
                        >
                          {format(day, "d")}
                        </span>
                      )}

                      {isSunday ? (
                        <span className="text-[10px] font-medium text-slate-400">
                          Closed
                        </span>
                      ) : dayAppts.length > 0 ? (
                        <span className="text-[10px] font-semibold text-slate-400">
                          {dayAppts.length}
                        </span>
                      ) : null}
                    </div>

                    {/* Bookings Chips */}
                    <div className="space-y-1 flex-1 overflow-hidden">
                      {visibleChips.map((appt) => {
                        const style = getEventStyle(appt.status);
                        return (
                          <div
                            key={appt.id}
                            onClick={(e) => {
                              e.stopPropagation();
                              onSelectAppointment(appt);
                            }}
                            title={`${appt.customerName} - ${formatInTimeZone(parseISO(appt.startAt), timezone, "h:mm a")} (${appt.serviceNameSnapshot})`}
                            className={`rounded px-1.5 py-0.5 text-[11px] font-semibold truncate leading-tight cursor-pointer shadow-2xs hover:shadow-xs transition-transform hover:scale-[1.01] ${style.bg}`}
                          >
                            <span className="font-medium mr-1 opacity-80">
                              {formatInTimeZone(
                                parseISO(appt.startAt),
                                timezone,
                                "h:mm a",
                              )}
                            </span>
                            <span>{appt.customerName}</span>
                          </div>
                        );
                      })}

                      {remaining > 0 && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onDateChange(dateStr);
                            setViewType("day");
                          }}
                          className="text-[11px] font-bold text-blue-600 hover:text-blue-800 hover:underline block text-left pt-0.5 cursor-pointer"
                        >
                          +{remaining} more
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : viewType === "week" ? (
          /* DESKTOP WEEK VIEW TABLE GRID */
          <div className="min-w-[840px] select-none">
            {/* Header: Day Columns */}
            <div className="grid grid-cols-[64px_repeat(7,1fr)] border-b border-slate-200/80 sticky top-0 bg-white z-20 shadow-xs">
              <div
                suppressHydrationWarning
                className="p-2 border-r border-slate-100 flex items-center justify-center text-[10px] text-slate-400 font-medium"
              >
                {timezoneLabel}
              </div>
              {weekDays.map((day) => {
                const isCurrentDay = format(day, "yyyy-MM-dd") === todayInSalon;
                const isSelected = format(day, "yyyy-MM-dd") === selectedDayKey;
                const isSunday = day.getDay() === 0;

                return (
                  <div
                    key={day.toISOString()}
                    onClick={() => onDateChange(format(day, "yyyy-MM-dd"))}
                    className={`py-2 px-1 text-center border-r border-slate-100 last:border-r-0 cursor-pointer transition-colors ${
                      isSelected
                        ? "bg-blue-50/40"
                        : isSunday
                        ? "bg-slate-50/50"
                        : "hover:bg-slate-50/60"
                    }`}
                  >
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      {format(day, "EEE")}
                    </div>
                    <div className="flex items-center justify-center mt-0.5">
                      <span
                        className={`text-sm w-7 h-7 flex items-center justify-center rounded-full font-bold ${
                          isCurrentDay
                            ? "bg-blue-600 text-white shadow-xs"
                            : isSelected
                            ? "border border-blue-600 text-blue-600"
                            : "text-slate-800"
                        }`}
                      >
                        {format(day, "d")}
                      </span>
                    </div>
                    {isSunday && (
                      <span className="text-[9px] font-medium text-slate-400 block -mt-0.5">
                        Closed
                      </span>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Time Body Grid */}
            <div
              className="grid grid-cols-[64px_repeat(7,1fr)] relative"
              style={{ height: `${GRID_HEIGHT_PX}px` }}
            >
              {/* Hour Labels Column */}
              <div className="border-r border-slate-100 select-none">
                {Array.from({ length: TOTAL_HOURS }, (_, i) => {
                  const hour = START_HOUR + i;
                  const displayTime = format(
                    new Date().setHours(hour, 0, 0, 0),
                    "h a",
                  );
                  return (
                    <div
                      key={hour}
                      className="border-b border-slate-100 text-[11px] text-slate-400 font-mono text-right pr-2 pt-1"
                      style={{ height: `${HOUR_HEIGHT_PX}px` }}
                    >
                      {displayTime}
                    </div>
                  );
                })}
              </div>

              {/* 7 Day Columns */}
              {weekDays.map((day) => {
                const dateKey = format(day, "yyyy-MM-dd");
                const dayEvents = positionedEventsByDay.get(dateKey) || [];
                const isCurrentDay = dateKey === todayInSalon;
                const isSelected = dateKey === selectedDayKey;
                const isSunday = day.getDay() === 0;

                return (
                  <div
                    key={dateKey}
                    className={`border-r border-slate-100 last:border-r-0 relative transition-colors ${
                      isSelected
                        ? "bg-blue-50/15"
                        : isSunday
                        ? "bg-slate-50/25"
                        : "bg-white"
                    }`}
                  >
                    {/* Horizontal hour lines */}
                    {Array.from({ length: TOTAL_HOURS }, (_, i) => (
                      <div
                        key={i}
                        className="border-b border-slate-100/70 w-full"
                        style={{ height: `${HOUR_HEIGHT_PX}px` }}
                      />
                    ))}

                    {/* Current Time Indicator Red Line (only on today's column) */}
                    {isCurrentDay &&
                      currentMinutesFromStart >= 0 &&
                      currentMinutesFromStart <= TOTAL_HOURS * 60 && (
                        <div
                          className="absolute left-0 right-0 z-30 pointer-events-none flex items-center"
                          style={{
                            top: `${(currentMinutesFromStart / 60) * HOUR_HEIGHT_PX}px`,
                          }}
                        >
                          <div className="w-2 h-2 rounded-full bg-red-500 -ml-1" />
                          <div className="h-0.5 bg-red-500 w-full" />
                        </div>
                      )}

                    {/* Positioned Events */}
                    {dayEvents.map((ev) => {
                      const appt = ev.appointment;
                      const style = getEventStyle(appt.status);
                      const widthPercent = 100 / ev.totalCols;
                      const leftPercent = ev.colIndex * widthPercent;

                      return (
                        <div
                          key={appt.id}
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectAppointment(appt);
                          }}
                          style={{
                            top: `${ev.top}px`,
                            height: `${ev.height}px`,
                            left: `calc(${leftPercent}% + 2px)`,
                            width: `calc(${widthPercent}% - 4px)`,
                          }}
                          className={`absolute z-10 rounded p-1.5 text-left overflow-hidden transition-all cursor-pointer shadow-2xs hover:shadow-md hover:z-30 hover:scale-[1.01] ${style.bg}`}
                        >
                          {/* Row 1: Time & Guests */}
                          <div className="flex items-center justify-between text-[10px] font-semibold leading-tight">
                            <span className="truncate">
                              {formatInTimeZone(
                                parseISO(appt.startAt),
                                timezone,
                                "h:mm a",
                              )}
                            </span>
                            {appt.partySize && appt.partySize > 1 && (
                              <span className="inline-flex items-center gap-0.5 text-[9px] bg-purple-100 text-purple-700 px-1 rounded shrink-0">
                                <Users className="w-2.5 h-2.5" />
                                {appt.partySize}
                              </span>
                            )}
                          </div>

                          {/* Row 2: Customer Name */}
                          <div className="font-bold text-xs truncate leading-tight mt-0.5">
                            {appt.customerName}
                          </div>

                          {/* Row 3: Service Snapshot & Price */}
                          {ev.height >= 48 && (
                            <div className="text-[10px] text-slate-600 truncate mt-0.5 flex items-center justify-between">
                              <span className="truncate">
                                {appt.serviceNameSnapshot}
                              </span>
                              <span className="font-semibold shrink-0 ml-1">
                                ${appt.priceSnapshot}
                              </span>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          /* DESKTOP DAY VIEW */
          <div className="max-w-3xl mx-auto select-none p-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  {format(currentDate, "EEEE, MMMM d, yyyy")}
                </h3>
                <span className="text-xs text-slate-500">
                  {selectedDayEvents.length} booking
                  {selectedDayEvents.length === 1 ? "" : "s"} scheduled
                </span>
              </div>
              <button
                type="button"
                onClick={() => setViewType("week")}
                className="text-xs font-semibold text-blue-600 hover:underline cursor-pointer"
              >
                Back to Week View
              </button>
            </div>

            <div
              className="grid grid-cols-[64px_1fr] relative border border-slate-200/80 rounded-xl overflow-hidden bg-white shadow-2xs"
              style={{ height: `${GRID_HEIGHT_PX}px` }}
            >
              {/* Hour Labels */}
              <div className="border-r border-slate-100 select-none">
                {Array.from({ length: TOTAL_HOURS }, (_, i) => {
                  const hour = START_HOUR + i;
                  const displayTime = format(
                    new Date().setHours(hour, 0, 0, 0),
                    "h a",
                  );
                  return (
                    <div
                      key={hour}
                      className="border-b border-slate-100 text-[11px] text-slate-400 font-mono text-right pr-2 pt-1"
                      style={{ height: `${HOUR_HEIGHT_PX}px` }}
                    >
                      {displayTime}
                    </div>
                  );
                })}
              </div>

              {/* Day Event Column */}
              <div className="relative">
                {/* Horizontal hour lines */}
                {Array.from({ length: TOTAL_HOURS }, (_, i) => (
                  <div
                    key={i}
                    className="border-b border-slate-100/80 w-full"
                    style={{ height: `${HOUR_HEIGHT_PX}px` }}
                  />
                ))}

                {/* Red line for current time */}
                {selectedDayKey === todayInSalon &&
                  currentMinutesFromStart >= 0 &&
                  currentMinutesFromStart <= TOTAL_HOURS * 60 && (
                    <div
                      className="absolute left-0 right-0 z-30 pointer-events-none flex items-center"
                      style={{
                        top: `${(currentMinutesFromStart / 60) * HOUR_HEIGHT_PX}px`,
                      }}
                    >
                      <div className="w-2 h-2 rounded-full bg-red-500 -ml-1" />
                      <div className="h-0.5 bg-red-500 w-full" />
                    </div>
                  )}

                {/* Events */}
                {selectedDayEvents.map((ev) => {
                  const appt = ev.appointment;
                  const style = getEventStyle(appt.status);
                  const widthPercent = 100 / ev.totalCols;
                  const leftPercent = ev.colIndex * widthPercent;

                  return (
                    <div
                      key={appt.id}
                      onClick={() => onSelectAppointment(appt)}
                      style={{
                        top: `${ev.top}px`,
                        height: `${ev.height}px`,
                        left: `calc(${leftPercent}% + 2px)`,
                        width: `calc(${widthPercent}% - 4px)`,
                      }}
                      className={`absolute z-10 rounded px-3 py-1.5 text-left overflow-hidden transition-all cursor-pointer shadow-xs hover:shadow-md hover:z-30 hover:scale-[1.01] ${style.bg}`}
                    >
                      <div className="flex items-center justify-between text-xs font-semibold">
                        <span>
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
                        <span className="font-bold">${appt.priceSnapshot}</span>
                      </div>
                      <div className="font-bold text-sm text-slate-900 truncate mt-0.5">
                        {appt.customerName}
                      </div>
                      <div className="text-xs text-slate-600 truncate mt-0.5">
                        {appt.serviceNameSnapshot}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* 3. MOBILE VIEWS (block md:hidden) */}
      <div className="block md:hidden">
        {viewType === "year" ? (
          /* MOBILE YEAR VIEW */
          <div className="p-3 bg-white select-none">
            <div className="grid grid-cols-2 gap-3">
              {monthsInYear.map((monthDate, mIdx) => {
                const daysInMonth = getDaysInMonth(monthDate);
                const firstDayOffset = startOfMonth(monthDate).getDay();
                const blanks = Array.from(
                  { length: firstDayOffset },
                  (_, i) => i,
                );
                const days = Array.from(
                  { length: daysInMonth },
                  (_, i) => i + 1,
                );

                return (
                  <div
                    key={mIdx}
                    className="p-2.5 rounded-xl border border-slate-200/80 bg-white"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onDateChange(format(monthDate, "yyyy-MM-dd"));
                        setViewType("month");
                      }}
                      className="text-xs font-bold text-slate-900 mb-1.5 w-full text-left hover:text-blue-600 cursor-pointer"
                    >
                      {format(monthDate, "MMMM")}
                    </button>

                    <div className="grid grid-cols-7 text-center mb-1">
                      {["S", "M", "T", "W", "T", "F", "S"].map((d, i) => (
                        <span
                          key={i}
                          className="text-[8px] font-bold text-slate-400"
                        >
                          {d}
                        </span>
                      ))}
                    </div>

                    <div className="grid grid-cols-7 gap-y-0.5 text-center">
                      {blanks.map((b) => (
                        <div key={`blank-${b}`} className="h-5" />
                      ))}
                      {days.map((d) => {
                        const dKey = format(
                          new Date(yearNumber, mIdx, d),
                          "yyyy-MM-dd",
                        );
                        const isCurrentDay = dKey === todayInSalon;
                        const isSelected = dKey === selectedDayKey;
                        const count = (
                          appointmentsByDateKey.get(dKey) || []
                        ).length;

                        return (
                          <button
                            key={d}
                            type="button"
                            onClick={() => {
                              onDateChange(dKey);
                              setViewType("month");
                            }}
                            className={`h-5 flex flex-col items-center justify-center rounded text-[9px] cursor-pointer ${
                              isSelected
                                ? "bg-blue-50 text-blue-600 font-bold"
                                : "text-slate-700"
                            }`}
                          >
                            {isCurrentDay ? (
                              <span className="w-3.5 h-3.5 rounded-full bg-blue-600 text-white font-bold text-[8px] flex items-center justify-center">
                                {d}
                              </span>
                            ) : (
                              <span>{d}</span>
                            )}
                            {count > 0 && !isCurrentDay && (
                              <span className="w-1 h-1 rounded-full bg-blue-600 -mt-0.5" />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : viewType === "month" ? (
          /* MOBILE GOOGLE CALENDAR MONTH VIEW (No static bottom card; tapping a day opens bottom sheet!) */
          <div className="bg-white">
            {/* Weekday Single-Letter Headers */}
            <div className="grid grid-cols-7 border-b border-slate-100 bg-white text-center py-2">
              {["S", "M", "T", "W", "T", "F", "S"].map((dayName, idx) => (
                <div
                  key={idx}
                  className="text-[11px] font-bold text-slate-500 uppercase tracking-wider"
                >
                  {dayName}
                </div>
              ))}
            </div>

            {/* 7-Column Month Grid */}
            <div className="grid grid-cols-7 bg-white select-none">
              {monthGridDays.map((day) => {
                const dateStr = format(day, "yyyy-MM-dd");
                const isCurrentMonth = isSameMonth(day, currentDate);
                const isCurrentDay = dateStr === todayInSalon;
                const isSelected = dateStr === selectedDayKey;
                const dayAppts = appointmentsByDateKey.get(dateStr) || [];
                const maxChips = 2;
                const visibleChips = dayAppts.slice(0, maxChips);
                const hasMore = dayAppts.length > maxChips;

                return (
                  <div
                    key={dateStr}
                    onClick={() => {
                      setActiveDayDetailKey(dateStr);
                      onDateChange(dateStr);
                      setIsDayDetailOpen(true);
                    }}
                    className={`min-h-[72px] sm:min-h-[82px] p-1 border-r border-b border-slate-100 flex flex-col items-center justify-start transition-colors cursor-pointer relative ${
                      !isCurrentMonth ? "bg-slate-50/40" : "bg-white"
                    } ${
                      isSelected
                        ? "ring-2 ring-inset ring-blue-500/80 bg-blue-50/20"
                        : "hover:bg-slate-50/60"
                    }`}
                  >
                    {/* Day Number */}
                    <div className="w-full flex justify-center mb-1">
                      {isCurrentDay ? (
                        <span className="w-5 h-5 rounded-full bg-blue-600 text-white font-bold text-[10px] flex items-center justify-center shadow-2xs">
                          {format(day, "d")}
                        </span>
                      ) : (
                        <span
                          className={`text-[11px] font-semibold ${
                            !isCurrentMonth
                              ? "text-slate-300"
                              : isSelected
                              ? "text-blue-600 font-bold"
                              : "text-slate-700"
                          }`}
                        >
                          {format(day, "d")}
                        </span>
                      )}
                    </div>

                    {/* Stacked Event Chips */}
                    <div className="w-full space-y-0.5 overflow-hidden flex-1">
                      {visibleChips.map((appt) => {
                        const style = getEventStyle(appt.status);
                        return (
                          <div
                            key={appt.id}
                            onClick={(e) => {
                              e.stopPropagation();
                              onSelectAppointment(appt);
                            }}
                            title={`${appt.customerName} - ${formatInTimeZone(parseISO(appt.startAt), timezone, "h:mm a")} (${appt.serviceNameSnapshot})`}
                            className={`w-full rounded px-1 py-0.5 text-[9px] font-semibold truncate leading-tight transition-transform active:scale-95 shadow-2xs ${style.bg}`}
                          >
                            {appt.customerName}
                          </div>
                        );
                      })}
                      {hasMore && (
                        <div className="text-[9px] font-bold text-slate-500 px-0.5 leading-none">
                          ...
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : viewType === "week" ? (
          /* MOBILE WEEK VIEW (With sticky Left Hour Column & 7 horizontally scrollable days) */
          <div className="overflow-x-auto relative select-none bg-white">
            <div className="flex">
              {/* Sticky Left Column: Hours */}
              <div className="w-12 shrink-0 sticky left-0 z-20 bg-white border-r border-slate-100 shadow-xs">
                {/* Header spacer */}
                <div
                  suppressHydrationWarning
                  className="h-11 sticky top-0 z-30 bg-white border-b border-slate-200/80 flex items-center justify-center text-[10px] text-slate-400 font-medium"
                >
                  {timezoneLabel}
                </div>

                {/* Hour rows */}
                {Array.from({ length: TOTAL_HOURS }, (_, i) => {
                  const hour = START_HOUR + i;
                  const displayTime = format(
                    new Date().setHours(hour, 0, 0, 0),
                    "h a",
                  );
                  return (
                    <div
                      key={hour}
                      className="border-b border-slate-100 text-[10px] text-slate-400 font-mono text-right pr-1.5 pt-1"
                      style={{ height: `${HOUR_HEIGHT_PX}px` }}
                    >
                      {displayTime}
                    </div>
                  );
                })}
              </div>

              {/* 7 Days Columns */}
              <div className="min-w-[630px] flex-1 flex flex-col">
                {/* Sticky Days Header */}
                <div className="grid grid-cols-7 sticky top-0 z-10 bg-white border-b border-slate-200/80 h-11">
                  {weekDays.map((day) => {
                    const dateKey = format(day, "yyyy-MM-dd");
                    const isCurrentDay = dateKey === todayInSalon;
                    const isSelected = dateKey === selectedDayKey;

                    return (
                      <button
                        key={dateKey}
                        type="button"
                        onClick={() => onDateChange(dateKey)}
                        className={`text-center py-1 border-r border-slate-100 last:border-r-0 cursor-pointer transition-colors ${
                          isSelected
                            ? "bg-blue-50/50"
                            : "hover:bg-slate-50/60"
                        }`}
                      >
                        <div className="text-[10px] font-bold text-slate-400 uppercase">
                          {format(day, "EEE")}
                        </div>
                        <div className="flex items-center justify-center mt-0.5">
                          {isCurrentDay ? (
                            <span className="w-5 h-5 rounded-full bg-blue-600 text-white font-bold text-[10px] flex items-center justify-center shadow-xs">
                              {format(day, "d")}
                            </span>
                          ) : (
                            <span
                              className={`text-xs font-bold ${
                                isSelected ? "text-blue-600" : "text-slate-700"
                              }`}
                            >
                              {format(day, "d")}
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Week Body Grid */}
                <div
                  className="grid grid-cols-7 relative"
                  style={{ height: `${GRID_HEIGHT_PX}px` }}
                >
                  {weekDays.map((day) => {
                    const dateKey = format(day, "yyyy-MM-dd");
                    const dayEvents = positionedEventsByDay.get(dateKey) || [];
                    const isCurrentDay = dateKey === todayInSalon;
                    const isSelected = dateKey === selectedDayKey;

                    return (
                      <div
                        key={dateKey}
                        className={`border-r border-slate-100 last:border-r-0 relative transition-colors ${
                          isSelected ? "bg-blue-50/15" : "bg-white"
                        }`}
                      >
                        {/* Horizontal hour lines */}
                        {Array.from({ length: TOTAL_HOURS }, (_, i) => (
                          <div
                            key={i}
                            className="border-b border-slate-100/70 w-full"
                            style={{ height: `${HOUR_HEIGHT_PX}px` }}
                          />
                        ))}

                        {/* Current time red line */}
                        {isCurrentDay &&
                          currentMinutesFromStart >= 0 &&
                          currentMinutesFromStart <= TOTAL_HOURS * 60 && (
                            <div
                              className="absolute left-0 right-0 z-30 pointer-events-none flex items-center"
                              style={{
                                top: `${(currentMinutesFromStart / 60) * HOUR_HEIGHT_PX}px`,
                              }}
                            >
                              <div className="w-1.5 h-1.5 rounded-full bg-red-500 -ml-1" />
                              <div className="h-0.5 bg-red-500 w-full" />
                            </div>
                          )}

                        {/* Events */}
                        {dayEvents.map((ev) => {
                          const appt = ev.appointment;
                          const style = getEventStyle(appt.status);
                          const widthPercent = 100 / ev.totalCols;
                          const leftPercent = ev.colIndex * widthPercent;

                          return (
                            <div
                              key={appt.id}
                              onClick={(e) => {
                                e.stopPropagation();
                                onSelectAppointment(appt);
                              }}
                              style={{
                                top: `${ev.top}px`,
                                height: `${ev.height}px`,
                                left: `calc(${leftPercent}% + 1px)`,
                                width: `calc(${widthPercent}% - 2px)`,
                              }}
                              className={`absolute z-10 rounded p-1 text-left overflow-hidden transition-all cursor-pointer shadow-2xs hover:shadow-xs ${style.bg}`}
                            >
                              <div className="flex items-center justify-between text-[9px] font-semibold leading-tight">
                                <span className="truncate">
                                  {formatInTimeZone(
                                    parseISO(appt.startAt),
                                    timezone,
                                    "h:mm a",
                                  )}
                                </span>
                              </div>
                              <div className="font-bold text-[10px] truncate leading-tight mt-0.5">
                                {appt.customerName}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        ) : (
          /* MOBILE DAY VIEW (With Left Hour Column & Events Timeline) */
          <div className="bg-white select-none">
            <div className="p-3 pb-2 flex items-center justify-between border-b border-slate-100">
              <span className="text-xs font-bold text-slate-800">
                {format(currentDate, "EEEE, MMMM d, yyyy")}
              </span>
              <span className="text-[11px] font-semibold text-slate-500">
                {selectedDayEvents.length} booking
                {selectedDayEvents.length === 1 ? "" : "s"}
              </span>
            </div>

            {selectedDayEvents.length === 0 ? (
              <div className="py-12 px-4 text-center space-y-2 bg-slate-50/50 rounded-none border-b border-slate-200">
                <CalendarIcon className="w-8 h-8 text-slate-300 mx-auto stroke-[1.5]" />
                <p className="text-xs font-semibold text-slate-700">
                  No appointments on this day
                </p>
                <p className="text-[11px] text-slate-400">
                  Switch to Month view or pick another date.
                </p>
                {isAnyFilterActive && (
                  <button
                    type="button"
                    onClick={onClearFilters}
                    className="mt-2 inline-flex items-center gap-1 px-3 py-1 text-xs font-semibold text-blue-600 bg-blue-50 rounded-lg cursor-pointer"
                  >
                    <FilterX className="w-3 h-3" />
                    <span>Clear filters</span>
                  </button>
                )}
              </div>
            ) : (
              <div
                className="grid grid-cols-[48px_1fr] relative bg-white"
                style={{ height: `${GRID_HEIGHT_PX}px` }}
              >
                {/* Left Hour Column */}
                <div className="border-r border-slate-100 select-none bg-white">
                  {Array.from({ length: TOTAL_HOURS }, (_, i) => {
                    const hour = START_HOUR + i;
                    const displayTime = format(
                      new Date().setHours(hour, 0, 0, 0),
                      "h a",
                    );
                    return (
                      <div
                        key={hour}
                        className="border-b border-slate-100 text-[10px] text-slate-400 font-mono text-right pr-1.5 pt-1"
                        style={{ height: `${HOUR_HEIGHT_PX}px` }}
                      >
                        {displayTime}
                      </div>
                    );
                  })}
                </div>

                {/* Day Event Column */}
                <div className="relative">
                  {/* Horizontal hour lines */}
                  {Array.from({ length: TOTAL_HOURS }, (_, i) => (
                    <div
                      key={i}
                      className="border-b border-slate-100/70 w-full"
                      style={{ height: `${HOUR_HEIGHT_PX}px` }}
                    />
                  ))}

                  {/* Red line for current time */}
                  {selectedDayKey === todayInSalon &&
                    currentMinutesFromStart >= 0 &&
                    currentMinutesFromStart <= TOTAL_HOURS * 60 && (
                      <div
                        className="absolute left-0 right-0 z-30 pointer-events-none flex items-center"
                        style={{
                          top: `${(currentMinutesFromStart / 60) * HOUR_HEIGHT_PX}px`,
                        }}
                      >
                        <div className="w-2 h-2 rounded-full bg-red-500 -ml-1" />
                        <div className="h-0.5 bg-red-500 w-full" />
                      </div>
                    )}

                  {/* Events */}
                  {selectedDayEvents.map((ev) => {
                    const appt = ev.appointment;
                    const style = getEventStyle(appt.status);
                    const widthPercent = 100 / ev.totalCols;
                    const leftPercent = ev.colIndex * widthPercent;

                    return (
                      <div
                        key={appt.id}
                        onClick={() => onSelectAppointment(appt)}
                        style={{
                          top: `${ev.top}px`,
                          height: `${ev.height}px`,
                          left: `calc(${leftPercent}% + 1px)`,
                          width: `calc(${widthPercent}% - 3px)`,
                        }}
                        className={`absolute z-10 rounded p-1 text-left overflow-hidden transition-all cursor-pointer shadow-2xs hover:shadow-xs ${style.bg}`}
                      >
                        <div className="flex items-center justify-between text-[10px] font-semibold leading-tight">
                          <span className="truncate">
                            {formatInTimeZone(
                              parseISO(appt.startAt),
                              timezone,
                              "h:mm a",
                            )}
                          </span>
                          <span className="font-bold shrink-0 ml-1">
                            ${appt.priceSnapshot}
                          </span>
                        </div>
                        <div className="font-bold text-xs truncate leading-tight mt-0.5">
                          {appt.customerName}
                        </div>
                        {ev.height >= 40 && (
                          <div className="text-[10px] text-slate-600 truncate mt-0.5">
                            {appt.serviceNameSnapshot}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* 4. MOBILE BOTTOM SHEET DAY DETAIL PANEL (Sliding up from bottom when user taps a date) */}
      {isDayDetailOpen &&
        mounted &&
        typeof document !== "undefined" &&
        createPortal(
          <div className="md:hidden fixed inset-0 z-[100] flex flex-col justify-end">
            {/* Backdrop */}
            <div
              className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs animate-in fade-in duration-200"
              onClick={() => setIsDayDetailOpen(false)}
              aria-hidden="true"
            />

            {/* Bottom Sheet Panel */}
            <div className="relative z-10 w-full bg-white rounded-t-3xl shadow-2xl border-t border-slate-200 animate-in slide-in-from-bottom duration-300 max-h-[85vh] flex flex-col p-4 pb-8">
              {/* Drag Handle & Header */}
              <div className="pt-1 pb-3 px-1 flex flex-col items-center shrink-0 border-b border-slate-100">
                <div className="w-10 h-1 bg-slate-300 rounded-full mb-3" />
                <div className="w-full flex justify-between items-center">
                  <div>
                    <div className="flex items-center gap-1.5">
                      <h3 className="font-bold text-slate-900 text-sm">
                        {format(activeDayDate, "EEEE, MMMM d, yyyy")}
                      </h3>
                      {activeDetailDateStr === todayInSalon && (
                        <span className="text-[10px] font-bold px-1.5 py-0.5 bg-blue-100 text-blue-700 rounded">
                          Today
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 font-medium mt-0.5">
                      {activeDayBookings.length} booking
                      {activeDayBookings.length === 1 ? "" : "s"}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsDayDetailOpen(false)}
                    className="w-7 h-7 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-500 hover:text-slate-800 flex items-center justify-center text-xs transition-colors cursor-pointer"
                    aria-label="Close"
                  >
                    <X size={14} />
                  </button>
                </div>
              </div>

              {/* Bookings List */}
              <div className="overflow-y-auto max-h-[60vh] space-y-2 flex-grow thin-scrollbar py-3">
                {activeDayBookings.length === 0 ? (
                  <div className="py-8 px-4 text-center bg-slate-50/60 rounded-xl border border-dashed border-slate-200 space-y-1">
                    <CalendarIcon className="w-8 h-8 text-slate-300 mx-auto stroke-[1.5]" />
                    <p className="text-xs font-semibold text-slate-700">
                      No appointments scheduled
                    </p>
                    <p className="text-[11px] text-slate-400">
                      There are no bookings on this date.
                    </p>
                  </div>
                ) : (
                  activeDayBookings.map((appt) => {
                    const style = getEventStyle(appt.status);
                    return (
                      <div
                        key={appt.id}
                        onClick={() => {
                          setIsDayDetailOpen(false);
                          onSelectAppointment(appt);
                        }}
                        className="p-3 rounded-xl border border-slate-200/80 bg-white hover:border-slate-300 transition-all cursor-pointer shadow-2xs flex items-center justify-between gap-3 active:scale-[0.99]"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold text-blue-600">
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
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${style.bg}`}
                            >
                              {appt.status}
                            </span>
                          </div>
                          <div className="font-bold text-xs text-slate-900 truncate mt-1">
                            {appt.customerName}
                          </div>
                          <div className="text-[11px] text-slate-500 truncate mt-0.5">
                            {appt.serviceNameSnapshot}
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="text-xs font-bold text-slate-900">
                            ${appt.priceSnapshot}
                          </div>
                          <span className="mt-1 inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-semibold rounded bg-slate-100 text-slate-700">
                            <Eye className="w-2.5 h-2.5" />
                            Detail
                          </span>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>,
          document.body,
        )}

      {/* 5. LOADING OVERLAY */}
      {isLoading && (
        <div className="absolute inset-0 bg-white/60 backdrop-blur-2xs flex items-center justify-center z-40">
          <div className="inline-flex items-center gap-2 px-4 py-2 bg-white rounded-xl shadow-md border border-slate-200 text-xs font-semibold text-slate-700">
            <span className="w-3.5 h-3.5 border-2 border-blue-600 border-t-transparent rounded-full animate-spin" />
            <span>Updating calendar...</span>
          </div>
        </div>
      )}
    </div>
  );
}
