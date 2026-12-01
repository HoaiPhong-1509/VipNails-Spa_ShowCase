"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { fetchApi } from "../../../../lib/api-client";
import { AdminPageHeader } from "../../../../components/admin/AdminPageHeader";
import { MiniCalendarModal } from "../../../../components/ui/MiniCalendar";
import { Select } from "../../../../components/ui/Select";
import { Alert } from "../../../../components/ui/Alert";
import { TableColumnFilter } from "../../../../components/admin/TableColumnFilter";
import { AdminMobileFAB, type MobileFabAction, type MobileFabFilterGroup } from "../../../../components/admin/AdminMobileFAB";
import {
  UserCheck,
  Calendar as CalendarIcon,
  Phone,
  Users,
  X,
  Search,
  Eye,
  RefreshCw,
  Store,
  Globe,
  FileText,
  Gift,
  ChevronLeft,
  ChevronRight,
  FilterX,
  UserPlus,
  Plus,
} from "lucide-react";
import { CreateWalkInModal } from "../../../../components/admin/appointments/CreateWalkInModal";
import { useSalonTimezone } from "../../../../components/admin/SalonTimezoneContext";
import { useOperationalRealtime } from "../../../../components/admin/OperationalRealtimeContext";

interface CheckInRecord {
  id: string;
  customerName: string;
  customerPhone: string;
  customerEmail: string | null;
  partySize: number;
  checkedInAt: string;
  checkInBusinessDate: string | null;
  startAt: string;
  endAt: string;
  status: string;
  source: "ONLINE" | "WALK_IN";
  notes: string | null;
  serviceNameSnapshot?: string;
  priceSnapshot?: string;
  visitCount?: number;
  activeReward?: {
    claimCode: string;
    rewardSummary: string;
  } | null;
}

interface CheckInSummary {
  totalCheckIns: number;
  walkInCount: number;
  onlineCount: number;
  totalGuests: number;
}

interface CheckInsApiResponse {
  data: CheckInRecord[];
  meta: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  };
  summary: CheckInSummary;
}

type DateFilterMode = "TODAY" | "ALL" | "CUSTOM";

const CHECKIN_SOURCE_OPTIONS = [
  { value: "ALL", label: "All Check-ins" },
  { value: "WALK_IN", label: "Walk-in Only" },
  { value: "ONLINE", label: "Online Only" },
];

