"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { fetchApi } from "../../../../lib/api-client";
import { AdminPageHeader } from "../../../../components/admin/AdminPageHeader";
import { MiniCalendarModal } from "../../../../components/ui/MiniCalendar";
import { Select } from "../../../../components/ui/Select";
import { Alert } from "../../../../components/ui/Alert";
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
} from "lucide-react";
import { format, parseISO, startOfToday } from "date-fns";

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
  serviceNameSnapshot: string;
  priceSnapshot: string;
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

function CheckInContent() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const todayStr = React.useMemo(() => format(startOfToday(), "yyyy-MM-dd"), []);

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
  const [refreshTrigger, setRefreshTrigger] = React.useState(0);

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

  const isAnyFilterActive =
    searchQuery.trim() !== "" ||
    sourceFilter !== "ALL" ||
    dateFilterMode !== "TODAY";

  const getSourceBadge = (source: "ONLINE" | "WALK_IN") => {
    if (source === "WALK_IN") {
      return (
        <span className="inline-flex items-center gap-1.5 bg-rose-50 text-primary px-3 py-1 rounded-full text-xs font-bold border border-rose-100">
          <Store className="h-3 w-3" />
          <span>Walk-in</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 bg-blue-50 text-blue-700 px-3 py-1 rounded-full text-xs font-bold border border-blue-100">
        <Globe className="h-3 w-3" />
        <span>Online</span>
      </span>
    );
  };

  const formatTime = (isoString: string) => {
    try {
      return format(parseISO(isoString), "hh:mm a");
    } catch {
      return isoString;
    }
  };

  const formatDate = (isoString: string) => {
    try {
      return format(parseISO(isoString), "MMM d, yyyy");
    } catch {
      return isoString;
    }
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Header */}
      <AdminPageHeader badge="Reception" title="Check-in">
        <div className="flex items-center gap-2">
          <Link
            href="/admin/events"
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-purple-50 text-sm font-semibold text-purple-700 hover:bg-purple-100 transition-all border-0 shadow-none"
          >
            <Gift className="h-4 w-4 text-purple-600" />
            <span className="hidden sm:inline">Loyalty Events</span>
          </Link>
          <button
            onClick={handleRefresh}
            disabled={isRefreshing || isLoading}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-white text-sm font-semibold text-foreground hover:bg-m3-surface-container transition-all border-0 shadow-none disabled:opacity-50 cursor-pointer"
            title="Refresh data"
          >
            <RefreshCw
              className={`h-4 w-4 text-primary ${isRefreshing ? "animate-spin" : ""}`}
            />
            <span>Refresh</span>
          </button>
        </div>
      </AdminPageHeader>

      {/* Operational Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white rounded-3xl p-4 sm:p-5 border-0 shadow-none flex items-center justify-between">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-muted">
              Total Check-ins
            </span>
            <div className="text-2xl sm:text-3xl font-extrabold text-foreground mt-1">
              {summary.totalCheckIns}
            </div>
          </div>
          <div className="w-10 h-10 rounded-2xl bg-m3-surface-container flex items-center justify-center text-primary shrink-0">
            <UserCheck className="h-5 w-5" />
          </div>
        </div>

        <div className="bg-white rounded-3xl p-4 sm:p-5 border-0 shadow-none flex items-center justify-between">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-muted">
              Walk-in Clients
            </span>
            <div className="text-2xl sm:text-3xl font-extrabold text-primary mt-1">
              {summary.walkInCount}
            </div>
          </div>
          <div className="w-10 h-10 rounded-2xl bg-rose-50 flex items-center justify-center text-primary shrink-0">
            <Store className="h-5 w-5" />
          </div>
        </div>

        <div className="bg-white rounded-3xl p-4 sm:p-5 border-0 shadow-none flex items-center justify-between">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-muted">
              Online Clients
            </span>
            <div className="text-2xl sm:text-3xl font-extrabold text-blue-600 mt-1">
              {summary.onlineCount}
            </div>
          </div>
          <div className="w-10 h-10 rounded-2xl bg-blue-50 flex items-center justify-center text-blue-600 shrink-0">
            <Globe className="h-5 w-5" />
          </div>
        </div>

        <div className="bg-white rounded-3xl p-4 sm:p-5 border-0 shadow-none flex items-center justify-between">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-muted">
              Total Party Size
            </span>
            <div className="text-2xl sm:text-3xl font-extrabold text-emerald-600 mt-1">
              {summary.totalGuests}
            </div>
          </div>
          <div className="w-10 h-10 rounded-2xl bg-emerald-50 flex items-center justify-center text-emerald-600 shrink-0">
            <Users className="h-5 w-5" />
          </div>
        </div>
      </div>

      {/* Filter / Search Toolbar */}
      <div className="bg-white rounded-3xl p-4 sm:p-5 border-0 shadow-none space-y-3.5 sm:space-y-4">
        {/* Row 1: Search, Source, Rows per page */}
        <div className="flex flex-col lg:flex-row gap-2.5 sm:gap-3 items-stretch lg:items-center justify-between">
          <div className="w-full lg:flex-1 flex flex-col sm:flex-row gap-2.5 sm:gap-3 items-stretch sm:items-center">
            {/* Search Input */}
            <div className="relative flex-1">
              <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-muted/60" />
              <input
                type="text"
                placeholder="Search client, phone, service, notes..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full rounded-2xl bg-m3-surface-container border-0 pl-11 pr-10 py-2.5 sm:py-3 text-sm text-foreground placeholder:text-muted/50 focus:outline-none focus:ring-2 focus:ring-primary/20 shadow-none font-medium"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-muted hover:text-foreground cursor-pointer"
                  title="Clear search"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            {/* Source Filter */}
            <div className="w-full sm:w-[200px] shrink-0">
              <Select
                value={sourceFilter}
                onValueChange={(val) => {
                  setSourceFilter(val);
                  setPage(1);
                }}
                options={[
                  { value: "ALL", label: "All Check-ins" },
                  { value: "WALK_IN", label: "Walk-in Only" },
                  { value: "ONLINE", label: "Online Only" },
                ]}
                containerClassName="w-full"
              />
            </div>
          </div>

          {/* Right Side: Total Check-ins Count */}
          <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0 pt-2 lg:pt-0 border-t border-stone-100 lg:border-t-0">
            <div className="text-xs font-semibold text-muted">
              {meta.total} {meta.total === 1 ? "check-in" : "check-ins"}
            </div>
          </div>
        </div>

        {/* Divider */}
        <div className="h-px bg-stone-100" />

        {/* Row 2: Date Filter Tabs & Reset Action */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            <span className="text-xs font-bold text-muted uppercase tracking-wider mr-1 shrink-0">
              Date:
            </span>

            <button
              type="button"
              onClick={() => {
                setDateFilterMode("TODAY");
                setPage(1);
              }}
              className={`px-3 sm:px-4 py-1.5 rounded-full text-xs font-bold transition-all border-0 shadow-none cursor-pointer ${
                dateFilterMode === "TODAY"
                  ? "bg-primary text-white"
                  : "bg-m3-surface-container text-foreground hover:bg-m3-surface-container-high"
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
              className={`px-3 sm:px-4 py-1.5 rounded-full text-xs font-bold transition-all border-0 shadow-none cursor-pointer ${
                dateFilterMode === "ALL"
                  ? "bg-primary text-white"
                  : "bg-m3-surface-container text-foreground hover:bg-m3-surface-container-high"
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
              className={`inline-flex items-center gap-1.5 px-3 sm:px-4 py-1.5 rounded-full text-xs font-bold transition-all border-0 shadow-none cursor-pointer ${
                dateFilterMode === "CUSTOM"
                  ? "bg-primary text-white"
                  : "bg-m3-surface-container text-foreground hover:bg-m3-surface-container-high"
              }`}
            >
              <CalendarIcon className="h-3.5 w-3.5" />
              <span>
                {dateFilterMode === "CUSTOM"
                  ? format(parseISO(customDate), "MMM d, yyyy")
                  : "Pick Date"}
              </span>
            </button>

            <MiniCalendarModal
              isOpen={isCalendarOpen}
              onClose={() => setIsCalendarOpen(false)}
              selectedDate={customDate}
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
          </div>

          {/* Reset Filters action */}
          {isAnyFilterActive && (
            <button
              type="button"
              onClick={handleClearAllFilters}
              className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:text-primary-hover px-2.5 py-1 rounded-xl hover:bg-m3-surface-container transition-all cursor-pointer"
            >
              <FilterX className="h-3.5 w-3.5" />
              <span>Reset filters</span>
            </button>
          )}
        </div>
      </div>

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
      <div className="bg-transparent md:bg-white md:rounded-3xl p-0 md:p-6 border-0 shadow-none">
        {isLoading ? (
          <div className="p-12 text-center text-sm font-semibold text-muted bg-white rounded-3xl border border-stone-200/80 shadow-xs">
            <RefreshCw className="h-5 w-5 animate-spin mx-auto mb-2 text-primary" />
            Loading check-in records...
          </div>
        ) : checkIns.length === 0 ? (
          <div className="bg-white rounded-3xl p-12 text-center border-0 shadow-none space-y-3">
            <div className="w-14 h-14 rounded-2xl bg-m3-surface-container flex items-center justify-center text-muted mx-auto">
              <UserCheck className="h-7 w-7" />
            </div>
            <div className="space-y-1">
              <h3 className="text-base font-bold text-foreground">
                No check-in records found
              </h3>
              <p className="text-xs sm:text-sm text-muted max-w-sm mx-auto">
                {isAnyFilterActive
                  ? "No clients match your current search and filter criteria. Try adjusting your filters."
                  : "No client check-ins recorded for the selected date."}
              </p>
            </div>
            {isAnyFilterActive && (
              <button
                type="button"
                onClick={handleClearAllFilters}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-m3-surface-container text-xs font-bold text-primary hover:bg-m3-surface-container-high cursor-pointer transition-all"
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
                  <tr className="bg-m3-surface-container/70 text-[11px] font-bold uppercase tracking-wider text-muted">
                    <th className="py-3 px-3 rounded-l-2xl whitespace-nowrap">
                      Time In
                    </th>
                    <th className="py-3 px-3 whitespace-nowrap">Client</th>
                    <th className="py-3 px-3 whitespace-nowrap">Source</th>
                    <th className="py-3 px-3 whitespace-nowrap">Party</th>
                    <th className="py-3 px-3 whitespace-nowrap">Service</th>
                    <th className="py-3 px-3 whitespace-nowrap">Est. Price</th>
                    <th className="py-3 px-3 text-right rounded-r-2xl whitespace-nowrap">
                      Action
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {checkIns.map((item) => (
                    <tr
                      key={item.id}
                      className="hover:bg-m3-surface-container/30 transition-colors"
                    >
                      <td className="py-3.5 px-3 font-semibold text-foreground whitespace-nowrap">
                        <div className="flex flex-col">
                          <span>{formatTime(item.checkedInAt)}</span>
                          <span className="text-[10px] text-muted">
                            {formatDate(item.checkedInAt)}
                          </span>
                        </div>
                      </td>

                      <td className="py-3.5 px-3 font-medium text-foreground">
                        <div className="flex flex-col">
                          <span className="font-bold text-sm">
                            {item.customerName}
                          </span>
                          <div className="flex items-center gap-1 text-[11px] text-muted">
                            <Phone className="h-3 w-3" />
                            <span>{item.customerPhone}</span>
                          </div>
                        </div>
                      </td>

                      <td className="py-3.5 px-3 whitespace-nowrap">
                        {getSourceBadge(item.source)}
                      </td>

                      <td className="py-3.5 px-3 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1 font-bold text-stone-700 bg-stone-100 px-2.5 py-0.5 rounded-full text-xs">
                          <Users className="h-3 w-3" />
                          <span>{item.partySize}</span>
                        </span>
                      </td>

                      <td className="py-3.5 px-3 text-muted max-w-[200px] truncate">
                        {item.serviceNameSnapshot || "General Service"}
                      </td>

                      <td className="py-3.5 px-3 font-bold text-stone-900 whitespace-nowrap">
                        ${item.priceSnapshot}
                      </td>

                      <td className="py-3.5 px-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setSelectedDetailRecord(item)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 transition-colors cursor-pointer"
                        >
                          <Eye size={13} className="text-stone-600" />
                          <span>Detail</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards View */}
            <div className="block md:hidden space-y-3">
              {checkIns.map((item) => (
                <div
                  key={item.id}
                  className="bg-white rounded-3xl p-4 border border-stone-200/80 shadow-xs space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h4 className="font-bold text-base text-foreground">
                        {item.customerName}
                      </h4>
                      <div className="flex items-center gap-1 text-xs text-muted mt-0.5">
                        <Phone className="h-3 w-3" />
                        <span>{item.customerPhone}</span>
                      </div>
                    </div>
                    {getSourceBadge(item.source)}
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs py-2 border-y border-stone-100">
                    <div>
                      <span className="text-muted block text-[11px]">
                        Check-in Time
                      </span>
                      <span className="font-semibold text-foreground">
                        {formatTime(item.checkedInAt)}
                      </span>
                    </div>
                    <div>
                      <span className="text-muted block text-[11px]">
                        Party Size
                      </span>
                      <span className="font-semibold text-foreground flex items-center gap-1">
                        <Users className="h-3 w-3" />
                        <span>{item.partySize}</span>
                      </span>
                    </div>
                    <div className="col-span-2">
                      <span className="text-muted block text-[11px]">
                        Service
                      </span>
                      <span className="font-medium text-foreground">
                        {item.serviceNameSnapshot || "General Service"}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-1">
                    <span className="font-bold text-base text-stone-900">
                      ${item.priceSnapshot}
                    </span>
                    <button
                      type="button"
                      onClick={() => setSelectedDetailRecord(item)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 transition-colors cursor-pointer"
                    >
                      <Eye size={13} className="text-stone-600" />
                      <span>Detail</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* Server-Side Pagination Bar */}
            {meta.total > 0 && (
              <div className="p-4 sm:p-5 border-t border-stone-100 flex flex-col sm:flex-row items-center justify-between gap-4 text-sm">
                <div className="flex items-center gap-4 flex-wrap">
                  <span className="text-xs text-muted">
                    Showing{" "}
                    <strong className="text-foreground">
                      {(meta.page - 1) * meta.limit + 1}
                    </strong>{" "}
                    to{" "}
                    <strong className="text-foreground">
                      {Math.min(meta.page * meta.limit, meta.total)}
                    </strong>{" "}
                    of <strong className="text-foreground">{meta.total}</strong>{" "}
                    check-ins
                  </span>

                  <div className="flex items-center gap-2 pl-3 border-l border-stone-200">
                    <span className="text-xs text-muted whitespace-nowrap">Rows per page:</span>
                    <Select
                      value={limit}
                      onValueChange={(val) => {
                        setLimit(Number(val));
                        setPage(1);
                      }}
                      dropdownPosition="top"
                      containerClassName="w-20"
                      className="py-1.5 px-3 text-xs font-bold bg-m3-surface-container rounded-xl"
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
                    className="p-2 rounded-xl border border-stone-200 text-foreground hover:bg-stone-50 transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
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
                            <span className="px-2 text-xs text-muted">...</span>
                          )}
                          <button
                            type="button"
                            onClick={() => setPage(p)}
                            className={`min-w-8 h-8 px-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                              p === meta.page
                                ? "bg-primary text-white shadow-xs"
                                : "bg-m3-surface-container text-foreground hover:bg-m3-surface-container-high"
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

      {/* Client Detail Modal */}
      {selectedDetailRecord && (
        <div
          className="fixed inset-0 bg-stone-900/40 backdrop-blur-xs z-50 flex items-center justify-center p-3 sm:p-4"
          onClick={() => setSelectedDetailRecord(null)}
        >
          <div
            className="bg-white rounded-3xl p-6 sm:p-7 max-w-md w-full shadow-2xl space-y-4 animate-in fade-in zoom-in-95 duration-150"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-m3-surface-container/60">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-2xl bg-m3-surface-container flex items-center justify-center text-primary shrink-0">
                  <UserCheck className="h-6 w-6" />
                </div>
                <div>
                  <h3 className="font-bold text-lg text-foreground">
                    {selectedDetailRecord.customerName}
                  </h3>
                  <div className="flex items-center gap-1.5 text-xs text-muted mt-0.5">
                    <Phone className="h-3 w-3" />
                    <span>{selectedDetailRecord.customerPhone}</span>
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedDetailRecord(null)}
                className="p-1.5 rounded-full hover:bg-m3-surface-container text-muted hover:text-foreground transition-colors cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="space-y-2.5 text-xs sm:text-sm">
              <div className="flex items-center justify-between py-1">
                <span className="text-muted">Check-in Source:</span>
                <div>{getSourceBadge(selectedDetailRecord.source)}</div>
              </div>

              <div className="flex items-center justify-between py-1">
                <span className="text-muted">Checked In At:</span>
                <span className="font-bold text-foreground">
                  {formatDate(selectedDetailRecord.checkedInAt)}{" "}
                  {formatTime(selectedDetailRecord.checkedInAt)}
                </span>
              </div>

              {selectedDetailRecord.customerEmail && (
                <div className="flex items-center justify-between py-1">
                  <span className="text-muted">Email:</span>
                  <span className="font-semibold text-foreground">
                    {selectedDetailRecord.customerEmail}
                  </span>
                </div>
              )}

              <div className="flex items-center justify-between py-1">
                <span className="text-muted">Party Size:</span>
                <span className="font-bold text-foreground">
                  {selectedDetailRecord.partySize}{" "}
                  {selectedDetailRecord.partySize === 1 ? "guest" : "guests"}
                </span>
              </div>

              {selectedDetailRecord.serviceNameSnapshot && (
                <div className="flex items-center justify-between py-1">
                  <span className="text-muted">Selected Service:</span>
                  <span className="font-bold text-foreground text-right max-w-[240px]">
                    {selectedDetailRecord.serviceNameSnapshot}
                  </span>
                </div>
              )}

              {selectedDetailRecord.notes && (
                <div className="pt-2 border-t border-m3-surface-container/60">
                  <div className="flex items-center gap-1.5 text-muted text-xs mb-1.5">
                    <FileText className="h-3.5 w-3.5" />
                    <span className="font-semibold uppercase tracking-wider">
                      Client Notes:
                    </span>
                  </div>
                  <p className="bg-m3-surface-container/40 p-3.5 rounded-2xl text-xs text-foreground font-medium leading-relaxed">
                    {selectedDetailRecord.notes}
                  </p>
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="pt-4 border-t border-m3-surface-container/60 flex items-center justify-end">
              <button
                type="button"
                onClick={() => setSelectedDetailRecord(null)}
                className="w-full sm:w-auto px-6 py-2.5 rounded-full text-sm font-bold bg-m3-surface-container text-foreground hover:bg-m3-surface-container-high transition-colors cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function AdminCheckInPage() {
  return (
    <React.Suspense
      fallback={
        <div className="p-8 text-center text-sm font-semibold text-muted">
          Loading Check-in...
        </div>
      }
    >
      <CheckInContent />
    </React.Suspense>
  );
}
