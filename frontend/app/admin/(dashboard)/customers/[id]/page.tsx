"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { fetchApi, ApiError } from "../../../../../lib/api-client";
import { Alert } from "../../../../../components/ui/Alert";
import { Select } from "../../../../../components/ui/Select";
import {
  ChevronLeft,
  ChevronRight,
  Calendar,
  UserCheck,
  Edit3,
  Store,
  Globe,
  RefreshCw,
  X,
  FileText,
  Award,
} from "lucide-react";
import { useSalonTimezone } from "../../../../../components/admin/SalonTimezoneContext";

interface PaginatedList<T> {
  data: T[];
  meta: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  };
}

interface CustomerDetail {
  customer: {
    id: string;
    name: string;
    firstName: string | null;
    lastName: string | null;
    phone: string;
    normalizedPhone: string;
    email: string | null;
    createdAt: string;
    updatedAt: string;
  };
  activitySummary: {
    totalCompletedVisits: number;
    totalAppointments: number;
    upcomingAppointmentsCount: number;
    totalSpend: string;
    firstVisitDate: string | null;
    lastCompletedVisitDate: string | null;
    latestBooking: {
      id: string;
      startAt: string;
      endAt: string;
      status: string;
      source: string;
      servicesSummary: string;
      totalPrice: string;
    } | null;
  };
  bookingHistory: PaginatedList<{
    id: string;
    startAt: string;
    endAt: string;
    status: string;
    source: "ONLINE" | "WALK_IN";
    partySize: number;
    notes: string | null;
    checkedInAt: string | null;
    servicesSummary: string;
    totalPrice: string;
    createdAt: string;
  }>;
  checkInHistory: PaginatedList<{
    id: string;
    checkedInAt: string;
    checkInBusinessDate: string | null;
    source: "ONLINE" | "WALK_IN";
    status: string;
    partySize: number;
    servicesSummary: string;
    totalPrice: string;
  }>;
  rewardClaims: PaginatedList<{
    id: string;
    eventId: string;
    eventName: string;
    claimCode: string;
    rewardSummary: string;
    visitsCompleted: number;
    isRedeemed: boolean;
    redeemedAt: string | null;
    createdAt: string;
  }>;
}

interface PaginationFooterProps {
  meta: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  };
  onPageChange: (newPage: number) => void;
  onLimitChange: (newLimit: number) => void;
  label: string;
  isLoading?: boolean;
}

function PaginationFooter({
  meta,
  onPageChange,
  onLimitChange,
  label,
  isLoading,
}: PaginationFooterProps) {
  const startItem = meta.total === 0 ? 0 : (meta.page - 1) * meta.limit + 1;
  const endItem = Math.min(meta.page * meta.limit, meta.total);

  return (
    <div className="pt-3 mt-4 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500">
      <div className="flex items-center gap-3 flex-wrap">
        <span>
          Showing <strong className="text-slate-900">{startItem}</strong> to{" "}
          <strong className="text-slate-900">{endItem}</strong> of{" "}
          <strong className="text-slate-900">{meta.total}</strong> {label}
        </span>
        <div className="flex items-center gap-2 pl-3 border-l border-slate-200">
          <span className="whitespace-nowrap">Rows:</span>
          <Select
            value={meta.limit}
            onValueChange={(val) => onLimitChange(Number(val))}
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

      <div className="flex items-center gap-3">
        <span className="font-semibold text-slate-900">
          Page {meta.page} of {meta.totalPages}
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onPageChange(meta.page - 1)}
            disabled={meta.page <= 1 || isLoading}
            className="p-1.5 rounded-lg border border-slate-200/80 text-slate-600 hover:bg-slate-50 transition-colors disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
            aria-label="Previous page"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => onPageChange(meta.page + 1)}
            disabled={meta.page >= meta.totalPages || isLoading}
            className="p-1.5 rounded-lg border border-slate-200/80 text-slate-600 hover:bg-slate-50 transition-colors disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
            aria-label="Next page"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}