function CheckInContent() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { todayStr, formatTime, formatDate } = useSalonTimezone();

  const initialPage = React.useMemo(() => {
    const p = Number(searchParams?.get("page"));
    return p > 0 ? p : 1;
  }, [searchParams]);

  const initialLimit = React.useMemo(() => {
    const l = Number(searchParams?.get("limit"));
    return [10, 20, 50].includes(l) ? l : 10;
  }, [searchParams]);

  const initialSearch = React.useMemo(
    () => searchParams?.get("search") || "",
    [searchParams],
  );

  const initialSource = React.useMemo(
    () => searchParams?.get("source") || "ALL",
    [searchParams],
  );

  const initialDateMode = React.useMemo<DateFilterMode>(() => {
    const d = searchParams?.get("date");
    if (d === "ALL" || d === "CUSTOM" || d === "TODAY") return d;
    return "TODAY";
  }, [searchParams]);

  const initialCustomDate = React.useMemo(
    () => searchParams?.get("customDate") || todayStr,
    [searchParams, todayStr],
  );

  // Data & State
  const [checkIns, setCheckIns] = React.useState<CheckInRecord[]>([]);
  const [meta, setMeta] = React.useState({
    total: 0,
    page: initialPage,
    limit: initialLimit,
    totalPages: 1,
  });
  const [summary, setSummary] = React.useState<CheckInSummary>({
    totalCheckIns: 0,
    walkInCount: 0,
    onlineCount: 0,
    totalGuests: 0,
  });

  const [page, setPage] = React.useState<number>(initialPage);
  const [limit, setLimit] = React.useState<number>(initialLimit);
  const [searchQuery, setSearchQuery] = React.useState<string>(initialSearch);
  const [searchTerm, setSearchTerm] = React.useState<string>(initialSearch);
  const [sourceFilter, setSourceFilter] = React.useState<string>(initialSource);
  const [dateFilterMode, setDateFilterMode] =
    React.useState<DateFilterMode>(initialDateMode);
  const [customDate, setCustomDate] = React.useState<string>(initialCustomDate);

  const [isLoading, setIsLoading] = React.useState(true);
  const [isRefreshing, setIsRefreshing] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [isCalendarOpen, setIsCalendarOpen] = React.useState(false);
  const [selectedDetailRecord, setSelectedDetailRecord] =
    React.useState<CheckInRecord | null>(null);
  const [isWalkInModalOpen, setIsWalkInModalOpen] = React.useState(false);
  const [refreshTrigger, setRefreshTrigger] = React.useState(0);
  const { refreshTick } = useOperationalRealtime();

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

  // Synchronize URL search params with active state
  React.useEffect(() => {
    const params = new URLSearchParams();
    if (page > 1) params.set("page", String(page));
    if (limit !== 10) params.set("limit", String(limit));
    if (searchTerm) params.set("search", searchTerm);
    if (sourceFilter !== "ALL") params.set("source", sourceFilter);
    if (dateFilterMode !== "TODAY") params.set("date", dateFilterMode);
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
    page,
    limit,
    searchTerm,
    sourceFilter,
    dateFilterMode,
    customDate,
    pathname,
    router,
    searchParams,
  ]);

  // Fetch check-ins from server
  React.useEffect(() => {
    let isMounted = true;
    const params = new URLSearchParams();
    params.set("page", String(page));
    params.set("limit", String(limit));

    if (dateFilterMode === "TODAY") {
      params.set("date", todayStr);
    } else if (dateFilterMode === "CUSTOM") {
      params.set("date", customDate);
    } else {
      params.set("date", "ALL");
    }

    if (sourceFilter !== "ALL") {
      params.set("source", sourceFilter);
    }

    if (searchTerm) {
      params.set("search", searchTerm);
    }

    fetchApi<CheckInsApiResponse>(`/api/admin/check-ins?${params.toString()}`)
      .then((response) => {
        if (isMounted) {
          setCheckIns(response.data || []);
          setMeta(
            response.meta || {
              total: 0,
              page,
              limit,
              totalPages: 1,
            },
          );
          setSummary(
            response.summary || {
              totalCheckIns: 0,
              walkInCount: 0,
              onlineCount: 0,
              totalGuests: 0,
            },
          );
          setIsLoading(false);
          setIsRefreshing(false);
        }
      })
      .catch((err: unknown) => {
        if (isMounted) {
          setError((err as Error).message || "Failed to load check-in records");
          setIsLoading(false);
          setIsRefreshing(false);
        }
      });

    return () => {
      isMounted = false;
    };
  }, [
    page,
    limit,
    dateFilterMode,
    customDate,
    todayStr,
    sourceFilter,
    searchTerm,
    refreshTrigger,
    refreshTick,
  ]);

  const handleRefresh = () => {
    setIsRefreshing(true);
    setError(null);
    setRefreshTrigger((prev) => prev + 1);
  };

  const handleClearAllFilters = () => {
    setSearchQuery("");
    setSearchTerm("");
    setSourceFilter("ALL");
    setDateFilterMode("TODAY");
    setCustomDate(todayStr);
    setPage(1);
  };

  const [isUpdatingStatus, setIsUpdatingStatus] = React.useState(false);

  const handleUpdateStatus = async (id: string, newStatus: string) => {
    setIsUpdatingStatus(true);
    try {
      await fetchApi(`/api/admin/appointments/${id}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status: newStatus }),
      });
      setSelectedDetailRecord(null);
      handleRefresh();
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "Failed to update status."
      );
    } finally {
      setIsUpdatingStatus(false);
    }
  };

  const isAnyFilterActive =
    searchQuery.trim() !== "" ||
    sourceFilter !== "ALL" ||
    dateFilterMode !== "TODAY";

  const getSourceBadge = (source: "ONLINE" | "WALK_IN") => {
    if (source === "WALK_IN") {
      return (
        <span className="inline-flex items-center gap-1.5 bg-purple-50 text-purple-700 px-2.5 py-0.5 rounded-full text-xs font-semibold border border-purple-200/80">
          <Store className="h-3 w-3" />
          <span>Walk-in</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 bg-sky-50 text-sky-700 px-2.5 py-0.5 rounded-full text-xs font-semibold border border-sky-200/80">
        <Globe className="h-3 w-3" />
        <span>Online</span>
      </span>
    );
  };

  const mobileActions: MobileFabAction[] = [
    {
      id: "new-walkin",
      label: "New Walk-in",
      icon: Plus,
      variant: "primary",
      onClick: () => setIsWalkInModalOpen(true),
    },
    {
      id: "refresh-checkin",
      label: "Refresh Queue",
      icon: RefreshCw,
      variant: "secondary",
      onClick: handleRefresh,
    },
    {
      id: "loyalty-events",
      label: "Loyalty Events",
      icon: Gift,
      variant: "secondary",
      onClick: () => router.push("/admin/events"),
    },
  ];

  const mobileFilters: MobileFabFilterGroup[] = [
    {
      id: "date",
      title: "Date",
      value: dateFilterMode,
      activeLabel:
        dateFilterMode === "ALL"
          ? "All Dates"
          : dateFilterMode === "CUSTOM"
          ? formatDate(customDate, "MMM d")
          : undefined,
      options: [
        { value: "TODAY", label: "Today" },
        { value: "ALL", label: "All Dates" },
        { value: "CUSTOM", label: `Pick Date (${formatDate(customDate, "MMM d, yyyy")})` },
      ],
      onChange: (val) => {
        if (val === "CUSTOM") {
          setDateFilterMode("CUSTOM");
          setIsCalendarOpen(true);
        } else {
          setDateFilterMode(val as "TODAY" | "ALL" | "CUSTOM");
          setPage(1);
        }
      },
    },
    {
      id: "source",
      title: "Source",
      value: sourceFilter,
      activeLabel: CHECKIN_SOURCE_OPTIONS.find((o) => o.value === sourceFilter)?.label,
      options: CHECKIN_SOURCE_OPTIONS,
      onChange: (val) => {
        setSourceFilter(val);
        setPage(1);
      },
    },
  ];

  return (
    <div className="space-y-3.5 pb-8">
      {/* Header */}
      <AdminPageHeader badge="Reception" title="Check-in">
        <div className="flex items-center gap-2">
          {/* New Walk-in Button (Desktop only; on mobile it is inside the + FAB) */}
          <button
            type="button"
            onClick={() => setIsWalkInModalOpen(true)}
            className="hidden md:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 border border-transparent text-white text-xs font-semibold transition-colors shadow-2xs cursor-pointer"
            title="Create new walk-in check-in"
          >
            <UserPlus className="h-4 w-4" />
            <span>New Walk-in</span>
          </button>
          <Link
            href="/admin/events"
            className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-100 text-xs font-semibold text-slate-700 hover:bg-slate-200 border border-slate-200/80 transition-all cursor-pointer"
          >
            <Gift className="h-4 w-4 text-purple-600" />
            <span>Loyalty Events</span>
          </Link>
          <button
            onClick={handleRefresh}
            disabled={isRefreshing || isLoading}
            className="hidden md:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 border border-slate-200/80 transition-all shadow-2xs disabled:opacity-50 cursor-pointer"
            title="Refresh data"
          >
            <RefreshCw
              className={`h-4 w-4 text-blue-600 ${isRefreshing ? "animate-spin" : ""}`}
            />
            <span>Refresh</span>
          </button>
        </div>
      </AdminPageHeader>

      {/* Operational Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white rounded-xl p-4 sm:p-5 border border-slate-200/80 shadow-2xs flex items-center justify-between">
          <div>
            <span className="text-xs font-medium text-slate-500">
              Total Check-ins
            </span>
            <div className="text-2xl sm:text-3xl font-bold text-slate-900 mt-1">
              {summary.totalCheckIns}
            </div>
          </div>
          <div className="w-10 h-10 rounded-lg bg-blue-50 flex items-center justify-center text-blue-600 shrink-0">
            <UserCheck className="h-5 w-5" />
          </div>
        </div>

        <div className="bg-white rounded-xl p-4 sm:p-5 border border-slate-200/80 shadow-2xs flex items-center justify-between">
          <div>
            <span className="text-xs font-medium text-slate-500">
              Walk-in Clients
            </span>
            <div className="text-2xl sm:text-3xl font-bold text-slate-900 mt-1">
              {summary.walkInCount}
            </div>
          </div>
          <div className="w-10 h-10 rounded-lg bg-purple-50 flex items-center justify-center text-purple-600 shrink-0">
            <Store className="h-5 w-5" />
          </div>
        </div>

        <div className="bg-white rounded-xl p-4 sm:p-5 border border-slate-200/80 shadow-2xs flex items-center justify-between">
          <div>
            <span className="text-xs font-medium text-slate-500">
              Online Clients
            </span>
            <div className="text-2xl sm:text-3xl font-bold text-slate-900 mt-1">
              {summary.onlineCount}
            </div>
          </div>
          <div className="w-10 h-10 rounded-lg bg-sky-50 flex items-center justify-center text-sky-600 shrink-0">
            <Globe className="h-5 w-5" />
          </div>
        </div>

        <div className="bg-white rounded-xl p-4 sm:p-5 border border-slate-200/80 shadow-2xs flex items-center justify-between">
          <div>
            <span className="text-xs font-medium text-slate-500">
              Total Party Size
            </span>
            <div className="text-2xl sm:text-3xl font-bold text-slate-900 mt-1">
              {summary.totalGuests}
            </div>
          </div>
          <div className="w-10 h-10 rounded-lg bg-emerald-50 flex items-center justify-center text-emerald-600 shrink-0">
            <Users className="h-5 w-5" />
          </div>
        </div>
      </div>

      {/* Filter / Search Toolbar (Single row, no enclosing card) */}
      <div className="space-y-2">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          {/* Left: Search Bar */}
          <div className="relative flex-1 max-w-md">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <input
              type="text"
              placeholder="Search client, phone, service, notes..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full rounded-xl bg-white border border-slate-200/80 pl-10 pr-10 py-2 sm:py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 transition-all font-medium"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                title="Clear search"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          {/* Right: Date Filter Tabs, Reset Action & Count (Desktop) */}
          <div className="hidden md:flex flex-wrap items-center gap-1.5 sm:gap-2">
            <span className="text-xs font-medium text-slate-500 mr-0.5 shrink-0">
              Date:
            </span>

            <button
              type="button"
              onClick={() => {
                setDateFilterMode("TODAY");
                setPage(1);
              }}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer shadow-2xs ${
                dateFilterMode === "TODAY"
                  ? "bg-blue-600 text-white"
                  : "bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900 border border-slate-200/80"
              }`}
            >
              Today
            </button>

            <button
              type="button"
              onClick={() => {
                setDateFilterMode("ALL");
                setPage(1);
              }}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer shadow-2xs ${
                dateFilterMode === "ALL"
                  ? "bg-blue-600 text-white"
                  : "bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900 border border-slate-200/80"
              }`}
            >
              All Dates
            </button>

            <button
              type="button"
              onClick={() => {
                setDateFilterMode("CUSTOM");
                setIsCalendarOpen(true);
              }}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer shadow-2xs ${
                dateFilterMode === "CUSTOM"
                  ? "bg-blue-600 text-white"
                  : "bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900 border border-slate-200/80"
              }`}
            >
              <CalendarIcon className="h-3.5 w-3.5" />
              <span>
                {dateFilterMode === "CUSTOM"
                  ? formatDate(customDate, "MMM d, yyyy")
                  : "Pick Date"}
              </span>
            </button>

            {/* Reset Filters action */}
            {isAnyFilterActive && (
              <button
                type="button"
                onClick={handleClearAllFilters}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-blue-50/70 text-xs font-semibold text-blue-700 hover:bg-blue-100/70 border border-blue-200/60 cursor-pointer transition-all ml-1"
              >
                <FilterX className="h-3.5 w-3.5" />
                <span>Reset</span>
              </button>
            )}

            {/* Count */}
            <div className="text-xs font-semibold text-slate-500 pl-2 shrink-0">
              {meta.total} {meta.total === 1 ? "check-in" : "check-ins"}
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
            {dateFilterMode !== "TODAY" && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white text-slate-700 font-semibold border border-slate-200/80 shadow-2xs">
                Date: {dateFilterMode === "ALL" ? "All Dates" : customDate}
                <button
                  type="button"
                  onClick={() => setDateFilterMode("TODAY")}
                  className="hover:text-rose-600 cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            )}
            {sourceFilter !== "ALL" && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white text-slate-700 font-semibold border border-slate-200/80 shadow-2xs">
                Source: {CHECKIN_SOURCE_OPTIONS.find((o) => o.value === sourceFilter)?.label}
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

      <MiniCalendarModal
        isOpen={isCalendarOpen}
        onClose={() => setIsCalendarOpen(false)}
        selectedDate={customDate}
        todayDateStr={todayStr}
        onChange={(newDate) => {
          setCustomDate(newDate);
          if (newDate === todayStr) {
            setDateFilterMode("TODAY");
          } else {
            setDateFilterMode("CUSTOM");
          }
          setPage(1);
          setIsCalendarOpen(false);
        }}
        title="Choose Check-in Date"
      />

      {/* Error state */}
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

      {/* Main List Table / Cards */}
      <div className="bg-transparent md:bg-white md:rounded-xl md:border md:border-slate-200/80 md:shadow-2xs overflow-hidden">
        {isLoading ? (
          <div className="p-12 text-center text-sm font-semibold text-slate-400 bg-white rounded-xl border border-slate-200/80 shadow-2xs">
            <RefreshCw className="h-5 w-5 animate-spin mx-auto mb-2 text-blue-600" />
            Loading check-in records...
          </div>
        ) : checkIns.length === 0 ? (
          <div className="bg-white rounded-xl p-12 text-center border border-slate-200/80 md:border-0 shadow-2xs md:shadow-none space-y-3">
            <div className="w-12 h-12 rounded-xl bg-slate-100 flex items-center justify-center text-slate-400 mx-auto">
              <UserCheck className="h-6 w-6" />
            </div>
            <div className="space-y-1">
              <h3 className="text-base font-bold text-slate-900">
                No check-in records found
              </h3>
              <p className="text-xs sm:text-sm text-slate-400 max-w-sm mx-auto">
                {isAnyFilterActive
                  ? "No clients match your current search and filter criteria. Try adjusting your filters."
                  : "No client check-ins recorded for the selected date."}
              </p>
            </div>
            {isAnyFilterActive && (
              <button
                type="button"
                onClick={handleClearAllFilters}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 text-xs font-semibold text-slate-700 hover:bg-slate-200 cursor-pointer transition-all"
              >
                <FilterX className="h-3.5 w-3.5" />
                <span>Clear all filters</span>
              </button>
            )}
          </div>
        ) : (
          <>
            {/* Desktop Table View */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse min-w-[900px]">
                <thead>
                  <tr className="bg-slate-50/80 text-[10px] font-medium text-slate-500 border-b border-slate-100">
                    <th className="py-2 px-3.5 whitespace-nowrap">Time In</th>
                    <th className="py-2 px-3.5 whitespace-nowrap">Client</th>
                    <th className="py-2 px-3.5 whitespace-nowrap">
                      <TableColumnFilter
                        title="Source"
                        value={sourceFilter}
                        onChange={(val) => {
                          setSourceFilter(val);
                          setPage(1);
                        }}
                        options={CHECKIN_SOURCE_OPTIONS}
                      />
                    </th>
                    <th className="py-2 px-3.5 whitespace-nowrap">Party</th>
                    <th className="py-2 px-3.5 whitespace-nowrap">Visits / Loyalty</th>
                    <th className="py-2 px-3.5 text-right whitespace-nowrap">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {checkIns.map((item) => (
                    <tr
                      key={item.id}
                      onClick={() => setSelectedDetailRecord(item)}
                      className="hover:bg-slate-50/60 transition-colors cursor-pointer"
                    >
                      <td className="py-2.5 px-3.5 font-medium text-slate-900 whitespace-nowrap">
                        <div className="flex flex-col">
                          <span className="text-[12px]">{formatTime(item.checkedInAt)}</span>
                          <span className="text-[10px] text-slate-400">
                            {formatDate(item.checkedInAt)}
                          </span>
                        </div>
                      </td>

                      <td className="py-2.5 px-3.5 font-medium text-slate-900">
                        <div className="flex flex-col">
                          <span className="font-semibold text-[12px]">
                            {item.customerName}
                          </span>
                          <div className="flex items-center gap-1 text-[11px] text-slate-400">
                            <Phone className="h-3 w-3" />
                            <span>{item.customerPhone}</span>
                          </div>
                        </div>
                      </td>

                      <td className="py-2.5 px-3.5 whitespace-nowrap">
                        {getSourceBadge(item.source)}
                      </td>

                      <td className="py-2.5 px-3.5 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1 font-medium text-slate-700 bg-slate-100 px-2 py-0.5 rounded-md text-[11px] border border-slate-200/80">
                          <Users className="h-3 w-3" />
                          <span>{item.partySize}</span>
                        </span>
                      </td>

                      <td className="py-2.5 px-3.5 whitespace-nowrap">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-blue-50 text-blue-700 border border-blue-100">
                            {item.visitCount && item.visitCount > 1
                              ? `${item.visitCount} visits`
                              : "1st visit"}
                          </span>
                          {item.activeReward && (
                            <span
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200"
                              title={`Reward: ${item.activeReward.rewardSummary} (${item.activeReward.claimCode})`}
                            >
                              <Gift className="h-3 w-3 text-amber-500" />
                              <span>Reward</span>
                            </span>
                          )}
                        </div>
                      </td>

                      <td
                        className="py-2.5 px-3.5 text-right whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="flex items-center justify-end gap-1.5">
                          {item.status === "CHECKED_IN" && (
                            <button
                              type="button"
                              onClick={() => handleUpdateStatus(item.id, "COMPLETED")}
                              disabled={isUpdatingStatus}
                              className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200/60 transition-colors cursor-pointer shadow-2xs"
                              title="Mark service completed"
                            >
                              Completed
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setSelectedDetailRecord(item)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200/80 transition-colors cursor-pointer"
                          >
                            <Eye size={13} className="text-slate-500" />
                            <span>Detail</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards View */}
            <div className="block md:hidden space-y-2">
              {checkIns.map((item) => (
                <div
                  key={item.id}
                  onClick={() => setSelectedDetailRecord(item)}
                  className="bg-white rounded-xl p-3 space-y-1.5 hover:bg-slate-50/80 transition-colors cursor-pointer"
                >
                  {/* Row 1: Customer Name + Party Size & Source Badge */}
                  <div className="flex items-center justify-between gap-2 min-w-0">
                    <div className="flex items-center gap-1.5 min-w-0 truncate">
                      <span className="font-semibold text-slate-900 text-xs sm:text-[13px] truncate">
                        {item.customerName}
                      </span>
                      {item.partySize > 1 && (
                        <span className="inline-flex items-center gap-0.5 text-[10px] font-bold bg-purple-50 text-purple-700 px-1.5 py-0.2 rounded border border-purple-200 shrink-0">
                          <Users size={9} className="shrink-0" />
                          <span>{item.partySize}p</span>
                        </span>
                      )}
                    </div>
                    <div className="shrink-0">
                      {getSourceBadge(item.source)}
                    </div>
                  </div>

                  {/* Row 2: Time & Visits / Loyalty badge + Detail button */}
                  <div className="flex items-center justify-between gap-2 pt-0.5 text-xs">
                    <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                      <span className="font-medium text-slate-500 text-[11px] shrink-0">
                        {formatTime(item.checkedInAt)}
                      </span>
                      <span className="text-slate-300">•</span>
                      <span className="inline-flex items-center gap-1 px-2 py-0.2 rounded-full text-[10px] font-semibold bg-blue-50 text-blue-700 border border-blue-100">
                        {item.visitCount && item.visitCount > 1
                          ? `${item.visitCount} visits`
                          : "1st visit"}
                      </span>
                      {item.activeReward && (
                        <span
                          className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded-full text-[9px] font-bold bg-amber-50 text-amber-700 border border-amber-200"
                          title={item.activeReward.rewardSummary}
                        >
                          <Gift className="h-2.5 w-2.5 text-amber-500" />
                          <span>Reward</span>
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedDetailRecord(item);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-lg bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200/80 transition-colors cursor-pointer"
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
              <div className="p-4 sm:p-5 bg-white rounded-xl border border-slate-200/80 md:border-0 md:border-t md:border-slate-100 md:rounded-none shadow-2xs md:shadow-none mt-2 md:mt-0 flex flex-col sm:flex-row items-center justify-between gap-4 text-sm">
                <div className="flex items-center gap-4 flex-wrap">
                  <span className="text-xs text-slate-500">
                    Showing{" "}
                    <strong className="text-slate-900">
                      {(meta.page - 1) * meta.limit + 1}
                    </strong>{" "}
                    to{" "}
                    <strong className="text-slate-900">
                      {Math.min(meta.page * meta.limit, meta.total)}
                    </strong>{" "}
                    of <strong className="text-slate-900">{meta.total}</strong>{" "}
                    check-ins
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
                      className="py-1 px-2.5 text-xs font-semibold bg-slate-50 border border-slate-200/80 rounded-lg text-slate-700"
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
                    className="p-2 rounded-lg border border-slate-200/80 text-slate-600 hover:bg-slate-50 transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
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
                            className={`min-w-8 h-8 px-2 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                              p === meta.page
                                ? "bg-blue-600 text-white shadow-2xs"
                                : "bg-slate-50 text-slate-700 hover:bg-slate-100 border border-slate-200/60"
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
                    className="p-2 rounded-lg border border-slate-200/80 text-slate-600 hover:bg-slate-50 transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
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

      {/* Client Detail Modal */}
      {selectedDetailRecord && (
        <div
          className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs z-50 flex items-center justify-center p-3 sm:p-4"
          onClick={() => setSelectedDetailRecord(null)}
        >
          <div
            className="bg-white rounded-xl p-5 sm:p-6 max-w-md w-full shadow-xl border border-slate-200/80 space-y-4 animate-in fade-in zoom-in-95 duration-150"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-blue-50 flex items-center justify-center text-blue-600 shrink-0">
                  <UserCheck className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="font-bold text-base text-slate-900">
                    {selectedDetailRecord.customerName}
                  </h3>
                  <div className="flex items-center gap-1.5 text-xs text-slate-400 mt-0.5">
                    <Phone className="h-3 w-3" />
                    <span>{selectedDetailRecord.customerPhone}</span>
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedDetailRecord(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-700 transition-colors cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="space-y-2.5 text-xs sm:text-sm">
              <div className="flex items-center justify-between py-1">
                <span className="text-slate-500">Check-in Source:</span>
                <div>{getSourceBadge(selectedDetailRecord.source)}</div>
              </div>

              <div className="flex items-center justify-between py-1">
                <span className="text-slate-500">Checked In At:</span>
                <span className="font-semibold text-slate-900">
                  {formatDate(selectedDetailRecord.checkedInAt)}{" "}
                  {formatTime(selectedDetailRecord.checkedInAt)}
                </span>
              </div>

              {selectedDetailRecord.customerEmail && (
                <div className="flex items-center justify-between py-1">
                  <span className="text-slate-500">Email:</span>
                  <span className="font-semibold text-slate-900">
                    {selectedDetailRecord.customerEmail}
                  </span>
                </div>
              )}

              <div className="flex items-center justify-between py-1">
                <span className="text-slate-500">Party Size:</span>
                <span className="font-semibold text-slate-900">
                  {selectedDetailRecord.partySize}{" "}
                  {selectedDetailRecord.partySize === 1 ? "guest" : "guests"}
                </span>
              </div>

              {/* Loyalty & Visits Info */}
              <div className="py-2.5 border-y border-slate-100 space-y-2">
                <div className="flex items-center justify-between py-0.5">
                  <span className="text-slate-500">Total Visits:</span>
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-100">
                    {selectedDetailRecord.visitCount && selectedDetailRecord.visitCount > 1
                      ? `${selectedDetailRecord.visitCount} visits recorded`
                      : "1st visit (New client)"}
                  </span>
                </div>

                {selectedDetailRecord.activeReward && (
                  <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200/80 space-y-1">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-amber-900">
                      <Gift className="h-3.5 w-3.5 text-amber-600" />
                      <span>Available Loyalty Reward</span>
                    </div>
                    <p className="text-xs text-amber-800">
                      {selectedDetailRecord.activeReward.rewardSummary}
                    </p>
                    <div className="text-[11px] font-mono font-semibold text-amber-900">
                      Claim Code: {selectedDetailRecord.activeReward.claimCode}
                    </div>
                  </div>
                )}
              </div>

              {selectedDetailRecord.notes && (
                <div className="pt-2 border-t border-slate-100">
                  <div className="flex items-center gap-1.5 text-slate-500 text-xs mb-1.5">
                    <FileText className="h-3.5 w-3.5" />
                    <span className="font-medium text-slate-700">
                      Client Notes:
                    </span>
                  </div>
                  <p className="bg-slate-50 p-3 rounded-lg border border-slate-200/80 text-xs text-slate-700 font-medium leading-relaxed">
                    {selectedDetailRecord.notes}
                  </p>
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-2">
              {selectedDetailRecord.status === "CHECKED_IN" ? (
                <div className="flex items-center gap-2 w-full sm:w-auto flex-1">
                  <button
                    type="button"
                    onClick={() => handleUpdateStatus(selectedDetailRecord.id, "COMPLETED")}
                    disabled={isUpdatingStatus}
                    className="flex-1 sm:flex-initial py-2 px-3 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white transition-colors cursor-pointer shadow-2xs text-center"
                  >
                    Completed
                  </button>
                  <button
                    type="button"
                    onClick={() => handleUpdateStatus(selectedDetailRecord.id, "CANCELLED")}
                    disabled={isUpdatingStatus}
                    className="flex-1 sm:flex-initial py-2 px-3 text-xs font-semibold rounded-lg bg-slate-100 hover:bg-rose-50 hover:text-rose-700 text-slate-700 transition-colors cursor-pointer text-center"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <div />
              )}
              <button
                type="button"
                onClick={() => setSelectedDetailRecord(null)}
                className="w-full sm:w-auto px-5 py-2 rounded-lg text-xs font-semibold bg-slate-100 text-slate-700 hover:bg-slate-200 transition-colors cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Front-desk Create Walk-in Modal */}
      <CreateWalkInModal
        isOpen={isWalkInModalOpen}
        onClose={() => setIsWalkInModalOpen(false)}
        onSuccess={() => {
          handleRefresh();
        }}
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

export default function AdminCheckInPage() {
  return (
    <React.Suspense
      fallback={
        <div className="p-8 text-center text-sm font-semibold text-slate-400">
          Loading Check-in...
        </div>
      }
    >
      <CheckInContent />
    </React.Suspense>
  );
}
