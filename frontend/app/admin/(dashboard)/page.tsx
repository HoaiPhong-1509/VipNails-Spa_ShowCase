"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { fetchApi } from "../../../lib/api-client";
import { AdminPageHeader } from "../../../components/admin/AdminPageHeader";
import { AdminMobileFAB, type MobileFabAction } from "../../../components/admin/AdminMobileFAB";
import {
  Calendar,
  DollarSign,
  UserCheck,
  AlertCircle,
  CheckCircle2,
  ArrowRight,
  RefreshCw,
  Phone,
  ChevronDown,
  ChevronRight,
  X,
  MoreVertical,
} from "lucide-react";
import { formatInTimeZone } from "date-fns-tz";
import { useSalonTimezone } from "../../../components/admin/SalonTimezoneContext";

interface DashboardStats {
  today: {
    date: string;
    totalAppointments: number;
    pendingCount: number;
    confirmedCount: number;
    checkedInCount: number;
    totalCheckIns?: number;
    completedCount: number;
    cancelledCount: number;
    estimatedRevenue: number;
    completedRevenue: number;
  };
  month: {
    totalAppointments: number;
    completedCount: number;
    estimatedRevenue: number;
  };
  totalCustomers: number;
  activeKiosksCount: number;
  salonStatus: {
    isOpenToday: boolean;
    todayHours: string;
    timezone: string;
  };
  recentAppointments: Array<{
    id: string;
    customerName: string;
    customerPhone: string;
    startAt: string;
    endAt: string;
    status: "PENDING" | "CONFIRMED" | "CHECKED_IN" | "COMPLETED" | "CANCELLED" | "NO_SHOW";
    partySize: number;
    serviceSummary: string;
    totalPrice: string;
    source: "ONLINE" | "WALK_IN";
  }>;
  isShowingTodayOnly: boolean;
  topServices: Array<{
    name: string;
    count: number;
  }>;
}