export default function AdminCustomerDetailPage() {
  const params = useParams();
  const router = useRouter();
  const customerId = params?.id as string;
  const { formatDate, formatDateTime, formatTime } = useSalonTimezone();

  const [data, setData] = React.useState<CustomerDetail | null>(null);
  const [isLoading, setIsLoading] = React.useState(true);
  const [isRefreshing, setIsRefreshing] = React.useState(false);
  const [historyLoading, setHistoryLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [refreshTrigger, setRefreshTrigger] = React.useState(0);

  // Active tab in history
  const [activeTab, setActiveTab] = React.useState<
    "bookings" | "checkins" | "claims"
  >("bookings");

  // Per-list independent pagination states
  const [bookingPage, setBookingPage] = React.useState(1);
  const [bookingLimit, setBookingLimit] = React.useState(10);

  const [checkInPage, setCheckInPage] = React.useState(1);
  const [checkInLimit, setCheckInLimit] = React.useState(10);

  const [claimsPage, setClaimsPage] = React.useState(1);
  const [claimsLimit, setClaimsLimit] = React.useState(10);

  const reqSeq = React.useRef(0);

  // Edit Modal State
  const [isEditOpen, setIsEditOpen] = React.useState(false);
  const [isMobileContactOpen, setIsMobileContactOpen] = React.useState(false);
  const [editName, setEditName] = React.useState("");
  const [editPhone, setEditPhone] = React.useState("");
  const [editEmail, setEditEmail] = React.useState("");
  const [editError, setEditError] = React.useState<string | null>(null);
  const [isSaving, setIsSaving] = React.useState(false);
  const [saveSuccessMsg, setSaveSuccessMsg] = React.useState<string | null>(
    null,
  );

  const isMounted = React.useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );

  React.useEffect(() => {
    if (!isMobileContactOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsMobileContactOpen(false);
    };
    window.addEventListener("keydown", handleKeyDown);

    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = originalOverflow;
    };
  }, [isMobileContactOpen]);

  const refreshCustomer = React.useCallback(() => {
    setIsRefreshing(true);
    setRefreshTrigger((prev) => prev + 1);
  }, []);

  React.useEffect(() => {
    if (!customerId) return;
    const seq = ++reqSeq.current;

    const queryParams = new URLSearchParams();
    queryParams.set("tab", activeTab);
    queryParams.set("bookingPage", String(bookingPage));
    queryParams.set("bookingLimit", String(bookingLimit));
    queryParams.set("checkInPage", String(checkInPage));
    queryParams.set("checkInLimit", String(checkInLimit));
    queryParams.set("claimsPage", String(claimsPage));
    queryParams.set("claimsLimit", String(claimsLimit));

    fetchApi<CustomerDetail>(
      `/api/admin/customers/${customerId}?${queryParams.toString()}`,
    )
      .then((res) => {
        if (seq === reqSeq.current) {
          setData(res);
          setEditName(res.customer.name);
          setEditPhone(res.customer.phone || res.customer.normalizedPhone);
          setEditEmail(res.customer.email || "");
          setIsLoading(false);
          setHistoryLoading(false);
          setIsRefreshing(false);
        }
      })
      .catch((err: unknown) => {
        if (seq === reqSeq.current) {
          setError(
            (err as Error).message || "Failed to load customer profile.",
          );
          setIsLoading(false);
          setHistoryLoading(false);
          setIsRefreshing(false);
        }
      });
  }, [
    customerId,
    activeTab,
    bookingPage,
    bookingLimit,
    checkInPage,
    checkInLimit,
    claimsPage,
    claimsLimit,
    refreshTrigger,
  ]);

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "COMPLETED":
        return (
          <span className="inline-flex items-center px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200/80 leading-tight shrink-0">
            Completed
          </span>
        );
      case "CHECKED_IN":
        return (
          <span className="inline-flex items-center px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-purple-50 text-purple-700 border border-purple-200/80 leading-tight shrink-0">
            Checked In
          </span>
        );
      case "CONFIRMED":
        return (
          <span className="inline-flex items-center px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-blue-50 text-blue-700 border border-blue-200/80 leading-tight shrink-0">
            Confirmed
          </span>
        );
      case "PENDING":
        return (
          <span className="inline-flex items-center px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-amber-50 text-amber-700 border border-amber-200/80 leading-tight shrink-0">
            Pending
          </span>
        );
      case "CANCELLED":
        return (
          <span className="inline-flex items-center px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-slate-100 text-slate-600 border border-slate-200 leading-tight shrink-0">
            Cancelled
          </span>
        );
      case "NO_SHOW":
        return (
          <span className="inline-flex items-center px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-rose-50 text-rose-700 border border-rose-200/80 leading-tight shrink-0">
            No Show
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-slate-100 text-slate-600 border border-slate-200 leading-tight shrink-0">
            {status}
          </span>
        );
    }
  };

  const getSourceBadge = (source: "ONLINE" | "WALK_IN") => {
    if (source === "WALK_IN") {
      return (
        <span className="inline-flex items-center gap-1 bg-purple-50 text-purple-700 px-1.5 py-0.5 rounded-md text-[10px] font-semibold border border-purple-200/80 leading-tight shrink-0">
          <Store className="h-2.5 w-2.5" />
          <span>Walk-in</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 bg-sky-50 text-sky-700 px-1.5 py-0.5 rounded-md text-[10px] font-semibold border border-sky-200/80 leading-tight shrink-0">
        <Globe className="h-2.5 w-2.5" />
        <span>Online</span>
      </span>
    );
  };

  const handleOpenEdit = () => {
    if (!data) return;
    setEditName(data.customer.name);
    setEditPhone(data.customer.phone || data.customer.normalizedPhone);
    setEditEmail(data.customer.email || "");
    setEditError(null);
    setIsEditOpen(true);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editName.trim()) {
      setEditError("Customer name is required.");
      return;
    }
    const cleanDigits = editPhone.replace(/\D/g, "");
    if (cleanDigits.length < 10) {
      setEditError("Phone number must contain at least 10 digits.");
      return;
    }

    setIsSaving(true);
    setEditError(null);

    try {
      const updated = await fetchApi<{
        id: string;
        name: string;
        phone: string;
        normalizedPhone: string;
        email: string | null;
      }>(`/api/admin/customers/${customerId}`, {
        method: "PATCH",
        body: JSON.stringify({
          name: editName.trim(),
          phone: editPhone.trim(),
          email: editEmail.trim() ? editEmail.trim() : null,
        }),
      });

      // Update local state
      if (data) {
        setData({
          ...data,
          customer: {
            ...data.customer,
            name: updated.name,
            phone: updated.phone,
            normalizedPhone: updated.normalizedPhone,
            email: updated.email,
          },
        });
      }

      setIsEditOpen(false);
      setSaveSuccessMsg("Customer details updated successfully.");
      setTimeout(() => setSaveSuccessMsg(null), 5000);
    } catch (err: unknown) {
      if (err instanceof ApiError && err.status === 409) {
        setEditError("Another customer already exists with this phone number. Please verify the number.");
      } else {
        setEditError((err as Error).message || "Failed to update customer.");
      }
    } finally {
      setIsSaving(false);
    }
  };

  if (isLoading) {
    return (
      <div className="space-y-3.5 pb-8 animate-pulse">
        <div className="h-6 w-48 bg-slate-100 rounded-lg" />
        <div className="h-28 bg-white rounded-xl border border-slate-200/80" />
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3.5">
          {[1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="h-24 bg-white rounded-xl border border-slate-200/80" />
          ))}
        </div>
        <div className="h-96 bg-white rounded-xl border border-slate-200/80" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="space-y-3.5 pb-8">
        <Link
          href="/admin/customers"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-900 transition-colors"
        >
          <ChevronLeft className="h-4 w-4" />
          <span>Back to Customer Directory</span>
        </Link>
        <Alert type="error" title="Customer Not Found">
          {error || "The requested customer profile could not be retrieved."}
        </Alert>
        <button
          onClick={() => router.push("/admin/customers")}
          className="px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 transition-all cursor-pointer shadow-2xs"
        >
          Return to Customer List
        </button>
      </div>
    );
  }

  const {
    customer,
    activitySummary,
    bookingHistory,
    checkInHistory,
    rewardClaims,
  } = data;

  return (
    <div className="space-y-3.5 pb-8">
      {/* Back button and refresh */}
      <div className="flex items-center justify-between">
        <Link
          href="/admin/customers"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-900 transition-colors"
        >
          <ChevronLeft className="h-4 w-4" />
          <span>Back to Customer Directory</span>
        </Link>

        <button
          onClick={refreshCustomer}
          disabled={isRefreshing}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 border border-slate-200/80 transition-all shadow-2xs disabled:opacity-50 cursor-pointer"
          title="Refresh customer data"
        >
          <RefreshCw className={`h-3.5 w-3.5 text-blue-600 ${isRefreshing ? "animate-spin" : ""}`} />
          <span>Refresh</span>
        </button>
      </div>

      {saveSuccessMsg && (
        <Alert type="success" title="Success">
          {saveSuccessMsg}
        </Alert>
      )}

      {/* Customer Hero Profile Header Card */}
      <div
        onClick={() => {
          if (typeof window !== "undefined" && window.innerWidth < 1024) {
            setIsMobileContactOpen(true);
          }
        }}
        className="bg-white rounded-xl p-4 sm:p-5 border border-slate-200/80 shadow-2xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3.5 sm:gap-4 lg:cursor-default cursor-pointer hover:border-slate-300 lg:hover:border-slate-200/80 transition-all group active:scale-[0.99] lg:active:scale-100"
      >
        <div className="flex items-center gap-3.5 sm:gap-4 w-full sm:w-auto min-w-0">
          <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-xl bg-blue-50 text-blue-600 font-bold flex items-center justify-center text-lg sm:text-xl shrink-0 border border-blue-100">
            {(customer.name.slice(0, 2) || "CU").toUpperCase()}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 sm:gap-3 flex-wrap">
              <h1 className="text-2xl font-bold text-slate-900 tracking-tight truncate">
                {customer.name}
              </h1>
              <span
                className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] sm:text-xs font-semibold shrink-0 ${
                  activitySummary.totalCompletedVisits >= 2
                    ? "bg-emerald-50 text-emerald-700 border border-emerald-200/80"
                    : "bg-blue-50 text-blue-700 border border-blue-200/80"
                }`}
              >
                {activitySummary.totalCompletedVisits >= 2 ? "Returning Client" : "New Client"}
              </span>
            </div>
            <p className="text-[11px] sm:text-xs text-slate-400 mt-0.5 sm:mt-1 truncate">
              Member since {formatDate(customer.createdAt)} • Last updated {formatDate(customer.updatedAt)}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            handleOpenEdit();
          }}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 transition-all shadow-2xs shrink-0 w-full sm:w-auto cursor-pointer"
        >
          <Edit3 className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
          <span>Edit Profile</span>
        </button>
      </div>

      {/* Activity Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-2.5 sm:gap-3.5">
        <div className="bg-white rounded-xl p-3 sm:p-5 border border-slate-200/80 shadow-2xs">
          <span className="text-[10px] sm:text-xs font-medium text-slate-500 block truncate">Completed Visits</span>
          <div className="text-xl sm:text-3xl font-bold text-slate-900 mt-0.5 sm:mt-1">
            {activitySummary.totalCompletedVisits}
          </div>
          <span className="text-[11px] sm:text-xs text-slate-400 block mt-0.5 sm:mt-1 truncate">Check-in confirmed</span>
        </div>

        <div className="bg-white rounded-xl p-3 sm:p-5 border border-slate-200/80 shadow-2xs">
          <span className="text-[10px] sm:text-xs font-medium text-slate-500 block truncate">Total Bookings</span>
          <div className="text-xl sm:text-3xl font-bold text-blue-600 mt-0.5 sm:mt-1">
            {activitySummary.totalAppointments}
          </div>
          <span className="text-[11px] sm:text-xs text-slate-400 block mt-0.5 sm:mt-1 truncate">Lifetime appointments</span>
        </div>

        <div className="bg-white rounded-xl p-3 sm:p-5 border border-slate-200/80 shadow-2xs">
          <span className="text-[10px] sm:text-xs font-medium text-slate-500 block truncate">Upcoming Bookings</span>
          <div className="text-xl sm:text-3xl font-bold text-sky-600 mt-0.5 sm:mt-1">
            {activitySummary.upcomingAppointmentsCount}
          </div>
          <span className="text-[11px] sm:text-xs text-slate-400 block mt-0.5 sm:mt-1 truncate">Confirmed / Pending</span>
        </div>

        <div className="bg-white rounded-xl p-3 sm:p-5 border border-slate-200/80 shadow-2xs">
          <span className="text-[10px] sm:text-xs font-medium text-slate-500 block truncate">Total Spend</span>
          <div className="text-xl sm:text-3xl font-bold text-emerald-600 mt-0.5 sm:mt-1">
            ${activitySummary.totalSpend}
          </div>
          <span className="text-[11px] sm:text-xs text-slate-400 block mt-0.5 sm:mt-1 truncate">Completed services</span>
        </div>

        <div className="bg-white rounded-xl p-3 sm:p-5 border border-slate-200/80 shadow-2xs col-span-2 lg:col-span-1">
          <span className="text-[10px] sm:text-xs font-medium text-slate-500 block truncate">First Visit</span>
          <div className="text-sm sm:text-lg font-bold text-slate-900 mt-0.5 sm:mt-1 truncate">
            {formatDate(activitySummary.firstVisitDate)}
          </div>
          <span className="text-[11px] sm:text-xs text-slate-400 block mt-0.5 sm:mt-1 truncate">
            Last: {formatDate(activitySummary.lastCompletedVisitDate)}
          </span>
        </div>
      </div>

      {/* Main Content Layout: 2 Columns */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3.5">
        {/* Left 2 Cols: Booking, Check-in & Reward Claims History */}
        <div className="lg:col-span-2 space-y-3.5">
          {/* Tabs */}
          <div className="bg-white rounded-xl p-1 border border-slate-200/80 shadow-2xs flex items-center gap-1 sm:gap-2 overflow-x-auto scrollbar-none">
            <button
              type="button"
              onClick={() => setActiveTab("bookings")}
              className={`flex-1 min-w-fit shrink-0 py-2 px-2.5 sm:px-3 rounded-lg text-xs sm:text-sm font-semibold transition-all text-center flex items-center justify-center gap-1 sm:gap-1.5 cursor-pointer whitespace-nowrap ${
                activeTab === "bookings"
                  ? "bg-blue-600 text-white shadow-2xs"
                  : "text-slate-600 hover:text-slate-900 hover:bg-slate-50"
              }`}
            >
              <Calendar className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0" />
              <span className="sm:hidden">Bookings ({bookingHistory.meta.total})</span>
              <span className="hidden sm:inline">Booking History ({bookingHistory.meta.total})</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("checkins")}
              className={`flex-1 min-w-fit shrink-0 py-2 px-2.5 sm:px-3 rounded-lg text-xs sm:text-sm font-semibold transition-all text-center flex items-center justify-center gap-1 sm:gap-1.5 cursor-pointer whitespace-nowrap ${
                activeTab === "checkins"
                  ? "bg-blue-600 text-white shadow-2xs"
                  : "text-slate-600 hover:text-slate-900 hover:bg-slate-50"
              }`}
            >
              <UserCheck className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0" />
              <span className="sm:hidden">Check-ins ({checkInHistory.meta.total})</span>
              <span className="hidden sm:inline">Check-in History ({checkInHistory.meta.total})</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("claims")}
              className={`flex-1 min-w-fit shrink-0 py-2 px-2.5 sm:px-3 rounded-lg text-xs sm:text-sm font-semibold transition-all text-center flex items-center justify-center gap-1 sm:gap-1.5 cursor-pointer whitespace-nowrap ${
                activeTab === "claims"
                  ? "bg-blue-600 text-white shadow-2xs"
                  : "text-slate-600 hover:text-slate-900 hover:bg-slate-50"
              }`}
            >
              <Award className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0" />
              <span className="sm:hidden">Rewards ({rewardClaims.meta.total})</span>
              <span className="hidden sm:inline">Reward Claims ({rewardClaims.meta.total})</span>
            </button>
          </div>

          {/* Tab Content */}
          <div className="bg-white rounded-xl p-3 sm:p-4 border border-slate-200/80 shadow-2xs">
            {activeTab === "bookings" &&
              (bookingHistory.data.length === 0 ? (
                <div className="py-10 text-center text-slate-400">
                  <Calendar className="h-9 w-9 mx-auto text-slate-300 mb-2" />
                  <p className="text-sm font-semibold text-slate-600">
                    No bookings found for this customer.
                  </p>
                </div>
              ) : (
                <>
                  <div
                    className={`space-y-1.5 ${historyLoading ? "opacity-60 transition-opacity" : ""}`}
                  >
                    {bookingHistory.data.map((booking) => (
                      <div
                        key={booking.id}
                        className="px-3 py-2 sm:px-3.5 sm:py-2.5 rounded-lg bg-slate-50/70 hover:bg-slate-100/70 transition-colors space-y-1"
                      >
                        {/* Row 1: Date & Time on Left; Price on Right */}
                        <div className="flex items-baseline justify-between gap-2">
                          <div className="min-w-0 flex items-center gap-1.5 truncate">
                            <span className="font-semibold text-slate-900 text-xs sm:text-[13px]">
                              {formatDate(booking.startAt)}
                            </span>
                            <span className="text-[11px] text-slate-400 font-normal">
                              • {formatTime(booking.startAt)} – {formatTime(booking.endAt)}
                            </span>
                          </div>
                          <div className="text-right shrink-0">
                            <span className="text-xs sm:text-sm font-bold text-slate-900">
                              ${booking.totalPrice}
                            </span>
                          </div>
                        </div>

                        {/* Row 2: Service & Party on Left; Badges on Right */}
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0 flex items-center gap-1.5 truncate">
                            <span className="text-xs font-medium text-slate-700 truncate">
                              {booking.servicesSummary || "Standard Service"}
                            </span>
                            <span className="text-[10.5px] text-slate-400 font-normal shrink-0">
                              • Party of {booking.partySize}
                            </span>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            {getStatusBadge(booking.status)}
                            {getSourceBadge(booking.source)}
                          </div>
                        </div>

                        {/* Row 3 (Optional): Notes */}
                        {booking.notes && (
                          <div className="flex items-center gap-1.5 text-[10.5px] text-slate-500 italic pt-0.5">
                            <FileText className="h-3 w-3 shrink-0 text-slate-400" />
                            <span className="truncate">Note: {booking.notes}</span>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>

                  <PaginationFooter
                    meta={bookingHistory.meta}
                    onPageChange={(p) => setBookingPage(p)}
                    onLimitChange={(l) => {
                      setBookingLimit(l);
                      setBookingPage(1);
                    }}
                    label="bookings"
                    isLoading={historyLoading}
                  />
                </>
              ))}

            {activeTab === "checkins" &&
              (checkInHistory.data.length === 0 ? (
                <div className="py-10 text-center text-slate-400">
                  <UserCheck className="h-9 w-9 mx-auto text-slate-300 mb-2" />
                  <p className="text-sm font-semibold text-slate-600">
                    No completed check-ins recorded yet.
                  </p>
                </div>
              ) : (
                <>
                  <div
                    className={`space-y-1.5 ${historyLoading ? "opacity-60 transition-opacity" : ""}`}
                  >
                    {checkInHistory.data.map((checkin) => (
                      <div
                        key={checkin.id}
                        className="px-3 py-2 sm:px-3.5 sm:py-2.5 rounded-lg bg-slate-50/70 hover:bg-slate-100/70 transition-colors space-y-1"
                      >
                        {/* Row 1: Date & Time on Left; Price on Right */}
                        <div className="flex items-baseline justify-between gap-2">
                          <div className="min-w-0">
                            <span className="font-semibold text-slate-900 text-xs sm:text-[13px]">
                              {formatDateTime(checkin.checkedInAt)}
                            </span>
                          </div>
                          <div className="text-right shrink-0">
                            <span className="text-xs sm:text-sm font-bold text-slate-900">
                              ${checkin.totalPrice}
                            </span>
                          </div>
                        </div>

                        {/* Row 2: Service & Party on Left; Badges on Right */}
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0 flex items-center gap-1.5 truncate">
                            <span className="text-xs font-medium text-slate-700 truncate">
                              {checkin.servicesSummary || "Check-in Session"}
                            </span>
                            <span className="text-[10.5px] text-slate-400 font-normal shrink-0">
                              • Party of {checkin.partySize}
                            </span>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            {getStatusBadge(checkin.status)}
                            {getSourceBadge(checkin.source)}
                          </div>
                        </div>

                        {/* Row 3 (Optional): Business date */}
                        {checkin.checkInBusinessDate && (
                          <div className="text-[10.5px] text-slate-500 pt-0.5">
                            Business date: <span className="font-medium text-slate-700">{checkin.checkInBusinessDate}</span>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>

                  <PaginationFooter
                    meta={checkInHistory.meta}
                    onPageChange={(p) => setCheckInPage(p)}
                    onLimitChange={(l) => {
                      setCheckInLimit(l);
                      setCheckInPage(1);
                    }}
                    label="check-ins"
                    isLoading={historyLoading}
                  />
                </>
              ))}

            {activeTab === "claims" &&
              (rewardClaims.data.length === 0 ? (
                <div className="py-10 text-center text-slate-400">
                  <Award className="h-9 w-9 mx-auto text-slate-300 mb-2" />
                  <p className="text-sm font-semibold text-slate-600">
                    No reward claims recorded for this customer.
                  </p>
                  <p className="text-xs text-slate-400 mt-1">
                    Reward codes unlocked via check-in milestones will appear
                    here.
                  </p>
                </div>
              ) : (
                <>
                  <div
                    className={`space-y-1.5 ${historyLoading ? "opacity-60 transition-opacity" : ""}`}
                  >
                    {rewardClaims.data.map((claim) => (
                      <div
                        key={claim.id}
                        className="px-3 py-2 sm:px-3.5 sm:py-2.5 rounded-lg bg-slate-50/70 hover:bg-slate-100/70 transition-colors space-y-1"
                      >
                        {/* Row 1: Code & Summary on Left; Status Badges on Right */}
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0 truncate">
                            <span className="font-mono font-bold text-blue-600 bg-blue-50 px-1.5 py-0.5 rounded border border-blue-200/80 text-[10px] shrink-0">
                              {claim.claimCode}
                            </span>
                            <span className="font-semibold text-slate-900 text-xs sm:text-[13px] truncate">
                              {claim.rewardSummary}
                            </span>
                          </div>

                          <div className="shrink-0 flex items-center gap-1.5">
                            {claim.isRedeemed ? (
                              <span className="inline-flex items-center px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-slate-100 text-slate-600 border border-slate-200">
                                Redeemed
                              </span>
                            ) : (
                              <span className="inline-flex items-center px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200/80">
                                Active
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Row 2: Milestone & Campaign on Left; Date on Right */}
                        <div className="flex items-center justify-between gap-2 text-[10.5px] text-slate-500 pt-0.5">
                          <div className="min-w-0 flex items-center gap-1.5 truncate">
                            <span>Milestone #{claim.visitsCompleted}</span>
                            <span>•</span>
                            <span className="truncate">
                              Campaign: <strong className="text-slate-700 font-medium">{claim.eventName}</strong>
                            </span>
                          </div>
                          <div className="shrink-0 text-right text-[10.5px] text-slate-400">
                            <span>{claim.isRedeemed && claim.redeemedAt ? `Redeemed ${formatDate(claim.redeemedAt)}` : `Earned ${formatDate(claim.createdAt)}`}</span>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>

                  <PaginationFooter
                    meta={rewardClaims.meta}
                    onPageChange={(p) => setClaimsPage(p)}
                    onLimitChange={(l) => {
                      setClaimsLimit(l);
                      setClaimsPage(1);
                    }}
                    label="reward claims"
                    isLoading={historyLoading}
                  />
                </>
              ))}
          </div>
        </div>

        {/* Right 1 Col: Customer Contact & Info Card (Desktop only; hidden on mobile) */}
        <div className="hidden lg:block space-y-3.5">
          <div className="bg-white rounded-xl p-5 sm:p-6 border border-slate-200/80 shadow-2xs space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-sm font-bold text-slate-900">Contact & Profile</h3>
              <button
                type="button"
                onClick={handleOpenEdit}
                className="text-xs font-semibold text-blue-600 hover:text-blue-700 hover:underline cursor-pointer"
              >
                Edit
              </button>
            </div>

            <div className="space-y-3.5 text-xs">
              <div>
                <span className="text-[11px] font-medium text-slate-500 block">
                  Full Name
                </span>
                <span className="font-bold text-slate-900 mt-0.5 block text-sm">
                  {customer.name}
                </span>
              </div>

              <div>
                <span className="text-[11px] font-medium text-slate-500 block">
                  Phone Number
                </span>
                <span className="font-bold text-slate-900 mt-0.5 block text-sm">
                  {customer.phone || customer.normalizedPhone}
                </span>
                <span className="text-[11px] text-slate-400 block mt-0.5">
                  Normalized: {customer.normalizedPhone}
                </span>
              </div>

              <div>
                <span className="text-[11px] font-medium text-slate-500 block">
                  Email Address
                </span>
                <span className="font-medium text-slate-700 mt-0.5 block">
                  {customer.email || "Not provided"}
                </span>
              </div>

              <div>
                <span className="text-[11px] font-medium text-slate-500 block">
                  Profile Created
                </span>
                <span className="text-xs text-slate-600 mt-0.5 block">
                  {formatDateTime(customer.createdAt)}
                </span>
              </div>

              <div>
                <span className="text-[11px] font-medium text-slate-500 block">
                  Customer ID
                </span>
                <span className="text-xs font-mono text-slate-400 mt-0.5 block break-all">
                  {customer.id}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Mobile Contact & Profile Bottom Sheet Modal (Mobile only, triggers by tapping Hero Header) */}
      {isMobileContactOpen && isMounted && typeof document !== "undefined" && createPortal(
        <div
          className="lg:hidden fixed inset-0 z-[100] flex flex-col justify-end"
          role="dialog"
          aria-modal="true"
          aria-label="Customer Contact & Profile"
        >
          {/* Backdrop Overlay */}
          <div
            className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs animate-in fade-in duration-200"
            onClick={() => setIsMobileContactOpen(false)}
            aria-hidden="true"
          />

          {/* Bottom Sheet Panel */}
          <div className="relative z-10 w-full bg-white rounded-t-3xl shadow-2xl border-t border-slate-200 animate-in slide-in-from-bottom duration-300 max-h-[85vh] flex flex-col p-4 pb-6 select-none">
            {/* Drag Handle & Header */}
            <div className="pt-1 pb-3 px-1 flex flex-col items-center shrink-0 border-b border-slate-100">
              <div className="w-10 h-1 bg-slate-300 rounded-full mb-3" />
              <div className="w-full flex justify-between items-center">
                <h3 className="font-semibold text-slate-900 text-sm">Contact & Profile</h3>
                <button
                  type="button"
                  onClick={() => setIsMobileContactOpen(false)}
                  className="w-7 h-7 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-500 hover:text-slate-800 flex items-center justify-center text-xs transition-colors cursor-pointer active:scale-95"
                  aria-label="Close"
                >
                  <X size={14} />
                </button>
              </div>
            </div>

            {/* Profile Info Details */}
            <div className="overflow-y-auto py-3 space-y-3.5 text-xs flex-grow thin-scrollbar">
              <div>
                <span className="text-[11px] font-medium text-slate-500 block">
                  Full Name
                </span>
                <span className="font-bold text-slate-900 mt-0.5 block text-sm">
                  {customer.name}
                </span>
              </div>

              <div>
                <span className="text-[11px] font-medium text-slate-500 block">
                  Phone Number
                </span>
                <div className="flex items-center justify-between gap-2 mt-0.5">
                  <span className="font-bold text-slate-900 text-sm">
                    {customer.phone || customer.normalizedPhone}
                  </span>
                  <a
                    href={`tel:${customer.normalizedPhone || customer.phone}`}
                    className="px-2.5 py-1 text-[11px] font-semibold rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200/80 hover:bg-emerald-100 transition-colors"
                  >
                    Call
                  </a>
                </div>
                <span className="text-[11px] text-slate-400 block mt-0.5">
                  Normalized: {customer.normalizedPhone}
                </span>
              </div>

              <div>
                <span className="text-[11px] font-medium text-slate-500 block">
                  Email Address
                </span>
                <div className="flex items-center justify-between gap-2 mt-0.5">
                  <span className="font-medium text-slate-700 truncate">
                    {customer.email || "Not provided"}
                  </span>
                  {customer.email && (
                    <a
                      href={`mailto:${customer.email}`}
                      className="px-2.5 py-1 text-[11px] font-semibold rounded-md bg-blue-50 text-blue-700 border border-blue-200/80 hover:bg-blue-100 transition-colors shrink-0"
                    >
                      Email
                    </a>
                  )}
                </div>
              </div>

              <div>
                <span className="text-[11px] font-medium text-slate-500 block">
                  Profile Created
                </span>
                <span className="text-xs text-slate-600 mt-0.5 block">
                  {formatDateTime(customer.createdAt)}
                </span>
              </div>

              <div>
                <span className="text-[11px] font-medium text-slate-500 block">
                  Customer ID
                </span>
                <span className="text-xs font-mono text-slate-400 mt-0.5 block break-all">
                  {customer.id}
                </span>
              </div>
            </div>

            {/* Bottom Actions */}
            <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setIsMobileContactOpen(false)}
                className="px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsMobileContactOpen(false);
                  handleOpenEdit();
                }}
                className="px-4 py-1.5 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white transition-colors cursor-pointer shadow-2xs"
              >
                Edit Profile
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Edit Customer Profile Modal */}
      {isEditOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-xs animate-fade-in">
          <div className="bg-white rounded-xl max-w-md w-full p-5 sm:p-6 shadow-xl relative border border-slate-200/80">
            <button
              type="button"
              onClick={() => setIsEditOpen(false)}
              disabled={isSaving}
              className="absolute top-4 right-4 p-1 text-slate-400 hover:text-slate-700 rounded-lg transition-colors cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>

            <h2 className="text-lg font-bold text-slate-900 tracking-tight">
              Edit Customer Profile
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              Authorized updates for customer name and primary contact phone.
            </p>

            {editError && (
              <div className="mt-3">
                <Alert type="error" title="Update Failed">
                  {editError}
                </Alert>
              </div>
            )}

            <form onSubmit={handleSaveEdit} className="mt-4 space-y-3.5">
              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">
                  Full Name *
                </label>
                <input
                  type="text"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  placeholder="e.g. Jane Doe"
                  className="w-full px-3.5 py-2 rounded-lg bg-slate-50 border border-slate-200/80 text-sm text-slate-900 font-medium focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">
                  Phone Number *
                </label>
                <input
                  type="text"
                  required
                  value={editPhone}
                  onChange={(e) => setEditPhone(e.target.value)}
                  placeholder="e.g. (555) 010-0199"
                  className="w-full px-3.5 py-2 rounded-lg bg-slate-50 border border-slate-200/80 text-sm text-slate-900 font-medium focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
                <span className="text-[11px] text-slate-400 block mt-1">
                  Standard US 10-digit number. Phone is checked for duplicate account conflicts.
                </span>
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">
                  Email Address (Optional)
                </label>
                <input
                  type="email"
                  value={editEmail}
                  onChange={(e) => setEditEmail(e.target.value)}
                  placeholder="e.g. jane.doe@example.com"
                  className="w-full px-3.5 py-2 rounded-lg bg-slate-50 border border-slate-200/80 text-sm text-slate-900 font-medium focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setIsEditOpen(false)}
                  disabled={isSaving}
                  className="px-3.5 py-2 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 transition-all shadow-2xs disabled:opacity-50 cursor-pointer"
                >
                  {isSaving && <RefreshCw className="h-3.5 w-3.5 animate-spin" />}
                  <span>{isSaving ? "Saving..." : "Save Changes"}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
