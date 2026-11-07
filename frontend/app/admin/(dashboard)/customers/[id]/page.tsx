"use client";

import * as React from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { fetchApi, ApiError } from "../../../../../lib/api-client";
import { Alert } from "../../../../../components/ui/Alert";
import { Select } from "../../../../../components/ui/Select";
import {
  ChevronLeft,
  ChevronRight,
  Phone,
  Mail,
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
import { format, parseISO } from "date-fns";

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
    <div className="pt-4 mt-6 border-t border-rose-100/60 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-muted">
      <div className="flex items-center gap-3 flex-wrap">
        <span>
          Showing <strong className="text-foreground">{startItem}</strong> to{" "}
          <strong className="text-foreground">{endItem}</strong> of{" "}
          <strong className="text-foreground">{meta.total}</strong> {label}
        </span>
        <div className="flex items-center gap-2 pl-3 border-l border-rose-100">
          <span className="whitespace-nowrap">Rows:</span>
          <Select
            value={meta.limit}
            onValueChange={(val) => onLimitChange(Number(val))}
            dropdownPosition="top"
            containerClassName="w-20"
            className="py-1 px-2.5 text-xs font-bold bg-[#FAF5F7] rounded-xl border border-rose-100/60"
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
        <span className="font-semibold text-foreground">
          Page {meta.page} of {meta.totalPages}
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onPageChange(meta.page - 1)}
            disabled={meta.page <= 1 || isLoading}
            className="p-1.5 rounded-lg border border-rose-100 text-foreground hover:bg-rose-50 transition-colors disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
            aria-label="Previous page"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => onPageChange(meta.page + 1)}
            disabled={meta.page >= meta.totalPages || isLoading}
            className="p-1.5 rounded-lg border border-rose-100 text-foreground hover:bg-rose-50 transition-colors disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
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
  const [editName, setEditName] = React.useState("");
  const [editPhone, setEditPhone] = React.useState("");
  const [editEmail, setEditEmail] = React.useState("");
  const [editError, setEditError] = React.useState<string | null>(null);
  const [isSaving, setIsSaving] = React.useState(false);
  const [saveSuccessMsg, setSaveSuccessMsg] = React.useState<string | null>(
    null,
  );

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

  const formatDate = (isoString?: string | null) => {
    if (!isoString) return "—";
    try {
      return format(parseISO(isoString), "MMM d, yyyy");
    } catch {
      return isoString;
    }
  };

  const formatDateTime = (isoString?: string | null) => {
    if (!isoString) return "—";
    try {
      return format(parseISO(isoString), "MMM d, yyyy 'at' h:mm a");
    } catch {
      return isoString;
    }
  };

  const formatTime = (isoString?: string | null) => {
    if (!isoString) return "—";
    try {
      return format(parseISO(isoString), "h:mm a");
    } catch {
      return isoString;
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "COMPLETED":
        return (
          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-100 leading-normal">
            Completed
          </span>
        );
      case "CHECKED_IN":
        return (
          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-purple-50 text-purple-700 border border-purple-100 leading-normal">
            Checked In
          </span>
        );
      case "CONFIRMED":
        return (
          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-blue-50 text-blue-700 border border-blue-100 leading-normal">
            Confirmed
          </span>
        );
      case "PENDING":
        return (
          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-700 border border-amber-100 leading-normal">
            Pending
          </span>
        );
      case "CANCELLED":
        return (
          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-zinc-100 text-zinc-600 border border-zinc-200 leading-normal">
            Cancelled
          </span>
        );
      case "NO_SHOW":
        return (
          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-rose-50 text-rose-700 border border-rose-100 leading-normal">
            No Show
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-gray-50 text-gray-600 leading-normal">
            {status}
          </span>
        );
    }
  };

  const getSourceBadge = (source: "ONLINE" | "WALK_IN") => {
    if (source === "WALK_IN") {
      return (
        <span className="inline-flex items-center gap-1 bg-rose-50 text-primary px-2 py-0.5 rounded-full text-[11px] font-semibold border border-rose-100 leading-normal">
          <Store className="h-2.5 w-2.5" />
          <span>Walk-in</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 bg-blue-50 text-blue-700 px-2 py-0.5 rounded-full text-[11px] font-semibold border border-blue-100 leading-normal">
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
      <div className="space-y-6 pb-12 animate-pulse">
        <div className="h-8 w-48 bg-rose-100/60 rounded-full" />
        <div className="h-28 bg-white rounded-3xl" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-24 bg-white rounded-3xl" />
          ))}
        </div>
        <div className="h-96 bg-white rounded-3xl" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="space-y-6 pb-12">
        <Link
          href="/admin/customers"
          className="inline-flex items-center gap-1.5 text-sm font-bold text-muted hover:text-primary transition-colors"
        >
          <ChevronLeft className="h-4 w-4" />
          <span>Back to Customer Directory</span>
        </Link>
        <Alert type="error" title="Customer Not Found">
          {error || "The requested customer profile could not be retrieved."}
        </Alert>
        <button
          onClick={() => router.push("/admin/customers")}
          className="px-4 py-2 rounded-full bg-primary text-white text-sm font-bold hover:bg-primary/90 transition-all"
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
    <div className="space-y-6 pb-12">
      {/* Back button and refresh */}
      <div className="flex items-center justify-between">
        <Link
          href="/admin/customers"
          className="inline-flex items-center gap-1.5 text-sm font-bold text-muted hover:text-primary transition-colors"
        >
          <ChevronLeft className="h-4 w-4" />
          <span>Back to Customer Directory</span>
        </Link>

        <button
          onClick={refreshCustomer}
          disabled={isRefreshing}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white text-xs font-semibold text-foreground hover:bg-m3-surface-container transition-all border-0 shadow-none disabled:opacity-50"
          title="Refresh customer data"
        >
          <RefreshCw className={`h-3.5 w-3.5 text-primary ${isRefreshing ? "animate-spin" : ""}`} />
          <span>Refresh</span>
        </button>
      </div>

      {saveSuccessMsg && (
        <Alert type="success" title="Success">
          {saveSuccessMsg}
        </Alert>
      )}

      {/* Customer Hero Profile Header Card */}
      <div className="bg-white rounded-2xl sm:rounded-3xl p-4 sm:p-8 border-0 shadow-none flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 sm:gap-6">
        <div className="flex items-center gap-3.5 sm:gap-4 w-full sm:w-auto min-w-0">
          <div className="w-13 h-13 sm:w-16 sm:h-16 rounded-2xl bg-rose-100 text-primary font-extrabold flex items-center justify-center text-lg sm:text-xl shrink-0 shadow-xs">
            {(customer.name.slice(0, 2) || "CU").toUpperCase()}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 sm:gap-3 flex-wrap">
              <h1 className="text-xl sm:text-3xl font-extrabold text-foreground tracking-tight truncate">
                {customer.name}
              </h1>
              <span
                className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] sm:text-xs font-bold shrink-0 ${
                  activitySummary.totalCompletedVisits >= 2
                    ? "bg-emerald-50 text-emerald-700 border border-emerald-100"
                    : "bg-blue-50 text-blue-700 border border-blue-100"
                }`}
              >
                {activitySummary.totalCompletedVisits >= 2 ? "Returning Client" : "New Client"}
              </span>
            </div>
            <p className="text-[11px] sm:text-sm text-muted mt-0.5 sm:mt-1 truncate">
              Member since {formatDate(customer.createdAt)} • Last updated {formatDate(customer.updatedAt)}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleOpenEdit}
          className="inline-flex items-center justify-center gap-2 px-4 sm:px-5 py-2 sm:py-2.5 rounded-full bg-primary text-white text-xs sm:text-sm font-bold hover:bg-primary/90 transition-all shadow-xs shrink-0 w-full sm:w-auto cursor-pointer"
        >
          <Edit3 className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
          <span>Edit Profile</span>
        </button>
      </div>

      {/* Activity Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-2.5 sm:gap-4">
        <div className="bg-white rounded-2xl sm:rounded-3xl p-3 sm:p-5 border-0 shadow-none">
          <span className="text-[10px] sm:text-xs font-bold uppercase tracking-wider text-muted block truncate">Completed Visits</span>
          <div className="text-xl sm:text-3xl font-extrabold text-foreground mt-0.5 sm:mt-1">
            {activitySummary.totalCompletedVisits}
          </div>
          <span className="text-[11px] sm:text-xs text-muted block mt-0.5 sm:mt-1 truncate">Check-in confirmed</span>
        </div>

        <div className="bg-white rounded-2xl sm:rounded-3xl p-3 sm:p-5 border-0 shadow-none">
          <span className="text-[10px] sm:text-xs font-bold uppercase tracking-wider text-muted block truncate">Total Bookings</span>
          <div className="text-xl sm:text-3xl font-extrabold text-primary mt-0.5 sm:mt-1">
            {activitySummary.totalAppointments}
          </div>
          <span className="text-[11px] sm:text-xs text-muted block mt-0.5 sm:mt-1 truncate">Lifetime appointments</span>
        </div>

        <div className="bg-white rounded-2xl sm:rounded-3xl p-3 sm:p-5 border-0 shadow-none">
          <span className="text-[10px] sm:text-xs font-bold uppercase tracking-wider text-muted block truncate">Upcoming Bookings</span>
          <div className="text-xl sm:text-3xl font-extrabold text-blue-600 mt-0.5 sm:mt-1">
            {activitySummary.upcomingAppointmentsCount}
          </div>
          <span className="text-[11px] sm:text-xs text-muted block mt-0.5 sm:mt-1 truncate">Confirmed / Pending</span>
        </div>

        <div className="bg-white rounded-2xl sm:rounded-3xl p-3 sm:p-5 border-0 shadow-none">
          <span className="text-[10px] sm:text-xs font-bold uppercase tracking-wider text-muted block truncate">Total Spend</span>
          <div className="text-xl sm:text-3xl font-extrabold text-emerald-600 mt-0.5 sm:mt-1">
            ${activitySummary.totalSpend}
          </div>
          <span className="text-[11px] sm:text-xs text-muted block mt-0.5 sm:mt-1 truncate">Completed services</span>
        </div>

        <div className="bg-white rounded-2xl sm:rounded-3xl p-3 sm:p-5 border-0 shadow-none col-span-2 lg:col-span-1">
          <span className="text-[10px] sm:text-xs font-bold uppercase tracking-wider text-muted block truncate">First Visit</span>
          <div className="text-sm sm:text-lg font-bold text-foreground mt-0.5 sm:mt-1 truncate">
            {formatDate(activitySummary.firstVisitDate)}
          </div>
          <span className="text-[11px] sm:text-xs text-muted block mt-0.5 sm:mt-1 truncate">
            Last: {formatDate(activitySummary.lastCompletedVisitDate)}
          </span>
        </div>
      </div>

      {/* Main Content Layout: 2 Columns */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left 2 Cols: Booking, Check-in & Reward Claims History */}
        <div className="lg:col-span-2 space-y-4">
          {/* Tabs */}
          <div className="bg-white rounded-2xl sm:rounded-3xl p-1 sm:p-1.5 border-0 shadow-none flex items-center gap-1 sm:gap-2 overflow-x-auto scrollbar-none">
            <button
              type="button"
              onClick={() => setActiveTab("bookings")}
              className={`flex-1 min-w-fit shrink-0 py-2 sm:py-2.5 px-2.5 sm:px-3 rounded-xl sm:rounded-2xl text-xs sm:text-sm font-bold transition-all text-center flex items-center justify-center gap-1 sm:gap-1.5 cursor-pointer whitespace-nowrap ${
                activeTab === "bookings"
                  ? "bg-primary text-white shadow-xs"
                  : "text-muted hover:text-foreground hover:bg-rose-50/50"
              }`}
            >
              <Calendar className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0" />
              <span className="sm:hidden">Bookings ({bookingHistory.meta.total})</span>
              <span className="hidden sm:inline">Booking History ({bookingHistory.meta.total})</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("checkins")}
              className={`flex-1 min-w-fit shrink-0 py-2 sm:py-2.5 px-2.5 sm:px-3 rounded-xl sm:rounded-2xl text-xs sm:text-sm font-bold transition-all text-center flex items-center justify-center gap-1 sm:gap-1.5 cursor-pointer whitespace-nowrap ${
                activeTab === "checkins"
                  ? "bg-primary text-white shadow-xs"
                  : "text-muted hover:text-foreground hover:bg-rose-50/50"
              }`}
            >
              <UserCheck className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0" />
              <span className="sm:hidden">Check-ins ({checkInHistory.meta.total})</span>
              <span className="hidden sm:inline">Check-in History ({checkInHistory.meta.total})</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("claims")}
              className={`flex-1 min-w-fit shrink-0 py-2 sm:py-2.5 px-2.5 sm:px-3 rounded-xl sm:rounded-2xl text-xs sm:text-sm font-bold transition-all text-center flex items-center justify-center gap-1 sm:gap-1.5 cursor-pointer whitespace-nowrap ${
                activeTab === "claims"
                  ? "bg-primary text-white shadow-xs"
                  : "text-muted hover:text-foreground hover:bg-rose-50/50"
              }`}
            >
              <Award className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0" />
              <span className="sm:hidden">Rewards ({rewardClaims.meta.total})</span>
              <span className="hidden sm:inline">Reward Claims ({rewardClaims.meta.total})</span>
            </button>
          </div>

          {/* Tab Content */}
          <div className="bg-white rounded-3xl p-4 sm:p-5 border-0 shadow-none">
            {activeTab === "bookings" &&
              (bookingHistory.data.length === 0 ? (
                <div className="py-10 text-center text-muted">
                  <Calendar className="h-9 w-9 mx-auto text-rose-200 mb-2" />
                  <p className="text-sm font-semibold">
                    No bookings found for this customer.
                  </p>
                </div>
              ) : (
                <>
                  <div
                    className={`space-y-2.5 ${historyLoading ? "opacity-60 transition-opacity" : ""}`}
                  >
                    {bookingHistory.data.map((booking) => (
                      <div
                        key={booking.id}
                        className="p-3 sm:p-3.5 rounded-2xl bg-white border border-rose-100/70 hover:border-rose-300 transition-all shadow-xs space-y-2"
                      >
                        {/* Line 1: Date & Time on Left; Price on Right */}
                        <div className="flex items-baseline justify-between gap-2">
                          <div className="min-w-0 flex items-center gap-1.5 flex-wrap">
                            <span className="font-bold text-foreground text-xs sm:text-sm">
                              {formatDate(booking.startAt)}
                            </span>
                            <span className="text-[11px] text-muted font-medium">
                              • {formatTime(booking.startAt)} – {formatTime(booking.endAt)}
                            </span>
                          </div>
                          <div className="text-right shrink-0">
                            <span className="text-sm sm:text-base font-extrabold text-foreground">
                              ${booking.totalPrice}
                            </span>
                          </div>
                        </div>

                        {/* Line 2: Services & Party on Left; Badges on Right */}
                        <div className="flex items-center justify-between gap-3">
                          <div className="min-w-0 flex-1">
                            <div className="text-xs sm:text-sm font-semibold text-foreground/90 truncate">
                              {booking.servicesSummary || "Standard Service"}
                            </div>
                            <div className="text-[11px] text-muted font-medium mt-0.5">
                              Party of {booking.partySize}
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0 self-center">
                            {getStatusBadge(booking.status)}
                            {getSourceBadge(booking.source)}
                          </div>
                        </div>

                        {/* Line 3 (Optional): Notes */}
                        {booking.notes && (
                          <div className="flex items-center gap-1.5 text-[11px] text-muted italic pt-1.5 border-t border-rose-100/40">
                            <FileText className="h-3 w-3 shrink-0 text-muted/80" />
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
                <div className="py-10 text-center text-muted">
                  <UserCheck className="h-9 w-9 mx-auto text-rose-200 mb-2" />
                  <p className="text-sm font-semibold">
                    No completed check-ins recorded yet.
                  </p>
                </div>
              ) : (
                <>
                  <div
                    className={`space-y-2.5 ${historyLoading ? "opacity-60 transition-opacity" : ""}`}
                  >
                    {checkInHistory.data.map((checkin) => (
                      <div
                        key={checkin.id}
                        className="p-3 sm:p-3.5 rounded-2xl bg-white border border-rose-100/70 hover:border-rose-300 transition-all shadow-xs space-y-2"
                      >
                        {/* Line 1: Date & Time on Left; Price on Right */}
                        <div className="flex items-baseline justify-between gap-2">
                          <div className="min-w-0">
                            <span className="font-bold text-foreground text-xs sm:text-sm">
                              {formatDateTime(checkin.checkedInAt)}
                            </span>
                          </div>
                          <div className="text-right shrink-0">
                            <span className="text-sm sm:text-base font-extrabold text-foreground">
                              ${checkin.totalPrice}
                            </span>
                          </div>
                        </div>

                        {/* Line 2: Services & Party on Left; Badges on Right */}
                        <div className="flex items-center justify-between gap-3">
                          <div className="min-w-0 flex-1">
                            <div className="text-xs sm:text-sm font-semibold text-foreground/90 truncate">
                              {checkin.servicesSummary || "Check-in Session"}
                            </div>
                            <div className="text-[11px] text-muted font-medium mt-0.5">
                              Party size: {checkin.partySize}
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0 self-center">
                            {getStatusBadge(checkin.status)}
                            {getSourceBadge(checkin.source)}
                          </div>
                        </div>

                        {/* Line 3 (Optional): Business date */}
                        {checkin.checkInBusinessDate && (
                          <div className="text-[11px] text-muted pt-1.5 border-t border-rose-100/40">
                            Business date: <span className="font-medium text-foreground/80">{checkin.checkInBusinessDate}</span>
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
                <div className="py-10 text-center text-muted">
                  <Award className="h-9 w-9 mx-auto text-rose-200 mb-2" />
                  <p className="text-sm font-semibold">
                    No reward claims recorded for this customer.
                  </p>
                  <p className="text-xs text-muted mt-1">
                    Reward codes unlocked via check-in milestones will appear
                    here.
                  </p>
                </div>
              ) : (
                <>
                  <div
                    className={`space-y-2.5 ${historyLoading ? "opacity-60 transition-opacity" : ""}`}
                  >
                    {rewardClaims.data.map((claim) => (
                      <div
                        key={claim.id}
                        className="p-3 sm:p-3.5 rounded-2xl bg-white border border-rose-100/70 hover:border-rose-300 transition-all shadow-xs space-y-2"
                      >
                        {/* Line 1: Code & Summary on Left; Status Badges on Right */}
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="font-mono font-bold text-primary bg-rose-50 px-2 py-0.5 rounded-md border border-rose-100 text-[11px] sm:text-xs shrink-0">
                              {claim.claimCode}
                            </span>
                            <span className="font-bold text-foreground text-xs sm:text-sm truncate">
                              {claim.rewardSummary}
                            </span>
                          </div>

                          <div className="shrink-0 flex items-center gap-1.5">
                            {claim.isRedeemed ? (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-stone-100 text-stone-600 border border-stone-200">
                                Redeemed
                              </span>
                            ) : (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-100">
                                Active
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Line 2: Milestone & Campaign on Left; Date on Right */}
                        <div className="flex items-center justify-between gap-2 text-[11px] text-muted pt-1.5 border-t border-rose-100/40">
                          <div className="min-w-0 flex items-center gap-1.5 truncate">
                            <span>Milestone #{claim.visitsCompleted}</span>
                            <span>•</span>
                            <span className="truncate">
                              Campaign: <strong className="text-foreground/80 font-medium">{claim.eventName}</strong>
                            </span>
                          </div>
                          <div className="shrink-0 text-right">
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

        {/* Right 1 Col: Customer Contact & Info Card */}
        <div className="space-y-6">
          <div className="bg-white rounded-3xl p-6 border-0 shadow-none space-y-5">
            <div className="flex items-center justify-between border-b border-rose-100/40 pb-4">
              <h3 className="text-base font-bold text-foreground">Contact & Profile</h3>
              <button
                type="button"
                onClick={handleOpenEdit}
                className="text-xs font-bold text-primary hover:underline"
              >
                Edit
              </button>
            </div>

            <div className="space-y-4 text-sm">
              <div>
                <span className="text-xs font-bold uppercase tracking-wider text-muted block">
                  Full Name
                </span>
                <span className="font-bold text-foreground mt-0.5 block">
                  {customer.name}
                </span>
              </div>

              <div>
                <span className="text-xs font-bold uppercase tracking-wider text-muted block">
                  Phone Number
                </span>
                <div className="flex items-center gap-2 mt-0.5 font-bold text-foreground">
                  <Phone className="h-4 w-4 text-primary shrink-0" />
                  <span>{customer.phone || customer.normalizedPhone}</span>
                </div>
                <span className="text-[11px] text-muted block mt-0.5">
                  Normalized: {customer.normalizedPhone}
                </span>
              </div>

              <div>
                <span className="text-xs font-bold uppercase tracking-wider text-muted block">
                  Email Address
                </span>
                <div className="flex items-center gap-2 mt-0.5 font-medium text-foreground">
                  <Mail className="h-4 w-4 text-primary shrink-0" />
                  <span>{customer.email || "Not provided"}</span>
                </div>
              </div>

              <div>
                <span className="text-xs font-bold uppercase tracking-wider text-muted block">
                  Profile Created
                </span>
                <span className="text-xs text-muted mt-0.5 block">
                  {formatDateTime(customer.createdAt)}
                </span>
              </div>

              <div>
                <span className="text-xs font-bold uppercase tracking-wider text-muted block">
                  Customer ID
                </span>
                <span className="text-xs font-mono text-muted mt-0.5 block break-all">
                  {customer.id}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Edit Customer Profile Modal */}
      {isEditOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm animate-fade-in">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 sm:p-7 shadow-2xl relative border border-rose-100">
            <button
              type="button"
              onClick={() => setIsEditOpen(false)}
              disabled={isSaving}
              className="absolute top-5 right-5 p-1 text-muted hover:text-foreground rounded-full transition-colors"
            >
              <X className="h-5 w-5" />
            </button>

            <h2 className="text-xl font-bold text-foreground tracking-tight">
              Edit Customer Profile
            </h2>
            <p className="text-xs text-muted mt-1">
              Authorized updates for customer name and primary contact phone.
            </p>

            {editError && (
              <div className="mt-4">
                <Alert type="error" title="Update Failed">
                  {editError}
                </Alert>
              </div>
            )}

            <form onSubmit={handleSaveEdit} className="mt-5 space-y-4">
              <div>
                <label className="text-xs font-bold uppercase tracking-wider text-muted block mb-1">
                  Full Name *
                </label>
                <input
                  type="text"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  placeholder="e.g. Jane Doe"
                  className="w-full px-4 py-2.5 rounded-xl bg-[#FAF5F7] border border-rose-100 text-sm text-foreground font-semibold focus:outline-none focus:ring-2 focus:ring-primary/20"
                />
              </div>

              <div>
                <label className="text-xs font-bold uppercase tracking-wider text-muted block mb-1">
                  Phone Number *
                </label>
                <input
                  type="text"
                  required
                  value={editPhone}
                  onChange={(e) => setEditPhone(e.target.value)}
                  placeholder="e.g. (704) 600-6990"
                  className="w-full px-4 py-2.5 rounded-xl bg-[#FAF5F7] border border-rose-100 text-sm text-foreground font-semibold focus:outline-none focus:ring-2 focus:ring-primary/20"
                />
                <span className="text-[11px] text-muted block mt-1">
                  Standard US 10-digit number. Phone is checked for duplicate account conflicts.
                </span>
              </div>

              <div>
                <label className="text-xs font-bold uppercase tracking-wider text-muted block mb-1">
                  Email Address (Optional)
                </label>
                <input
                  type="email"
                  value={editEmail}
                  onChange={(e) => setEditEmail(e.target.value)}
                  placeholder="e.g. jane.doe@example.com"
                  className="w-full px-4 py-2.5 rounded-xl bg-[#FAF5F7] border border-rose-100 text-sm text-foreground font-semibold focus:outline-none focus:ring-2 focus:ring-primary/20"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setIsEditOpen(false)}
                  disabled={isSaving}
                  className="px-4 py-2.5 rounded-full text-xs font-bold text-muted hover:text-foreground transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-primary text-white text-xs font-bold hover:bg-primary/90 transition-all shadow-sm disabled:opacity-50"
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