export default function AdminDashboardPage() {
  const { timezone, formatTime, formatDate } = useSalonTimezone();
  const [stats, setStats] = React.useState<DashboardStats | null>(null);
  const [isLoading, setIsLoading] = React.useState(true);
  const [isRefreshing, setIsRefreshing] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  // Responsive collapsible cards: desktop (width >= 1024) defaults open, mobile defaults collapsed, with user override support
  const isDesktop = React.useSyncExternalStore(
    (callback) => {
      window.addEventListener("resize", callback);
      return () => window.removeEventListener("resize", callback);
    },
    () => window.innerWidth >= 1024,
    () => false
  );

  const isClientMounted = React.useSyncExternalStore(
    () => () => {},
    () => true,
    () => false
  );

  const [activeMobileModal, setActiveMobileModal] = React.useState<"schedule" | "month" | "services" | null>(null);

  React.useEffect(() => {
    if (activeMobileModal) {
      const originalOverflow = document.body.style.overflow;
      document.body.style.overflow = "hidden";
      return () => {
        document.body.style.overflow = originalOverflow;
      };
    }
  }, [activeMobileModal]);

  React.useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setActiveMobileModal(null);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const [userScheduleOpen, setUserScheduleOpen] = React.useState<boolean | null>(null);
  const [userMonthSummaryOpen, setUserMonthSummaryOpen] = React.useState<boolean | null>(null);
  const [userTopServicesOpen, setUserTopServicesOpen] = React.useState<boolean | null>(null);

  const isScheduleOpen = userScheduleOpen !== null ? userScheduleOpen : isDesktop;
  const isMonthSummaryOpen = userMonthSummaryOpen !== null ? userMonthSummaryOpen : isDesktop;
  const isTopServicesOpen = userTopServicesOpen !== null ? userTopServicesOpen : isDesktop;

  const setIsScheduleOpen = React.useCallback((val: boolean | ((prev: boolean) => boolean)) => {
    setUserScheduleOpen((current) => {
      const active = current !== null ? current : isDesktop;
      return typeof val === "function" ? val(active) : val;
    });
  }, [isDesktop]);

  const setIsMonthSummaryOpen = React.useCallback((val: boolean | ((prev: boolean) => boolean)) => {
    setUserMonthSummaryOpen((current) => {
      const active = current !== null ? current : isDesktop;
      return typeof val === "function" ? val(active) : val;
    });
  }, [isDesktop]);

  const setIsTopServicesOpen = React.useCallback((val: boolean | ((prev: boolean) => boolean)) => {
    setUserTopServicesOpen((current) => {
      const active = current !== null ? current : isDesktop;
      return typeof val === "function" ? val(active) : val;
    });
  }, [isDesktop]);

  const handleCardClick = React.useCallback(
    (card: "schedule" | "month" | "services") => {
      if (typeof window !== "undefined" && window.innerWidth < 1024) {
        setActiveMobileModal(card);
      } else {
        if (card === "schedule") setIsScheduleOpen((prev) => !prev);
        if (card === "month") setIsMonthSummaryOpen((prev) => !prev);
        if (card === "services") setIsTopServicesOpen((prev) => !prev);
      }
    },
    [setIsScheduleOpen, setIsMonthSummaryOpen, setIsTopServicesOpen]
  );

  React.useEffect(() => {
    let isMounted = true;
    fetchApi<DashboardStats>("/api/admin/appointments/dashboard-stats")
      .then((data) => {
        if (isMounted) {
          setStats(data);
          setIsLoading(false);
        }
      })
      .catch((err: unknown) => {
        if (isMounted) {
          setError((err as Error).message || "Failed to load dashboard statistics");
          setIsLoading(false);
        }
      });

    return () => {
      isMounted = false;
    };
  }, []);

  const handleRefresh = async () => {
    setIsRefreshing(true);
    setError(null);
    try {
      const statsData = await fetchApi<DashboardStats>(
        "/api/admin/appointments/dashboard-stats"
      );
      setStats(statsData);
    } catch (err: unknown) {
      setError((err as Error).message || "Failed to load dashboard statistics");
    } finally {
      setIsRefreshing(false);
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "PENDING":
        return {
          label: "Pending",
          className: "bg-amber-50 text-amber-700 border border-amber-200/80",
        };
      case "CONFIRMED":
        return {
          label: "Confirmed",
          className: "bg-blue-50 text-blue-700 border border-blue-200/80",
        };
      case "CHECKED_IN":
        return {
          label: "Checked In",
          className: "bg-purple-50 text-purple-700 border border-purple-200/80",
        };
      case "COMPLETED":
        return {
          label: "Completed",
          className: "bg-emerald-50 text-emerald-700 border border-emerald-200/80",
        };
      case "CANCELLED":
        return {
          label: "Cancelled",
          className: "bg-rose-50 text-rose-700 border border-rose-200/80",
        };
      case "NO_SHOW":
        return {
          label: "No Show",
          className: "bg-slate-100 text-slate-700 border border-slate-200",
        };
      default:
        return {
          label: status,
          className: "bg-slate-50 text-slate-700 border border-slate-200",
        };
    }
  };

  const mobileActions: MobileFabAction[] = [
    {
      id: "refresh-overview",
      label: "Refresh Data",
      icon: RefreshCw,
      variant: "secondary",
      onClick: handleRefresh,
    },
  ];

  return (
    <div className="space-y-3.5 pb-8">
      {/* Header Bar matching Vectra SaaS style */}
      <AdminPageHeader title="Overview">
        <div className="hidden sm:inline-flex items-center gap-1.5 text-xs font-medium text-slate-500">
          <Calendar className="h-3.5 w-3.5 text-slate-400" />
          <span suppressHydrationWarning>Today, {formatInTimeZone(new Date(), timezone, "MMM d, yyyy")}</span>
        </div>

        <button
          onClick={handleRefresh}
          disabled={isRefreshing || isLoading}
          className="hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-200/80 text-xs font-medium text-slate-700 hover:bg-slate-50 hover:border-slate-300 transition-colors shadow-2xs disabled:opacity-50"
          title="Refresh data"
        >
          <RefreshCw className={`h-3.5 w-3.5 text-slate-500 ${isRefreshing ? "animate-spin" : ""}`} />
          <span>Refresh</span>
        </button>
      </AdminPageHeader>

      {/* Error notification if fetch failed */}
      {error && (
        <div className="bg-rose-50 border border-rose-200 text-rose-700 p-4 rounded-xl text-xs sm:text-sm flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
            <span>{error}</span>
          </div>
          <button
            onClick={handleRefresh}
            className="text-xs font-semibold underline hover:no-underline ml-4 shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {/* Loading Skeleton (Vectra SaaS cards) */}
      {isLoading && !stats && (
        <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="bg-white rounded-xl border border-slate-200/80 p-5 h-36 animate-pulse flex flex-col justify-between shadow-2xs"
            >
              <div className="flex items-center justify-between">
                <div className="w-20 h-3 bg-slate-100 rounded" />
                <div className="w-4 h-4 bg-slate-100 rounded" />
              </div>
              <div className="w-24 h-7 bg-slate-100 rounded my-2" />
              <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                <div className="w-16 h-3 bg-slate-100 rounded" />
                <div className="w-6 h-6 bg-slate-100 rounded-md" />
              </div>
            </div>
          ))}
        </div>
      )}

      {/* 4 Key Metric Cards (Vectra SaaS Metric Card Pattern) */}
      {stats && (
        <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
          {/* Card 1: Today's Appointments */}
          <div className="bg-white rounded-xl border border-slate-200/80 p-5 shadow-2xs hover:border-slate-300 transition-all flex flex-col justify-between group">
            <div className="flex items-center justify-between gap-1">
              <span className="text-xs font-medium text-slate-500 truncate">
                Today&apos;s Bookings
              </span>
              <Link
                href="/admin/appointments"
                className="text-slate-400 hover:text-slate-600 transition-colors p-0.5 rounded"
                title="View Appointments"
              >
                <MoreVertical className="h-4 w-4" />
              </Link>
            </div>
            <div className="my-2.5">
              <div className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 leading-none">
                {stats.today.totalAppointments}
              </div>
            </div>
            <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between text-xs">
              <span className="text-slate-500 truncate">
                Confirmed: <strong className="text-slate-800 font-semibold">{stats.today.confirmedCount}</strong>
              </span>
              <div className="w-6 h-6 rounded-md bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                <Calendar className="h-3.5 w-3.5" />
              </div>
            </div>
          </div>

          {/* Card 2: Today's Revenue */}
          <div className="bg-white rounded-xl border border-slate-200/80 p-5 shadow-2xs hover:border-slate-300 transition-all flex flex-col justify-between group">
            <div className="flex items-center justify-between gap-1">
              <span className="text-xs font-medium text-slate-500 truncate">
                Today&apos;s Revenue
              </span>
              <span className="text-[10px] font-medium text-slate-400">
                USD
              </span>
            </div>
            <div className="my-2.5">
              <div className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 leading-none">
                ${stats.today.estimatedRevenue.toFixed(2)}
              </div>
            </div>
            <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between text-xs">
              <span className="text-slate-500 truncate">
                Completed: <strong className="text-emerald-600 font-semibold">${stats.today.completedRevenue.toFixed(2)}</strong>
              </span>
              <div className="w-6 h-6 rounded-md bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                <DollarSign className="h-3.5 w-3.5" />
              </div>
            </div>
          </div>

          {/* Card 3: Today's Check-ins */}
          <div className="bg-white rounded-xl border border-slate-200/80 p-5 shadow-2xs hover:border-slate-300 transition-all flex flex-col justify-between group">
            <div className="flex items-center justify-between gap-1">
              <span className="text-xs font-medium text-slate-500 truncate">
                Today&apos;s Check-ins
              </span>
              <Link
                href="/admin/check-in"
                className="text-slate-400 hover:text-slate-600 transition-colors p-0.5 rounded"
                title="View Check-in Station"
              >
                <MoreVertical className="h-4 w-4" />
              </Link>
            </div>
            <div className="my-2.5">
              <div className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 leading-none">
                {stats.today.totalCheckIns ?? stats.today.checkedInCount}
              </div>
            </div>
            <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between text-xs">
              <span className="text-slate-500 truncate">
                Checked In: <strong className="text-slate-800 font-semibold">{stats.today.checkedInCount}</strong>
              </span>
              <div className="w-6 h-6 rounded-md bg-purple-50 text-purple-600 flex items-center justify-center shrink-0">
                <UserCheck className="h-3.5 w-3.5" />
              </div>
            </div>
          </div>

          {/* Card 4: Today's Action Needed */}
          <div className="bg-white rounded-xl border border-slate-200/80 p-5 shadow-2xs hover:border-slate-300 transition-all flex flex-col justify-between group">
            <div className="flex items-center justify-between gap-1">
              <span className="text-xs font-medium text-slate-500 truncate">
                Today&apos;s Action Needed
              </span>
              <span className="text-[10px] font-medium text-slate-400">
                Status
              </span>
            </div>
            <div className="my-2.5">
              <div
                className={`text-2xl sm:text-3xl font-bold tracking-tight leading-none ${
                  stats.today.pendingCount > 0 ? "text-amber-600" : "text-slate-900"
                }`}
              >
                {stats.today.pendingCount}
              </div>
            </div>
            <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between text-xs">
              <span className="text-slate-500 truncate">
                {stats.today.pendingCount > 0 ? (
                  <Link
                    href="/admin/appointments"
                    className="font-semibold text-amber-600 hover:text-amber-700 inline-flex items-center gap-0.5"
                  >
                    <span>Needs approval</span>
                    <ArrowRight className="h-3 w-3" />
                  </Link>
                ) : (
                  <span className="text-emerald-600 font-medium">All cleared</span>
                )}
              </span>
              <div
                className={`w-6 h-6 rounded-md flex items-center justify-center shrink-0 ${
                  stats.today.pendingCount > 0
                    ? "bg-amber-50 text-amber-600"
                    : "bg-emerald-50 text-emerald-600"
                }`}
              >
                {stats.today.pendingCount > 0 ? (
                  <AlertCircle className="h-3.5 w-3.5" />
                ) : (
                  <CheckCircle2 className="h-3.5 w-3.5" />
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Area: Left Schedule Table & Right Analytics */}
      {stats && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3.5">
          {/* Left Column: Recent Appointments Schedule (2 cols wide) */}
          <div className="lg:col-span-2 space-y-3.5">
            <div className="bg-white rounded-xl border border-slate-200/80 p-5 sm:p-6 shadow-2xs transition-all">
              {/* Card Header with Collapsible Toggle on Desktop or Modal Trigger on Mobile */}
              <div
                onClick={() => handleCardClick("schedule")}
                className={`flex items-center justify-between cursor-pointer select-none group ${
                  isScheduleOpen ? "lg:pb-4 lg:border-b lg:border-slate-100 lg:mb-5" : ""
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <h3 className="text-sm sm:text-base font-bold text-slate-900 leading-tight">
                    {stats.isShowingTodayOnly ? "Today's Schedule" : "Recent Appointments"}
                  </h3>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <Link
                    href="/admin/appointments"
                    onClick={(e) => e.stopPropagation()}
                    className="hidden sm:inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700 transition-colors mr-1"
                  >
                    <span>View all</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                  <div className="w-7 h-7 rounded-lg bg-slate-100 flex items-center justify-center text-slate-500 group-hover:bg-slate-200 transition-colors shrink-0">
                    <ChevronRight className="h-4 w-4 lg:hidden text-slate-500" />
                    <ChevronDown
                      className={`hidden lg:block h-4 w-4 transition-transform duration-200 ${
                        isScheduleOpen ? "rotate-180" : "rotate-0"
                      }`}
                    />
                  </div>
                </div>
              </div>

              {/* Collapsible Content - Desktop Only (Mobile opens centered modal) */}
              {isScheduleOpen && (
                <div className="hidden lg:block animate-in fade-in duration-200">
                  {stats.recentAppointments.length === 0 ? (
                    <div className="py-12 text-center">
                      <div className="w-12 h-12 rounded-xl bg-slate-100 flex items-center justify-center text-slate-400 mx-auto mb-3">
                        <Calendar className="h-6 w-6" />
                      </div>
                      <p className="font-semibold text-slate-800 text-sm">No appointments scheduled</p>
                      <p className="text-xs text-slate-400 mt-1 max-w-sm mx-auto">
                        New appointments booked online or via kiosk will appear here in real-time.
                      </p>
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {stats.recentAppointments.map((appt) => {
                        const statusInfo = getStatusBadge(appt.status);
                        return (
                          <div
                            key={appt.id}
                            className="py-3.5 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 rounded-lg px-2 -mx-2 transition-colors"
                          >
                            <div className="flex items-start gap-3.5 min-w-0">
                              {/* Time block */}
                              <div className="w-16 sm:w-20 shrink-0 text-left">
                                <span className="block text-sm font-semibold text-slate-900 leading-tight">
                                  {formatTime(appt.startAt)}
                                </span>
                                <span className="block text-[11px] text-slate-400">
                                  {formatDate(appt.startAt)}
                                </span>
                              </div>

                              {/* Customer & Service Info */}
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="font-semibold text-slate-900 text-sm truncate">
                                    {appt.customerName}
                                  </span>
                                  <span className="text-xs text-slate-400 flex items-center gap-1">
                                    <Phone className="h-3 w-3 text-slate-400" />
                                    {appt.customerPhone}
                                  </span>
                                  {appt.source === "WALK_IN" && (
                                    <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-purple-50 text-purple-700 border border-purple-200/50">
                                      Kiosk
                                    </span>
                                  )}
                                </div>
                                <div className="text-xs text-slate-500 mt-0.5 truncate">
                                  <span>{appt.serviceSummary}</span>
                                  {appt.partySize > 1 && (
                                    <span className="ml-2 text-blue-600 font-semibold">
                                      ({appt.partySize} guests)
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>

                            {/* Price & Status */}
                            <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0 self-end sm:self-center w-full sm:w-auto pt-2 sm:pt-0 border-t sm:border-0 border-slate-100">
                              <span className="font-bold text-slate-900 text-sm">
                                ${appt.totalPrice}
                              </span>
                              <span
                                className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${statusInfo.className}`}
                              >
                                {statusInfo.label}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Mobile View All Link */}
                  <div className="mt-4 pt-3 border-t border-slate-100 sm:hidden text-center">
                    <Link
                      href="/admin/appointments"
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 hover:text-blue-700"
                    >
                      <span>View all appointments</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Right Column: Month Summary & Top Services (1 col wide) */}
          <div className="space-y-3.5">
            {/* Card: Month-To-Date Summary */}
            <div className="bg-white rounded-xl border border-slate-200/80 p-5 shadow-2xs transition-all">
              {/* Header with Collapsible Toggle on Desktop or Modal Trigger on Mobile */}
              <div
                onClick={() => handleCardClick("month")}
                className={`flex items-center justify-between cursor-pointer select-none group ${
                  isMonthSummaryOpen ? "lg:mb-4 lg:pb-3 lg:border-b lg:border-slate-100" : ""
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <h3 className="text-sm sm:text-base font-bold text-slate-900 leading-tight">
                    Month-to-Date Summary
                  </h3>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <div className="w-7 h-7 rounded-lg bg-slate-100 flex items-center justify-center text-slate-500 group-hover:bg-slate-200 transition-colors shrink-0">
                    <ChevronRight className="h-4 w-4 lg:hidden text-slate-500" />
                    <ChevronDown
                      className={`hidden lg:block h-4 w-4 transition-transform duration-200 ${
                        isMonthSummaryOpen ? "rotate-180" : "rotate-0"
                      }`}
                    />
                  </div>
                </div>
              </div>

              {/* Collapsible Content - Desktop Only */}
              {isMonthSummaryOpen && (
                <div className="hidden lg:block space-y-3 divide-y divide-slate-100 animate-in fade-in duration-200">
                  <div className="flex items-center justify-between pt-1 first:pt-0">
                    <span className="text-xs text-slate-500">Monthly appointments</span>
                    <span className="text-sm font-bold text-slate-900">
                      {stats.month.totalAppointments}
                    </span>
                  </div>
                  <div className="flex items-center justify-between pt-2.5">
                    <span className="text-xs text-slate-500">Completed bookings</span>
                    <span className="text-sm font-bold text-emerald-600">
                      {stats.month.completedCount}
                    </span>
                  </div>
                  <div className="flex items-center justify-between pt-2.5">
                    <span className="text-xs text-slate-500">Estimated revenue</span>
                    <span className="text-sm font-bold text-slate-900">
                      ${stats.month.estimatedRevenue.toFixed(2)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between pt-2.5">
                    <span className="text-xs text-slate-500">Total customer profiles</span>
                    <span className="text-sm font-bold text-blue-600">
                      {stats.totalCustomers} clients
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* Card: Top Booked Services */}
            <div className="bg-white rounded-xl border border-slate-200/80 p-5 shadow-2xs transition-all">
              {/* Header with Collapsible Toggle on Desktop or Modal Trigger on Mobile */}
              <div
                onClick={() => handleCardClick("services")}
                className={`flex items-center justify-between cursor-pointer select-none group ${
                  isTopServicesOpen ? "lg:mb-4 lg:pb-3 lg:border-b lg:border-slate-100" : ""
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <h3 className="text-sm sm:text-base font-bold text-slate-900 leading-tight">
                    Popular Services
                  </h3>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <div className="w-7 h-7 rounded-lg bg-slate-100 flex items-center justify-center text-slate-500 group-hover:bg-slate-200 transition-colors shrink-0">
                    <ChevronRight className="h-4 w-4 lg:hidden text-slate-500" />
                    <ChevronDown
                      className={`hidden lg:block h-4 w-4 transition-transform duration-200 ${
                        isTopServicesOpen ? "rotate-180" : "rotate-0"
                      }`}
                    />
                  </div>
                </div>
              </div>

              {/* Collapsible Content - Desktop Only */}
              {isTopServicesOpen && (
                <div className="hidden lg:block animate-in fade-in duration-200">
                  {stats.topServices.length === 0 ? (
                    <p className="text-xs text-slate-400 py-4 text-center">No service booking data yet</p>
                  ) : (
                    <div className="space-y-3">
                      {stats.topServices.map((svc, idx) => {
                        const maxCount = Math.max(...stats.topServices.map((s) => s.count), 1);
                        const pct = Math.round((svc.count / maxCount) * 100);
                        return (
                          <div key={svc.name} className="space-y-1.5">
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-semibold text-slate-800 truncate max-w-[180px]">
                                {idx + 1}. {svc.name}
                              </span>
                              <span className="font-semibold text-blue-600 shrink-0">
                                {svc.count} booked
                              </span>
                            </div>
                            <div className="w-full bg-slate-100 h-1.5 rounded-full overflow-hidden">
                              <div
                                className="bg-blue-600 h-full rounded-full transition-all duration-500"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Mobile Centered Modal for Cards */}
      {isClientMounted && typeof document !== "undefined" && activeMobileModal !== null && stats && createPortal(
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="mobile-card-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs lg:hidden animate-in fade-in duration-200"
          onClick={() => setActiveMobileModal(null)}
        >
          <div
            className="relative w-full max-w-sm sm:max-w-md bg-white rounded-2xl shadow-2xl border border-slate-200/90 overflow-hidden flex flex-col max-h-[85vh] animate-in zoom-in-95 duration-200 my-auto"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="flex items-center justify-between px-4 py-3.5 border-b border-slate-100 bg-slate-50/80 shrink-0">
              <h3 id="mobile-card-modal-title" className="text-sm font-bold text-slate-900 leading-tight">
                {activeMobileModal === "schedule" &&
                  (stats.isShowingTodayOnly ? "Today's Schedule" : "Recent Appointments")}
                {activeMobileModal === "month" && "Month-to-Date Summary"}
                {activeMobileModal === "services" && "Popular Services"}
              </h3>
              <button
                type="button"
                onClick={() => setActiveMobileModal(null)}
                aria-label="Close"
                className="w-8 h-8 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-200/60 flex items-center justify-center transition-colors -mr-1"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-4 overflow-y-auto">
              {activeMobileModal === "schedule" && (
                <div>
                  {stats.recentAppointments.length === 0 ? (
                    <div className="py-8 text-center">
                      <div className="w-12 h-12 rounded-xl bg-slate-100 flex items-center justify-center text-slate-400 mx-auto mb-3">
                        <Calendar className="h-6 w-6" />
                      </div>
                      <p className="font-semibold text-slate-800 text-sm">No appointments scheduled</p>
                      <p className="text-xs text-slate-400 mt-1 max-w-xs mx-auto">
                        New appointments booked online or via kiosk will appear here in real-time.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {stats.recentAppointments.map((appt) => {
                        const statusInfo = getStatusBadge(appt.status);
                        return (
                          <div
                            key={appt.id}
                            className="bg-slate-50/90 rounded-xl p-3.5 border border-slate-200/80 shadow-2xs space-y-2.5 transition-all"
                          >
                            {/* Top: Customer Name, Badges & Time */}
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="font-bold text-slate-900 text-sm truncate">
                                    {appt.customerName}
                                  </span>
                                  {appt.source === "WALK_IN" && (
                                    <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-purple-50 text-purple-700 border border-purple-200/60">
                                      Kiosk
                                    </span>
                                  )}
                                  {appt.partySize > 1 && (
                                    <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200/60">
                                      {appt.partySize} guests
                                    </span>
                                  )}
                                </div>
                                <a
                                  href={`tel:${appt.customerPhone}`}
                                  className="text-xs text-slate-500 hover:text-blue-600 transition-colors flex items-center gap-1.5 mt-1 font-mono"
                                >
                                  <Phone className="h-3 w-3 text-slate-400 shrink-0" />
                                  <span>{appt.customerPhone}</span>
                                </a>
                              </div>
                              <div className="text-right shrink-0">
                                <span className="block text-xs font-bold text-blue-600">
                                  {formatTime(appt.startAt)}
                                </span>
                                <span className="block text-[10px] text-slate-400 font-medium">
                                  {formatDate(appt.startAt)}
                                </span>
                              </div>
                            </div>

                            {/* Service chip */}
                            <div className="bg-white px-3 py-1.5 rounded-lg border border-slate-200/70 text-xs font-medium text-slate-700 truncate shadow-2xs">
                              {appt.serviceSummary}
                            </div>

                            {/* Bottom: Price & Status */}
                            <div className="flex items-center justify-between pt-0.5">
                              <span className="font-extrabold text-slate-900 text-sm">
                                ${appt.totalPrice}
                              </span>
                              <span
                                className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${statusInfo.className}`}
                              >
                                {statusInfo.label}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  <div className="mt-4 pt-3 border-t border-slate-100 text-center">
                    <Link
                      href="/admin/appointments"
                      onClick={() => setActiveMobileModal(null)}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 hover:text-blue-700 py-1"
                    >
                      <span>View all appointments</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                </div>
              )}

              {activeMobileModal === "month" && (
                <div className="space-y-3 divide-y divide-slate-100">
                  <div className="flex items-center justify-between pt-1 first:pt-0">
                    <span className="text-xs text-slate-500">Monthly appointments</span>
                    <span className="text-sm font-bold text-slate-900">
                      {stats.month.totalAppointments}
                    </span>
                  </div>
                  <div className="flex items-center justify-between pt-2.5">
                    <span className="text-xs text-slate-500">Completed bookings</span>
                    <span className="text-sm font-bold text-emerald-600">
                      {stats.month.completedCount}
                    </span>
                  </div>
                  <div className="flex items-center justify-between pt-2.5">
                    <span className="text-xs text-slate-500">Estimated revenue</span>
                    <span className="text-sm font-bold text-slate-900">
                      ${stats.month.estimatedRevenue.toFixed(2)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between pt-2.5">
                    <span className="text-xs text-slate-500">Total customer profiles</span>
                    <span className="text-sm font-bold text-blue-600">
                      {stats.totalCustomers} clients
                    </span>
                  </div>
                </div>
              )}

              {activeMobileModal === "services" && (
                <div>
                  {stats.topServices.length === 0 ? (
                    <p className="text-xs text-slate-400 py-6 text-center">No service booking data yet</p>
                  ) : (
                    <div className="space-y-3">
                      {stats.topServices.map((svc, idx) => {
                        const maxCount = Math.max(...stats.topServices.map((s) => s.count), 1);
                        const pct = Math.round((svc.count / maxCount) * 100);
                        return (
                          <div key={svc.name} className="space-y-1.5">
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-semibold text-slate-800 truncate max-w-[200px]">
                                {idx + 1}. {svc.name}
                              </span>
                              <span className="font-semibold text-blue-600 shrink-0">
                                {svc.count} booked
                              </span>
                            </div>
                            <div className="w-full bg-slate-100 h-1.5 rounded-full overflow-hidden">
                              <div
                                className="bg-blue-600 h-full rounded-full transition-all duration-500"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Floating Action Button (FAB) Speed Dial for Mobile */}
      <AdminMobileFAB actions={mobileActions} />
    </div>
  );
}
