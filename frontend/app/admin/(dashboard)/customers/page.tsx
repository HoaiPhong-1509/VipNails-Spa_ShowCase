"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { fetchApi } from "../../../../lib/api-client";
import { AdminPageHeader } from "../../../../components/admin/AdminPageHeader";
import { AdminMobileFAB, type MobileFabAction } from "../../../../components/admin/AdminMobileFAB";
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
  UserPlus,
  UserCheck,
  X,
} from "lucide-react";
import { useSalonTimezone } from "../../../../components/admin/SalonTimezoneContext";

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
  const { formatDate } = useSalonTimezone();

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
  const [selectedCustomerDetail, setSelectedCustomerDetail] = React.useState<CustomerListItem | null>(null);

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

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "COMPLETED":
        return (
          <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200/80">
            Completed
          </span>
        );
      case "CHECKED_IN":
        return (
          <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-medium bg-purple-50 text-purple-700 border border-purple-200/80">
            Checked In
          </span>
        );
      case "CONFIRMED":
        return (
          <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-medium bg-blue-50 text-blue-700 border border-blue-200/80">
            Confirmed
          </span>
        );
      case "PENDING":
        return (
          <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-medium bg-amber-50 text-amber-700 border border-amber-200/80">
            Pending
          </span>
        );
      case "CANCELLED":
        return (
          <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-medium bg-slate-100 text-slate-600 border border-slate-200">
            Cancelled
          </span>
        );
      case "NO_SHOW":
        return (
          <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-medium bg-rose-50 text-rose-700 border border-rose-200/80">
            No Show
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-medium bg-slate-100 text-slate-600 border border-slate-200">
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

  const mobileActions: MobileFabAction[] = [
    {
      id: "refresh-customers",
      label: "Refresh Directory",
      icon: RefreshCw,
      variant: "secondary",
      onClick: handleRefresh,
    },
  ];

  return (
    <div className="space-y-3.5 pb-8">
      {/* Header */}
      <AdminPageHeader badge="Administration" title="Customer Directory">
        <button
          onClick={handleRefresh}
          disabled={isRefreshing || isLoading}
          className="hidden md:inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 border border-slate-200/80 transition-all shadow-2xs disabled:opacity-50 cursor-pointer"
          title="Refresh customers"
        >
          <RefreshCw
            className={`h-4 w-4 text-blue-600 ${isRefreshing ? "animate-spin" : ""}`}
          />
          <span>Refresh</span>
        </button>
      </AdminPageHeader>

      {/* Directory-Wide KPI Cards — Grouped into 1 row on mobile */}
      <div className="grid grid-cols-3 gap-2 sm:gap-3.5">
        <div className="bg-white rounded-xl px-3 py-3 sm:p-5 border border-slate-200/80 shadow-2xs flex flex-col justify-between">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[9px] sm:text-xs font-medium text-slate-500 whitespace-nowrap">
              Total Customers
            </span>
            <div className="hidden sm:flex w-9 h-9 rounded-lg bg-blue-50 items-center justify-center text-blue-600 shrink-0">
              <Users className="h-5 w-5" />
            </div>
          </div>
          <div className="text-base sm:text-3xl font-bold text-slate-900 mt-1 sm:mt-2">
            {summary.totalCustomers}
          </div>
        </div>

        <div className="bg-white rounded-xl px-3 py-3 sm:p-5 border border-slate-200/80 shadow-2xs flex flex-col justify-between">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[9px] sm:text-xs font-medium text-slate-500 whitespace-nowrap">
              Returning Clients
            </span>
            <div className="hidden sm:flex w-9 h-9 rounded-lg bg-emerald-50 items-center justify-center text-emerald-600 shrink-0">
              <UserCheck className="h-5 w-5" />
            </div>
          </div>
          <div className="text-base sm:text-3xl font-bold text-emerald-600 mt-1 sm:mt-2">
            {summary.returningCount}
          </div>
        </div>

        <div className="bg-white rounded-xl px-3 py-3 sm:p-5 border border-slate-200/80 shadow-2xs flex flex-col justify-between">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[9px] sm:text-xs font-medium text-slate-500 whitespace-nowrap">
              New Profiles
            </span>
            <div className="hidden sm:flex w-9 h-9 rounded-lg bg-sky-50 items-center justify-center text-sky-600 shrink-0">
              <UserPlus className="h-5 w-5" />
            </div>
          </div>
          <div className="text-base sm:text-3xl font-bold text-sky-600 mt-1 sm:mt-2">
            {summary.newCount}
          </div>
        </div>
      </div>

      {/* Search and Filters Toolbar (Single row, no enclosing card) */}
      <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
        {/* Search Input */}
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 pointer-events-none" />
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search by customer name or phone..."
            className="w-full pl-10 pr-9 py-2 rounded-xl bg-white border border-slate-200/80 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 transition-all font-medium"
          />
          {searchInput && (
            <button
              type="button"
              onClick={handleClearSearch}
              className="absolute right-3 top-1/2 -translate-y-1/2 p-0.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              aria-label="Clear search"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <div className="text-xs font-semibold text-slate-500">
          {meta.total} {meta.total === 1 ? "customer" : "customers"}
        </div>
      </div>

      {/* Error alert */}
      {error && (
        <Alert type="error" title="Error Loading Customers">
          {error}
        </Alert>
      )}

      {/* Customer List Card */}
      <div className="bg-transparent md:bg-white md:rounded-xl md:border md:border-slate-200/80 md:shadow-2xs overflow-hidden">
        {isLoading ? (
          <div className="p-8 space-y-4 bg-white rounded-xl border border-slate-200/80 shadow-2xs">
            {[1, 2, 3, 4, 5].map((i) => (
              <div
                key={i}
                className="animate-pulse flex items-center justify-between py-3 border-b border-slate-100"
              >
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-lg bg-slate-100" />
                  <div className="space-y-2">
                    <div className="h-4 w-32 bg-slate-100 rounded" />
                    <div className="h-3 w-24 bg-slate-100/70 rounded" />
                  </div>
                </div>
                <div className="h-4 w-20 bg-slate-100/70 rounded" />
                <div className="h-4 w-28 bg-slate-100/70 rounded" />
                <div className="h-8 w-20 bg-slate-100 rounded-lg" />
              </div>
            ))}
          </div>
        ) : customers.length === 0 ? (
          <div className="p-12 text-center bg-white rounded-xl border border-slate-200/80 shadow-2xs">
            <div className="w-12 h-12 rounded-xl bg-slate-100 flex items-center justify-center text-slate-400 mx-auto mb-3">
              <Users className="h-6 w-6" />
            </div>
            <h3 className="text-base font-bold text-slate-900">
              No customers found
            </h3>
            <p className="text-xs sm:text-sm text-slate-400 max-w-sm mx-auto mt-1">
              {searchTerm
                ? `No customers matched "${searchTerm}". Try a different name or phone number.`
                : "Customers will automatically be listed here as bookings and walk-in check-ins take place."}
            </p>
            {searchTerm && (
              <button
                type="button"
                onClick={handleClearSearch}
                className="mt-4 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-100 text-xs font-semibold text-slate-700 hover:bg-slate-200 transition-colors cursor-pointer"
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
                  <tr className="border-b border-slate-200/80 bg-slate-50/80 text-[10px] font-medium text-slate-500">
                    <th className="py-2 px-3.5">Customer</th>
                    <th className="py-2 px-3.5">Phone</th>
                    <th className="py-2 px-3.5 text-center">Completed Visits</th>
                    <th className="py-2 px-3.5">Last Completed Visit</th>
                    <th className="py-2 px-3.5">Latest Booking</th>
                    <th className="py-2 px-3.5">Profile Created</th>
                    <th className="py-2 px-3.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {customers.map((customer) => (
                    <tr
                      key={customer.id}
                      onClick={() => setSelectedCustomerDetail(customer)}
                      className="hover:bg-slate-50/60 transition-colors group cursor-pointer"
                    >
                      {/* Name & Avatar */}
                      <td className="py-2.5 px-3.5">
                        <div className="flex items-center gap-2.5">
                          <div className="w-7 h-7 rounded-md bg-blue-50 text-blue-600 font-semibold flex items-center justify-center text-[10px] shrink-0 border border-blue-100">
                            {getInitials(customer.name)}
                          </div>
                          <div className="min-w-0">
                            <Link
                              href={`/admin/customers/${customer.id}`}
                              onClick={(e) => e.stopPropagation()}
                              className="font-medium text-slate-900 hover:text-blue-600 transition-colors block truncate text-[12px]"
                            >
                              {customer.name}
                            </Link>
                            {customer.email && (
                              <span className="text-[10px] text-slate-400 block truncate max-w-[180px]">
                                {customer.email}
                              </span>
                            )}
                          </div>
                        </div>
                      </td>

                      {/* Phone */}
                      <td className="py-2.5 px-3.5 whitespace-nowrap">
                        <div className="flex items-center gap-1.5 text-slate-600 text-[11px] font-mono">
                          <Phone className="h-3 w-3 text-slate-400 shrink-0" />
                          <span>{customer.phone || customer.normalizedPhone}</span>
                        </div>
                      </td>

                      {/* Total Completed Visits */}
                      <td className="py-2.5 px-3.5 text-center">
                        <span
                          className={`inline-flex items-center justify-center px-2 py-0.5 rounded-md text-[10px] font-medium ${
                            customer.totalCompletedVisits >= 5
                              ? "bg-purple-50 text-purple-700 border border-purple-200/80"
                              : customer.totalCompletedVisits >= 2
                              ? "bg-emerald-50 text-emerald-700 border border-emerald-200/80"
                              : "bg-slate-100 text-slate-700 border border-slate-200/80"
                          }`}
                        >
                          {customer.totalCompletedVisits}{" "}
                          {customer.totalCompletedVisits === 1
                            ? "visit"
                            : "visits"}
                        </span>
                      </td>

                      {/* Last Completed Visit */}
                      <td className="py-2.5 px-3.5">
                        {customer.lastCompletedVisit ? (
                          <div>
                            <div className="font-medium text-slate-900 text-[11px]">
                              {formatDate(customer.lastCompletedVisit.date)}
                            </div>
                            <span className="text-[10px] text-slate-400 block truncate max-w-[180px]">
                              {customer.lastCompletedVisit.services}
                            </span>
                          </div>
                        ) : (
                          <span className="text-[10px] text-slate-400 italic">
                            No visits yet
                          </span>
                        )}
                      </td>

                      {/* Latest Booking */}
                      <td className="py-2.5 px-3.5">
                        {customer.latestBooking ? (
                          <div className="space-y-0.5">
                            <div className="flex items-center gap-2">
                              {getStatusBadge(customer.latestBooking.status)}
                            </div>
                            <span className="text-[10px] text-slate-400 block">
                              {formatDate(customer.latestBooking.startAt)}
                            </span>
                          </div>
                        ) : (
                          <span className="text-[10px] text-slate-400 italic">None</span>
                        )}
                      </td>

                      {/* Profile Created Date */}
                      <td className="py-2.5 px-3.5 whitespace-nowrap text-[11px] text-slate-500">
                        {formatDate(customer.createdAt)}
                      </td>

                      {/* Action */}
                      <td
                        className="py-2.5 px-3.5 text-right whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <Link
                          href={`/admin/customers/${customer.id}`}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-slate-50 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 border border-slate-200/80 transition-all hover:text-blue-600"
                        >
                          <Eye className="h-3 w-3 text-slate-500" />
                          <span>View</span>
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Card List View */}
            <div className="md:hidden space-y-2">
              {customers.map((customer) => (
                <div
                  key={customer.id}
                  onClick={() => setSelectedCustomerDetail(customer)}
                  className="bg-white rounded-xl p-3 space-y-1.5 hover:bg-slate-50/80 transition-colors cursor-pointer"
                >
                  {/* Row 1: Avatar, Name & Visits Badge */}
                  <div className="flex items-center justify-between gap-2 min-w-0">
                    <div className="flex items-center gap-2 min-w-0 truncate">
                      <div className="w-7 h-7 rounded-lg bg-blue-50 text-blue-600 font-bold flex items-center justify-center text-[11px] shrink-0 border border-blue-100">
                        {getInitials(customer.name)}
                      </div>
                      <span className="font-semibold text-slate-900 text-xs sm:text-[13px] truncate">
                        {customer.name}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <span
                        className={`inline-flex items-center px-1.5 py-0.5 rounded-md text-[10px] font-semibold shrink-0 ${
                          customer.totalCompletedVisits >= 5
                            ? "bg-purple-50 text-purple-700 border border-purple-200/80"
                            : customer.totalCompletedVisits >= 2
                            ? "bg-emerald-50 text-emerald-700 border border-emerald-200/80"
                            : "bg-slate-100 text-slate-700 border border-slate-200/80"
                        }`}
                      >
                        {customer.totalCompletedVisits}{" "}
                        {customer.totalCompletedVisits === 1 ? "visit" : "visits"}
                      </span>
                    </div>
                  </div>

                  {/* Row 2: Phone & Info + Detail button */}
                  <div className="flex items-center justify-between gap-2 pt-0.5 text-xs">
                    <div className="flex items-center gap-1.5 min-w-0 truncate text-slate-500 font-mono text-[11px]">
                      <Phone className="h-3 w-3 text-slate-400 shrink-0" />
                      <span className="truncate">{customer.phone || customer.normalizedPhone}</span>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedCustomerDetail(customer);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-lg bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200/80 transition-colors cursor-pointer"
                      >
                        <Eye className="h-3.5 w-3.5 text-slate-500" />
                        <span>Detail</span>
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}

        {/* Server-Side Pagination Bar — Visible whenever records exist */}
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
                customers
              </span>

              <div className="flex items-center gap-2 pl-3 border-l border-slate-200">
                <span className="text-xs text-slate-500 whitespace-nowrap">Rows per page:</span>
                <Select
                  value={limit}
                  onValueChange={(val) => handleLimitChange(Number(val))}
                  dropdownPosition="top"
                  containerClassName="w-20"
                  className="py-1 px-2.5 text-xs font-semibold bg-slate-50 rounded-lg border border-slate-200/80 text-slate-700"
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
                        onClick={() => handlePageChange(p)}
                        disabled={isLoading}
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
                  handlePageChange(Math.min(meta.totalPages, page + 1))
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
      </div>

      {/* Customer Detail Centered Modal */}
      {selectedCustomerDetail && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="customer-detail-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-xs animate-in fade-in duration-200"
          onClick={() => setSelectedCustomerDetail(null)}
        >
          <div
            className="bg-white rounded-2xl p-5 max-w-sm sm:max-w-md w-full shadow-2xl border border-slate-200/90 overflow-hidden flex flex-col max-h-[85vh] animate-in zoom-in-95 duration-200 my-auto space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 font-bold flex items-center justify-center text-sm shrink-0 border border-blue-100">
                  {getInitials(selectedCustomerDetail.name)}
                </div>
                <div className="min-w-0">
                  <h3 id="customer-detail-modal-title" className="font-semibold text-sm sm:text-base text-slate-900 truncate">
                    {selectedCustomerDetail.name}
                  </h3>
                  <div className="flex items-center gap-1 text-xs text-slate-400 mt-0.5">
                    <Phone className="h-3 w-3 text-slate-400" />
                    <span>{selectedCustomerDetail.phone || selectedCustomerDetail.normalizedPhone}</span>
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedCustomerDetail(null)}
                className="w-7 h-7 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-500 flex items-center justify-center transition-colors cursor-pointer shrink-0"
                aria-label="Close"
              >
                <X size={15} />
              </button>
            </div>

            {/* Modal Body - Details List */}
            <div className="space-y-2.5 text-xs">
              <div className="flex items-center justify-between py-1 border-b border-slate-100/70">
                <span className="text-slate-500">Completed Visits:</span>
                <span
                  className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-semibold ${
                    selectedCustomerDetail.totalCompletedVisits >= 5
                      ? "bg-purple-50 text-purple-700 border border-purple-200/80"
                      : selectedCustomerDetail.totalCompletedVisits >= 2
                      ? "bg-emerald-50 text-emerald-700 border border-emerald-200/80"
                      : "bg-slate-100 text-slate-700 border border-slate-200/80"
                  }`}
                >
                  {selectedCustomerDetail.totalCompletedVisits} visits
                </span>
              </div>

              {selectedCustomerDetail.email && (
                <div className="flex items-center justify-between py-1 border-b border-slate-100/70">
                  <span className="text-slate-500">Email:</span>
                  <span className="font-medium text-slate-800 truncate max-w-[200px]">
                    {selectedCustomerDetail.email}
                  </span>
                </div>
              )}

              <div className="py-1 border-b border-slate-100/70 space-y-1">
                <span className="text-slate-500 block">Last Visit:</span>
                {selectedCustomerDetail.lastCompletedVisit ? (
                  <div className="bg-slate-50 rounded-lg p-2 border border-slate-100">
                    <div className="font-semibold text-slate-900 text-xs">
                      {formatDate(selectedCustomerDetail.lastCompletedVisit.date)}
                    </div>
                    <span className="text-[11px] text-slate-500 block truncate mt-0.5">
                      {selectedCustomerDetail.lastCompletedVisit.services}
                    </span>
                  </div>
                ) : (
                  <span className="text-slate-400 italic">No completed visits recorded yet</span>
                )}
              </div>

              <div className="py-1 border-b border-slate-100/70 space-y-1">
                <span className="text-slate-500 block">Latest Booking:</span>
                {selectedCustomerDetail.latestBooking ? (
                  <div className="bg-slate-50 rounded-lg p-2 border border-slate-100 flex items-center justify-between">
                    <div>
                      <div className="font-semibold text-slate-900 text-xs">
                        {formatDate(selectedCustomerDetail.latestBooking.startAt)}
                      </div>
                      <span className="text-[11px] text-slate-500 block truncate mt-0.5">
                        {selectedCustomerDetail.latestBooking.services}
                      </span>
                    </div>
                    <div>{getStatusBadge(selectedCustomerDetail.latestBooking.status)}</div>
                  </div>
                ) : (
                  <span className="text-slate-400 italic">No bookings found</span>
                )}
              </div>

              <div className="flex items-center justify-between py-1">
                <span className="text-slate-500">Member Since:</span>
                <span className="font-medium text-slate-800">
                  {formatDate(selectedCustomerDetail.createdAt)}
                </span>
              </div>
            </div>

            {/* Modal Actions Footer */}
            <div className="pt-3 border-t border-slate-100 flex items-center gap-2">
              <Link
                href={`/admin/customers/${selectedCustomerDetail.id}`}
                className="w-full py-2 px-3 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white transition-colors inline-flex items-center justify-center gap-1.5 shadow-2xs cursor-pointer"
              >
                <span>View Full Profile & History</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>
        </div>
      )}

      {/* Floating Action Button (FAB) Speed Dial for Mobile */}
      <AdminMobileFAB actions={mobileActions} />
    </div>
  );
}

export default function AdminCustomersPage() {
  return (
    <React.Suspense
      fallback={
        <div className="p-8 text-center text-sm font-semibold text-slate-400">
          Loading Customers...
        </div>
      }
    >
      <CustomersContent />
    </React.Suspense>
  );
}
