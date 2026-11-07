"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { fetchApi } from "../../../../lib/api-client";
import { AdminPageHeader } from "../../../../components/admin/AdminPageHeader";
import { Alert } from "../../../../components/ui/Alert";
import { Select } from "../../../../components/ui/Select";
import {
  Users,
  Search,
  RefreshCw,
  Eye,
  ChevronLeft,
  ChevronRight,
  Phone,
  Sparkles,
  UserCheck,
  X,
} from "lucide-react";
import { format, parseISO } from "date-fns";

interface CustomerListItem {
  id: string;
  name: string;
  firstName: string | null;
  lastName: string | null;
  phone: string;
  normalizedPhone: string;
  email: string | null;
  createdAt: string;
  totalCompletedVisits: number;
  lastCompletedVisit: {
    id: string;
    date: string;
    status: string;
    services: string;
    totalPrice: string;
  } | null;
  latestBooking: {
    id: string;
    startAt: string;
    endAt: string;
    status: string;
    source: string;
    services: string;
    partySize: number;
  } | null;
}

interface CustomersApiResponse {
  data: CustomerListItem[];
  meta: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  };
  summary?: {
    totalCustomers: number;
    returningCount: number;
    newCount: number;
  };
}

function CustomersContent() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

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

  const [customers, setCustomers] = React.useState<CustomerListItem[]>([]);
  const [meta, setMeta] = React.useState({
    total: 0,
    page: initialPage,
    limit: initialLimit,
    totalPages: 1,
  });
  const [summary, setSummary] = React.useState({
    totalCustomers: 0,
    returningCount: 0,
    newCount: 0,
  });
  const [page, setPage] = React.useState(initialPage);
  const [limit, setLimit] = React.useState(initialLimit);
  const [searchInput, setSearchInput] = React.useState(initialSearch);
  const [searchTerm, setSearchTerm] = React.useState(initialSearch);
  const [isLoading, setIsLoading] = React.useState(true);
  const [isRefreshing, setIsRefreshing] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const reqSeq = React.useRef(0);

  // Sync state to URL search parameters
  const updateUrl = React.useCallback(
    (newPage: number, newLimit: number, newSearch: string) => {
      const params = new URLSearchParams(searchParams?.toString() || "");

      if (newPage > 1) {
        params.set("page", String(newPage));
      } else {
        params.delete("page");
      }

      if (newLimit !== 10) {
        params.set("limit", String(newLimit));
      } else {
        params.delete("limit");
      }

      const trimmedSearch = newSearch.trim();
      if (trimmedSearch) {
        params.set("search", trimmedSearch);
      } else {
        params.delete("search");
      }

      const queryString = params.toString();
      const currentQuery = searchParams?.toString() || "";
      if (queryString !== currentQuery) {
        const newUrl = queryString ? `${pathname}?${queryString}` : pathname;
        router.replace(newUrl, { scroll: false });
      }
    },
    [pathname, router, searchParams],
  );

  // Debounce search input (350ms) with prompt clearing
  React.useEffect(() => {
    const trimmed = searchInput.trim();

    // If searchInput was cleared to empty string, clear promptly without 350ms debounce
    if (!trimmed) {
      if (searchTerm !== "") {
        const timer = setTimeout(() => {
          setIsLoading(true);
          setSearchTerm("");
          setPage(1);
          updateUrl(1, limit, "");
        }, 0);
        return () => clearTimeout(timer);
      }
      return;
    }

    if (trimmed !== searchTerm) {
      const timer = setTimeout(() => {
        setIsLoading(true);
        setSearchTerm(trimmed);
        setPage(1);
        updateUrl(1, limit, trimmed);
      }, 350);

      return () => clearTimeout(timer);
    }
  }, [searchInput, searchTerm, limit, updateUrl]);

  // Synchronize component state with URL query parameters on browser navigation (Back/Forward)
  React.useEffect(() => {
    const handlePopState = () => {
      const params = new URLSearchParams(window.location.search);
      const rawPage = Number(params.get("page"));
      const urlPage = Number.isInteger(rawPage) && rawPage > 0 ? rawPage : 1;

      const rawLimit = Number(params.get("limit"));
      const urlLimit = [10, 20, 50].includes(rawLimit) ? rawLimit : 10;

      const urlSearch = (params.get("search") || "").trim();

      setIsLoading(true);
      setPage(urlPage);
      setLimit(urlLimit);
      setSearchTerm(urlSearch);
      setSearchInput(urlSearch);
    };

    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  const [refreshTrigger, setRefreshTrigger] = React.useState(0);

  const handleRefresh = React.useCallback(() => {
    setIsRefreshing(true);
    setRefreshTrigger((prev) => prev + 1);
  }, []);

  // Single fetch lifecycle with race-condition guard
  React.useEffect(() => {
    const seq = ++reqSeq.current;

    const params = new URLSearchParams();
    params.set("page", String(page));
    params.set("limit", String(limit));
    if (searchTerm) {
      params.set("search", searchTerm);
    }

    fetchApi<CustomersApiResponse>(`/api/admin/customers?${params.toString()}`)
      .then((response) => {
        if (seq === reqSeq.current) {
          setCustomers(response.data || []);
          setMeta(
            response.meta || {
              total: 0,
              page,
              limit,
              totalPages: 1,
            },
          );
          if (response.summary) {
            setSummary(response.summary);
          } else {
            setSummary({
              totalCustomers: response.meta?.total || 0,
              returningCount: 0,
              newCount: response.meta?.total || 0,
            });
          }
          setError(null);
          setIsLoading(false);
          setIsRefreshing(false);
        }
      })
      .catch((err: unknown) => {
        if (seq === reqSeq.current) {
          setError((err as Error).message || "Failed to load customers.");
          setIsLoading(false);
          setIsRefreshing(false);
        }
      });
  }, [page, limit, searchTerm, refreshTrigger]);

  const handleLimitChange = (newLimit: number) => {
    setIsLoading(true);
    setLimit(newLimit);
    setPage(1);
    updateUrl(1, newLimit, searchTerm);
  };

  const handlePageChange = (newPage: number) => {
    setIsLoading(true);
    setPage(newPage);
    updateUrl(newPage, limit, searchTerm);
  };

  const handleClearSearch = () => {
    setIsLoading(true);
    setSearchInput("");
    setSearchTerm("");
    setPage(1);
    updateUrl(1, limit, "");
  };

  const formatDate = (isoString?: string | null) => {
    if (!isoString) return "—";
    try {
      return format(parseISO(isoString), "MMM d, yyyy");
    } catch {
      return isoString;
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "COMPLETED":
        return (
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-100">
            Completed
          </span>
        );
      case "CHECKED_IN":
        return (
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-purple-50 text-purple-700 border border-purple-100">
            Checked In
          </span>
        );
      case "CONFIRMED":
        return (
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-100">
            Confirmed
          </span>
        );
      case "PENDING":
        return (
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-100">
            Pending
          </span>
        );
      case "CANCELLED":
        return (
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-zinc-100 text-zinc-600 border border-zinc-200">
            Cancelled
          </span>
        );
      case "NO_SHOW":
        return (
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-100">
            No Show
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-gray-50 text-gray-600">
            {status}
          </span>
        );
    }
  };

  const getInitials = (name: string) => {
    const parts = name.trim().split(/\s+/);
    if (parts.length >= 2) {
      return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    }
    return (name.slice(0, 2) || "CU").toUpperCase();
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Header */}
      <AdminPageHeader badge="Administration" title="Customer Directory">
        <button
          onClick={handleRefresh}
          disabled={isRefreshing || isLoading}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-white text-sm font-semibold text-foreground hover:bg-m3-surface-container transition-all border-0 shadow-none disabled:opacity-50 cursor-pointer"
          title="Refresh customers"
        >
          <RefreshCw
            className={`h-4 w-4 text-primary ${isRefreshing ? "animate-spin" : ""}`}
          />
          <span>Refresh</span>
        </button>
      </AdminPageHeader>

      {/* Directory-Wide KPI Cards — Grouped into 1 row on mobile */}
      <div className="grid grid-cols-3 gap-2 sm:gap-4">
        <div className="bg-white rounded-2xl sm:rounded-3xl px-2 py-2.5 sm:p-5 border-0 shadow-none flex flex-col justify-between">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[8.5px] min-[360px]:text-[9px] min-[390px]:text-[10px] sm:text-xs font-bold uppercase tracking-tight sm:tracking-wider text-muted whitespace-nowrap">
              Total Customers
            </span>
            <div className="hidden sm:flex w-10 h-10 rounded-2xl bg-m3-surface-container items-center justify-center text-primary shrink-0">
              <Users className="h-5 w-5" />
            </div>
          </div>
          <div className="text-base sm:text-3xl font-extrabold text-foreground mt-1 sm:mt-2">
            {summary.totalCustomers}
          </div>
        </div>

        <div className="bg-white rounded-2xl sm:rounded-3xl px-2 py-2.5 sm:p-5 border-0 shadow-none flex flex-col justify-between">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[8.5px] min-[360px]:text-[9px] min-[390px]:text-[10px] sm:text-xs font-bold uppercase tracking-tight sm:tracking-wider text-muted whitespace-nowrap">
              Returning Clients
            </span>
            <div className="hidden sm:flex w-10 h-10 rounded-2xl bg-rose-50 items-center justify-center text-primary shrink-0">
              <UserCheck className="h-5 w-5" />
            </div>
          </div>
          <div className="text-base sm:text-3xl font-extrabold text-primary mt-1 sm:mt-2">
            {summary.returningCount}
          </div>
        </div>

        <div className="bg-white rounded-2xl sm:rounded-3xl px-2 py-2.5 sm:p-5 border-0 shadow-none flex flex-col justify-between">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[8.5px] min-[360px]:text-[9px] min-[390px]:text-[10px] sm:text-xs font-bold uppercase tracking-tight sm:tracking-wider text-muted whitespace-nowrap">
              New Profiles
            </span>
            <div className="hidden sm:flex w-10 h-10 rounded-2xl bg-blue-50 items-center justify-center text-blue-600 shrink-0">
              <Sparkles className="h-5 w-5" />
            </div>
          </div>
          <div className="text-base sm:text-3xl font-extrabold text-blue-600 mt-1 sm:mt-2">
            {summary.newCount}
          </div>
        </div>
      </div>

      {/* Search and Filters Toolbar */}
      <div className="bg-white rounded-3xl p-4 sm:p-5 border-0 shadow-none">
        <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
          {/* Search Input */}
          <div className="relative flex-1 max-w-md">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted pointer-events-none" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search by customer name or phone..."
              className="w-full pl-10 pr-9 py-2.5 rounded-full bg-[#FAF5F7] border border-rose-100/60 text-sm text-foreground placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-primary/20 transition-all"
            />
            {searchInput && (
              <button
                type="button"
                onClick={handleClearSearch}
                className="absolute right-3 top-1/2 -translate-y-1/2 p-0.5 text-muted hover:text-foreground rounded-full cursor-pointer"
                aria-label="Clear search"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Error alert */}
      {error && (
        <Alert type="error" title="Error Loading Customers">
          {error}
        </Alert>
      )}

      {/* Customer List Card */}
      <div className="bg-white rounded-3xl border-0 shadow-none">
        {isLoading ? (
          <div className="p-8 space-y-4">
            {[1, 2, 3, 4, 5].map((i) => (
              <div
                key={i}
                className="animate-pulse flex items-center justify-between py-3 border-b border-rose-100/30"
              >
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full bg-rose-100/60" />
                  <div className="space-y-2">
                    <div className="h-4 w-32 bg-rose-100/60 rounded" />
                    <div className="h-3 w-24 bg-rose-100/40 rounded" />
                  </div>
                </div>
                <div className="h-4 w-20 bg-rose-100/40 rounded" />
                <div className="h-4 w-28 bg-rose-100/40 rounded" />
                <div className="h-8 w-20 bg-rose-100/60 rounded-full" />
              </div>
            ))}
          </div>
        ) : customers.length === 0 ? (
          <div className="p-12 text-center">
            <div className="w-16 h-16 rounded-full bg-rose-50 flex items-center justify-center text-primary mx-auto mb-4">
              <Users className="h-8 w-8" />
            </div>
            <h3 className="text-lg font-bold text-foreground">
              No customers found
            </h3>
            <p className="text-sm text-muted max-w-sm mx-auto mt-1">
              {searchTerm
                ? `No customers matched "${searchTerm}". Try a different name or phone number.`
                : "Customers will automatically be listed here as bookings and walk-in check-ins take place."}
            </p>
            {searchTerm && (
              <button
                type="button"
                onClick={handleClearSearch}
                className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-rose-50 text-xs font-bold text-primary hover:bg-rose-100 transition-colors cursor-pointer"
              >
                Clear Search
              </button>
            )}
          </div>
        ) : (
          <>
            {/* Desktop Table View */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-rose-100/40 bg-[#FAF5F7]/50 text-xs font-bold uppercase tracking-wider text-muted">
                    <th className="py-4 px-6">Customer</th>
                    <th className="py-4 px-6">Phone</th>
                    <th className="py-4 px-6 text-center">Completed Visits</th>
                    <th className="py-4 px-6">Last Completed Visit</th>
                    <th className="py-4 px-6">Latest Booking</th>
                    <th className="py-4 px-6">Profile Created</th>
                    <th className="py-4 px-6 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-rose-100/30 text-sm">
                  {customers.map((customer) => (
                    <tr
                      key={customer.id}
                      className="hover:bg-rose-50/30 transition-colors group"
                    >
                      {/* Name & Avatar */}
                      <td className="py-4 px-6">
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 rounded-full bg-rose-100 text-primary font-bold flex items-center justify-center text-xs shrink-0">
                            {getInitials(customer.name)}
                          </div>
                          <div className="min-w-0">
                            <Link
                              href={`/admin/customers/${customer.id}`}
                              className="font-bold text-foreground hover:text-primary transition-colors block truncate"
                            >
                              {customer.name}
                            </Link>
                            {customer.email && (
                              <span className="text-xs text-muted block truncate max-w-[180px]">
                                {customer.email}
                              </span>
                            )}
                          </div>
                        </div>
                      </td>

                      {/* Phone */}
                      <td className="py-4 px-6 whitespace-nowrap">
                        <div className="flex items-center gap-1.5 text-foreground font-medium">
                          <Phone className="h-3.5 w-3.5 text-muted shrink-0" />
                          <span>{customer.phone || customer.normalizedPhone}</span>
                        </div>
                      </td>

                      {/* Total Completed Visits */}
                      <td className="py-4 px-6 text-center">
                        <span
                          className={`inline-flex items-center justify-center px-3 py-1 rounded-full text-xs font-bold ${
                            customer.totalCompletedVisits >= 5
                              ? "bg-purple-50 text-purple-700 border border-purple-100"
                              : customer.totalCompletedVisits >= 2
                              ? "bg-emerald-50 text-emerald-700 border border-emerald-100"
                              : "bg-zinc-100 text-zinc-700"
                          }`}
                        >
                          {customer.totalCompletedVisits}{" "}
                          {customer.totalCompletedVisits === 1
                            ? "visit"
                            : "visits"}
                        </span>
                      </td>

                      {/* Last Completed Visit */}
                      <td className="py-4 px-6">
                        {customer.lastCompletedVisit ? (
                          <div>
                            <div className="font-semibold text-foreground text-xs sm:text-sm">
                              {formatDate(customer.lastCompletedVisit.date)}
                            </div>
                            <span className="text-xs text-muted block truncate max-w-[180px]">
                              {customer.lastCompletedVisit.services}
                            </span>
                          </div>
                        ) : (
                          <span className="text-xs text-muted italic">
                            No visits yet
                          </span>
                        )}
                      </td>

                      {/* Latest Booking */}
                      <td className="py-4 px-6">
                        {customer.latestBooking ? (
                          <div className="space-y-1">
                            <div className="flex items-center gap-2">
                              {getStatusBadge(customer.latestBooking.status)}
                            </div>
                            <span className="text-xs text-muted block">
                              {formatDate(customer.latestBooking.startAt)}
                            </span>
                          </div>
                        ) : (
                          <span className="text-xs text-muted italic">None</span>
                        )}
                      </td>

                      {/* Profile Created Date */}
                      <td className="py-4 px-6 whitespace-nowrap text-xs text-muted">
                        {formatDate(customer.createdAt)}
                      </td>

                      {/* Action */}
                      <td className="py-4 px-6 text-right whitespace-nowrap">
                        <Link
                          href={`/admin/customers/${customer.id}`}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white text-xs font-bold text-primary hover:bg-rose-50 border border-rose-200/60 shadow-none transition-all group-hover:border-primary/40"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          <span>View</span>
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Card List View */}
            <div className="md:hidden p-3 space-y-3">
              {customers.map((customer) => (
                <div
                  key={customer.id}
                  className="bg-white rounded-2xl p-3.5 border border-rose-100/70 shadow-xs space-y-3 hover:border-primary/40 transition-all"
                >
                  {/* Top Line: Avatar, Name, Phone & View Button */}
                  <div className="flex items-center justify-between gap-2.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-10 h-10 rounded-xl bg-rose-100 text-primary font-bold flex items-center justify-center text-xs shrink-0 shadow-xs">
                        {getInitials(customer.name)}
                      </div>
                      <div className="min-w-0">
                        <Link
                          href={`/admin/customers/${customer.id}`}
                          className="font-bold text-foreground hover:text-primary transition-colors text-sm truncate block"
                        >
                          {customer.name}
                        </Link>
                        <div className="flex items-center gap-1 text-[11px] text-muted font-medium mt-0.5">
                          <Phone className="h-3 w-3 text-muted shrink-0" />
                          <span>{customer.phone || customer.normalizedPhone}</span>
                        </div>
                      </div>
                    </div>

                    <Link
                      href={`/admin/customers/${customer.id}`}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-rose-50/80 text-xs font-bold text-primary hover:bg-rose-100 border border-rose-200/60 shadow-xs shrink-0 transition-colors"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      <span>View</span>
                    </Link>
                  </div>

                  {/* Middle Line: Badges & Email */}
                  <div className="flex items-center justify-between gap-2 flex-wrap text-xs">
                    <span
                      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold shrink-0 ${
                        customer.totalCompletedVisits >= 5
                          ? "bg-purple-50 text-purple-700 border border-purple-100"
                          : customer.totalCompletedVisits >= 2
                          ? "bg-emerald-50 text-emerald-700 border border-emerald-100"
                          : "bg-zinc-100 text-zinc-700"
                      }`}
                    >
                      {customer.totalCompletedVisits}{" "}
                      {customer.totalCompletedVisits === 1 ? "visit" : "visits"}
                    </span>

                    {customer.email && (
                      <span className="text-[11px] text-muted truncate max-w-[170px]">
                        {customer.email}
                      </span>
                    )}
                  </div>

                  {/* Structured Grid: Last Visit & Latest Booking */}
                  <div className="bg-[#FAF5F7]/70 rounded-xl p-2.5 border border-rose-100/50 grid grid-cols-2 gap-2 text-xs">
                    <div>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-muted block mb-0.5">
                        Last Visit
                      </span>
                      {customer.lastCompletedVisit ? (
                        <div className="min-w-0">
                          <div className="font-semibold text-foreground text-xs">
                            {formatDate(customer.lastCompletedVisit.date)}
                          </div>
                          <span className="text-[11px] text-muted block truncate mt-0.5">
                            {customer.lastCompletedVisit.services}
                          </span>
                        </div>
                      ) : (
                        <span className="text-[11px] text-muted italic">No visits yet</span>
                      )}
                    </div>

                    <div>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-muted block mb-0.5">
                        Latest Booking
                      </span>
                      {customer.latestBooking ? (
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {getStatusBadge(customer.latestBooking.status)}
                          </div>
                          <span className="text-[11px] text-muted block mt-1">
                            {formatDate(customer.latestBooking.startAt)}
                          </span>
                        </div>
                      ) : (
                        <span className="text-[11px] text-muted italic">None</span>
                      )}
                    </div>
                  </div>

                  {/* Bottom Line: Joined Date */}
                  <div className="text-[10px] text-muted flex items-center justify-between pt-0.5">
                    <span>Profile Created</span>
                    <span className="font-medium text-foreground/80">{formatDate(customer.createdAt)}</span>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}

        {/* Server-Side Pagination Bar — Visible whenever records exist */}
        {meta.total > 0 && (
          <div className="p-4 sm:p-5 border-t border-rose-100/40 flex flex-col sm:flex-row items-center justify-between gap-4 text-sm">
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
                customers
              </span>

              <div className="flex items-center gap-2 pl-3 border-l border-rose-100/80">
                <span className="text-xs text-muted whitespace-nowrap">Rows per page:</span>
                <Select
                  value={limit}
                  onValueChange={(val) => handleLimitChange(Number(val))}
                  dropdownPosition="top"
                  containerClassName="w-20"
                  className="py-1.5 px-3 text-xs font-bold bg-[#FAF5F7] rounded-xl border border-rose-100/60"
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
                onClick={() => handlePageChange(Math.max(1, page - 1))}
                disabled={meta.page <= 1 || isLoading}
                className="p-2 rounded-xl border border-rose-100 text-foreground hover:bg-rose-50 transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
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
                        onClick={() => handlePageChange(p)}
                        disabled={isLoading}
                        className={`min-w-8 h-8 px-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                          p === meta.page
                            ? "bg-primary text-white shadow-sm"
                            : "bg-[#FAF5F7] text-foreground hover:bg-rose-100"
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
                  handlePageChange(Math.min(meta.totalPages, page + 1))
                }
                disabled={meta.page >= meta.totalPages || isLoading}
                className="p-2 rounded-xl border border-rose-100 text-foreground hover:bg-rose-50 transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                aria-label="Next page"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default function AdminCustomersPage() {
  return (
    <React.Suspense
      fallback={
        <div className="p-8 text-center text-sm font-semibold text-muted">
          Loading Customers...
        </div>
      }
    >
      <CustomersContent />
    </React.Suspense>
  );
}
