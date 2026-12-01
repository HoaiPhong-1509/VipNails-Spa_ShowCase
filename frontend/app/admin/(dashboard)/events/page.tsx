"use client";

import * as React from "react";
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { fetchApi } from "../../../../lib/api-client";
import { AdminPageHeader } from "../../../../components/admin/AdminPageHeader";
import { Input } from "../../../../components/ui/Input";
import { Select } from "../../../../components/ui/Select";
import { Alert } from "../../../../components/ui/Alert";
import { ConfirmModal } from "../../../../components/ui/ConfirmModal";
import { TableColumnFilter } from "../../../../components/admin/TableColumnFilter";
import { MiniCalendarModal } from "../../../../components/ui/MiniCalendar";
import { AdminMobileFAB, type MobileFabAction, type MobileFabFilterGroup } from "../../../../components/admin/AdminMobileFAB";
import {
  Gift,
  Plus,
  Monitor,
  CheckCircle2,
  Clock,
  Phone,
  Trash2,
  Edit2,
  Power,
  X,
  Award,
  Layers,
  ChevronLeft,
  ChevronRight,
  Calendar,
  Search,
  ArrowRight,
  RefreshCw,
  Eye,
} from "lucide-react";

interface CheckinEvent {
  id: string;
  name: string;
  description: string | null;
  triggerType: "VISIT_COUNT" | "FIRST_VISIT" | "EVERY_VISIT";
  targetVisits: number;
  rewardType: "FIXED_AMOUNT" | "PERCENTAGE" | "FREE_ITEM" | "CUSTOM";
  rewardValue: string | number;
  rewardTitle: string;
  customMessage: string | null;
  isActive: boolean;
  startDate: string | null;
  endDate: string | null;
  createdAt: string;
  _count?: {
    claims: number;
  };
}

interface RewardClaim {
  id: string;
  eventId: string;
  customerId: string;
  customerPhone: string;
  customerName: string;
  claimCode: string;
  rewardSummary: string;
  visitsCompleted: number;
  isRedeemed: boolean;
  redeemedAt: string | null;
  createdAt: string;
  event?: {
    name: string;
    rewardType: string;
    rewardTitle: string;
  };
}

interface ClaimsApiResponse {
  data: RewardClaim[];
  meta: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  };
  summary: {
    totalClaims: number;
    pendingCount: number;
    redeemedCount: number;
  };
}

const CLAIMS_STATUS_OPTIONS = [
  { value: "ALL", label: "All Statuses" },
  { value: "PENDING", label: "Unused Perks" },
  { value: "REDEEMED", label: "Redeemed" },
];

function AdminEventsContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();

  const initialTab =
    searchParams?.get("tab") === "claims" ? "claims" : "events";
  const initialPage = Math.max(1, Number(searchParams?.get("page")) || 1);
  const initialLimit = [10, 20, 50].includes(
    Number(searchParams?.get("limit")),
  )
    ? Number(searchParams?.get("limit"))
    : 10;
  const initialStatus = searchParams?.get("status") || "ALL";
  const initialEvent = searchParams?.get("eventId") || "ALL";
  const initialSearch = searchParams?.get("search") || "";

  const [events, setEvents] = React.useState<CheckinEvent[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [activeTab, setActiveTab] = React.useState<"events" | "claims">(
    initialTab,
  );
  const [eventsPage, setEventsPage] = React.useState<number>(1);
  const [eventsLimit, setEventsLimit] = React.useState<number>(10);

  const totalEventsPages = Math.max(1, Math.ceil(events.length / eventsLimit));
  const paginatedEvents = React.useMemo(() => {
    const start = (eventsPage - 1) * eventsLimit;
    return events.slice(start, start + eventsLimit);
  }, [events, eventsPage, eventsLimit]);

  // Claims pagination, filter, search & summary state
  const [claims, setClaims] = React.useState<RewardClaim[]>([]);
  const [claimsMeta, setClaimsMeta] = React.useState({
    total: 0,
    page: initialPage,
    limit: initialLimit,
    totalPages: 1,
  });
  const [claimsSummary, setClaimsSummary] = React.useState({
    totalClaims: 0,
    pendingCount: 0,
    redeemedCount: 0,
  });
  const [claimsPage, setClaimsPage] = React.useState<number>(initialPage);
  const [claimsLimit, setClaimsLimit] = React.useState<number>(initialLimit);
  const [claimsStatus, setClaimsStatus] = React.useState<string>(initialStatus);
  const [claimsEvent, setClaimsEvent] = React.useState<string>(initialEvent);
  const [claimsSearchQuery, setClaimsSearchQuery] =
    React.useState<string>(initialSearch);
  const [claimsSearchTerm, setClaimsSearchTerm] =
    React.useState<string>(initialSearch);
  const [claimsLoading, setClaimsLoading] = React.useState<boolean>(false);
  const [claimsError, setClaimsError] = React.useState<string | null>(null);

  // Modal State
  const [selectedEventDetail, setSelectedEventDetail] = React.useState<CheckinEvent | null>(null);
  const [selectedClaimDetail, setSelectedClaimDetail] = React.useState<RewardClaim | null>(null);
  const [isModalOpen, setIsModalOpen] = React.useState(false);
  const [editingEventId, setEditingEventId] = React.useState<string | null>(
    null,
  );
  const [submitting, setSubmitting] = React.useState(false);

  // Confirm dialog state
  const [confirmDialog, setConfirmDialog] = React.useState<{
    isOpen: boolean;
    title: string;
    message: string;
    confirmText?: string;
    variant?: "danger" | "primary";
    isLoading?: boolean;
    onConfirm?: () => Promise<void>;
  }>({
    isOpen: false,
    title: "",
    message: "",
  });

  // Form fields
  const [formData, setFormData] = React.useState({
    name: "Loyalty Stamp Card",
    description: "",
    triggerType: "VISIT_COUNT" as
      | "VISIT_COUNT"
      | "FIRST_VISIT"
      | "EVERY_VISIT",
    targetVisits: 5,
    rewardType: "FIXED_AMOUNT" as
      | "FIXED_AMOUNT"
      | "PERCENTAGE"
      | "FREE_ITEM"
      | "CUSTOM",
    rewardValue: 10,
    rewardTitle: "$10 OFF Next Service",
    customMessage: "",
    isActive: true,
    startDate: "",
    endDate: "",
  });

  const [isStartDatePickerOpen, setIsStartDatePickerOpen] = React.useState(false);
  const [isEndDatePickerOpen, setIsEndDatePickerOpen] = React.useState(false);

  // Debounce search input (350ms)
  React.useEffect(() => {
    const timer = setTimeout(() => {
      const trimmed = claimsSearchQuery.trim();
      if (trimmed !== claimsSearchTerm) {
        setClaimsSearchTerm(trimmed);
        setClaimsPage(1); // Reset to page 1 on search change
      }
    }, 350);
    return () => clearTimeout(timer);
  }, [claimsSearchQuery, claimsSearchTerm]);

  // Synchronize URL search params with active state
  React.useEffect(() => {
    const params = new URLSearchParams();
    if (activeTab === "claims") {
      params.set("tab", "claims");
      if (claimsPage > 1) params.set("page", String(claimsPage));
      if (claimsLimit !== 10) params.set("limit", String(claimsLimit));
      if (claimsStatus !== "ALL") params.set("status", claimsStatus);
      if (claimsEvent !== "ALL") params.set("eventId", claimsEvent);
      if (claimsSearchTerm) params.set("search", claimsSearchTerm);
    } else {
      if (searchParams?.get("tab") === "events") {
        params.set("tab", "events");
      }
    }

    const currentQuery = searchParams?.toString() || "";
    const nextQuery = params.toString();
    if (currentQuery !== nextQuery) {
      router.replace(`${pathname}${nextQuery ? `?${nextQuery}` : ""}`, {
        scroll: false,
      });
    }
  }, [
    activeTab,
    claimsPage,
    claimsLimit,
    claimsStatus,
    claimsEvent,
    claimsSearchTerm,
    pathname,
    router,
    searchParams,
  ]);

  const [eventsRefreshTrigger, setEventsRefreshTrigger] = React.useState(0);
  const [claimsRefreshTrigger, setClaimsRefreshTrigger] = React.useState(0);

  // Fetch events list
  React.useEffect(() => {
    let isMounted = true;
    fetchApi<CheckinEvent[]>("/api/admin/events")
      .then((eventsData) => {
        if (isMounted) {
          setEvents(eventsData);
          setLoading(false);
        }
      })
      .catch((err: unknown) => {
        if (isMounted) {
          setError((err as Error).message || "Failed to load events data");
          setLoading(false);
        }
      });
    return () => {
      isMounted = false;
    };
  }, [eventsRefreshTrigger]);

  // Fetch paginated claims with request sequence race-condition protection
  const claimsReqSeq = React.useRef(0);
  React.useEffect(() => {
    const seq = ++claimsReqSeq.current;
    const params = new URLSearchParams();
    params.set("page", String(claimsPage));
    params.set("limit", String(claimsLimit));
    if (claimsStatus !== "ALL") params.set("status", claimsStatus);
    if (claimsEvent !== "ALL") params.set("eventId", claimsEvent);
    if (claimsSearchTerm) params.set("search", claimsSearchTerm);

    fetchApi<ClaimsApiResponse>(
      `/api/admin/events/claims?${params.toString()}`,
    )
      .then((res) => {
        if (seq === claimsReqSeq.current) {
          setClaims(res.data || []);
          setClaimsMeta(
            res.meta || {
              total: 0,
              page: claimsPage,
              limit: claimsLimit,
              totalPages: 1,
            },
          );
          if (res.summary) {
            setClaimsSummary(res.summary);
          }
          setClaimsLoading(false);
        }
      })
      .catch((err: unknown) => {
        if (seq === claimsReqSeq.current) {
          setClaimsError((err as Error).message || "Failed to load claims");
          setClaimsLoading(false);
        }
      });
  }, [
    claimsPage,
    claimsLimit,
    claimsStatus,
    claimsEvent,
    claimsSearchTerm,
    claimsRefreshTrigger,
  ]);

  const loadData = React.useCallback(async () => {
    setLoading(true);
    setClaimsLoading(true);
    setEventsRefreshTrigger((prev) => prev + 1);
    setClaimsRefreshTrigger((prev) => prev + 1);
  }, []);

  const getEventTimeStatus = React.useCallback(
    (evt: CheckinEvent): "ACTIVE" | "EXPIRED" | "UPCOMING" | "PAUSED" => {
      if (!evt.isActive) return "PAUSED";
      const now = new Date();
      if (evt.endDate && new Date(evt.endDate) < now) {
        return "EXPIRED";
      }
      if (evt.startDate && new Date(evt.startDate) > now) {
        return "UPCOMING";
      }
      return "ACTIVE";
    },
    []
  );

  const activeEvent = events.find((e) => getEventTimeStatus(e) === "ACTIVE");

  const handleStatusClick = (evt: CheckinEvent) => {
    const status = getEventTimeStatus(evt);
    if (status === "EXPIRED") {
      // Shortcut to edit and extend date
      handleOpenEditModal(evt);
      return;
    }
    if (status === "PAUSED") {
      // If event has an expired endDate, open edit modal to extend date first
      if (evt.endDate && new Date(evt.endDate) < new Date()) {
        handleOpenEditModal(evt);
        return;
      }
      handleToggleEvent(evt.id);
      return;
    }
    // If ACTIVE or UPCOMING, toggle to PAUSED
    handleToggleEvent(evt.id);
  };

  const handleOpenCreateModal = () => {
    setEditingEventId(null);
    setFormData({
      name: "Loyalty Stamp Card",
      description: "",
      triggerType: "VISIT_COUNT",
      targetVisits: 5,
      rewardType: "FIXED_AMOUNT",
      rewardValue: 10,
      rewardTitle: "$10 OFF Next Service",
      customMessage: "",
      isActive: true,
      startDate: "",
      endDate: "",
    });
    setIsModalOpen(true);
  };

  const handleOpenEditModal = (evt: CheckinEvent) => {
    setEditingEventId(evt.id);
    setFormData({
      name: evt.name,
      description: evt.description || "",
      triggerType: evt.triggerType,
      targetVisits: evt.targetVisits,
      rewardType: evt.rewardType,
      rewardValue: Number(evt.rewardValue),
      rewardTitle: evt.rewardTitle,
      customMessage: evt.customMessage || "",
      isActive: evt.isActive,
      startDate: evt.startDate ? evt.startDate.split("T")[0] : "",
      endDate: evt.endDate ? evt.endDate.split("T")[0] : "",
    });
    setIsModalOpen(true);
  };

  const handleSaveEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (formData.startDate && formData.endDate && formData.endDate < formData.startDate) {
      alert("End date cannot be earlier than start date");
      return;
    }
    setSubmitting(true);
    try {
      const payload = {
        ...formData,
        startDate: formData.startDate ? formData.startDate : null,
        endDate: formData.endDate ? formData.endDate : null,
      };
      if (editingEventId) {
        await fetchApi(`/api/admin/events/${editingEventId}`, {
          method: "PATCH",
          body: JSON.stringify(payload),
        });
      } else {
        await fetchApi("/api/admin/events", {
          method: "POST",
          body: JSON.stringify(payload),
        });
      }
      setIsModalOpen(false);
      await loadData();
    } catch (err: unknown) {
      alert((err as Error).message || "Failed to save event");
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleEvent = async (id: string) => {
    try {
      await fetchApi(`/api/admin/events/${id}/toggle`, { method: "PATCH" });
      await loadData();
    } catch (err: unknown) {
      alert((err as Error).message || "Failed to toggle event");
    }
  };

  const handleDeleteEvent = (id: string, name: string) => {
    setConfirmDialog({
      isOpen: true,
      title: "Delete Event Campaign",
      message: `Are you sure you want to delete "${name}"? This campaign will no longer run on kiosk devices.`,
      confirmText: "Delete Event",
      variant: "danger",
      onConfirm: async () => {
        try {
          setConfirmDialog((prev) => ({ ...prev, isLoading: true }));
          await fetchApi(`/api/admin/events/${id}`, { method: "DELETE" });
          await loadData();
          setConfirmDialog((prev) => ({ ...prev, isOpen: false, isLoading: false }));
        } catch (err: unknown) {
          alert((err as Error).message || "Failed to delete event");
          setConfirmDialog((prev) => ({ ...prev, isLoading: false }));
        }
      },
    });
  };

  const handleRedeemClaim = (claimId: string, customerName: string) => {
    setConfirmDialog({
      isOpen: true,
      title: "Redeem Reward Discount",
      message: `Are you sure you want to redeem the reward for ${customerName}? This marks the discount as applied.`,
      confirmText: "Apply Discount",
      variant: "primary",
      onConfirm: async () => {
        try {
          setConfirmDialog((prev) => ({ ...prev, isLoading: true }));
          await fetchApi(`/api/admin/events/claims/${claimId}/redeem`, {
            method: "PATCH",
          });
          await loadData();
          setConfirmDialog((prev) => ({ ...prev, isOpen: false, isLoading: false }));
        } catch (err: unknown) {
          alert((err as Error).message || "Failed to redeem claim");
          setConfirmDialog((prev) => ({ ...prev, isLoading: false }));
        }
      },
    });
  };

  // Live preview text for modal
  const sampleName = "Jessica";
  const previewTarget = formData.triggerType === "VISIT_COUNT" ? formData.targetVisits : 1;
  const sampleProgress = Math.max(1, previewTarget - 2);
  const sampleRemaining = Math.max(1, previewTarget - sampleProgress);

  const previewBannerText = formData.description?.trim()
    ? formData.description.trim()
    : formData.triggerType === "FIRST_VISIT"
    ? `Welcome Special: Check in today to unlock ${formData.rewardTitle || "your reward"}!`
    : formData.triggerType === "EVERY_VISIT"
    ? `Special Offer: Check in today to unlock ${formData.rewardTitle || "your reward"}!`
    : `Check in ${formData.targetVisits} times to unlock ${formData.rewardTitle || "your reward"}!`;

  const previewUnlockedText = formData.customMessage
    ? formData.customMessage
        .replace("{name}", sampleName)
        .replace("{current}", String(previewTarget))
        .replace("{target}", String(previewTarget))
        .replace("{remaining}", "0")
        .replace("{reward}", formData.rewardTitle)
    : `🎉 Congratulations ${sampleName}! You've completed ${previewTarget}/${previewTarget} visits and unlocked: ${formData.rewardTitle}!`;

  let previewProgressText = `Welcome back, ${sampleName}! You've completed ${sampleProgress}/${previewTarget} visits. Just ${sampleRemaining} more to unlock ${formData.rewardTitle}!`;
  if (formData.triggerType === "FIRST_VISIT") {
    previewProgressText = `Welcome back, ${sampleName}! (First-visit welcome perk already claimed or applies to new guests)`;
  } else if (formData.triggerType === "EVERY_VISIT") {
    previewProgressText = `🎉 Check-in Reward: You've unlocked ${formData.rewardTitle} today!`;
  } else if (formData.customMessage) {
    previewProgressText = formData.customMessage
      .replace("{name}", sampleName)
      .replace("{current}", String(sampleProgress))
      .replace("{target}", String(previewTarget))
      .replace("{remaining}", String(sampleRemaining))
      .replace("{reward}", formData.rewardTitle);
  }

  const mobileActions: MobileFabAction[] = [
    {
      id: "create-event",
      label: "Create Event",
      icon: Plus,
      variant: "primary",
      onClick: handleOpenCreateModal,
    },
    {
      id: "refresh-events",
      label: "Refresh Events",
      icon: RefreshCw,
      variant: "secondary",
      onClick: () => {
        setEventsRefreshTrigger((prev) => prev + 1);
        if (activeTab === "claims") setClaimsRefreshTrigger((prev) => prev + 1);
      },
    },
  ];

  const mobileFilters: MobileFabFilterGroup[] =
    activeTab === "claims"
      ? [
          {
            id: "status",
            title: "Status",
            value: claimsStatus,
            activeLabel:
              claimsStatus === "PENDING"
                ? "Unused Perks"
                : claimsStatus === "REDEEMED"
                ? "Redeemed"
                : undefined,
            options: CLAIMS_STATUS_OPTIONS,
            onChange: (val: string) => {
              setClaimsStatus(val);
              setClaimsPage(1);
            },
          },
          {
            id: "campaign",
            title: "Campaign",
            value: claimsEvent,
            activeLabel: events.find((e) => e.id === claimsEvent)?.name,
            options: [
              { value: "ALL", label: "All Campaigns" },
              ...events.map((e) => ({
                value: e.id,
                label: e.name,
              })),
            ],
            onChange: (val: string) => {
              setClaimsEvent(val);
              setClaimsPage(1);
            },
          },
        ]
      : [];

  return (
    <div className="space-y-3.5 pb-8">
      <AdminPageHeader
        badge="Promotions & Loyalty"
        title="Check-in Events & Rewards"
      >
        <button
          onClick={handleOpenCreateModal}
          className="hidden md:inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-2xs transition-all cursor-pointer"
        >
          <Plus className="w-4 h-4" /> Create Event
        </button>
      </AdminPageHeader>

      {error && <Alert type="error" message={error} />}

      {/* 3 Overview Metric Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3.5">
        {/* Card 1: Active Promotion */}
        <div className="bg-white rounded-xl p-4 sm:p-5 border border-slate-200/80 shadow-2xs flex flex-col justify-between col-span-2 sm:col-span-1">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Current Promotion</span>
            <div className="w-9 h-9 rounded-lg bg-blue-50 flex items-center justify-center text-blue-600">
              <Gift className="h-4.5 w-4.5" />
            </div>
          </div>
          <div className="mt-3 sm:mt-4">
            <h4 className="text-base sm:text-lg font-bold text-slate-900 truncate" title={activeEvent?.name || "No Active Event"}>
              {activeEvent ? activeEvent.name : "None Running"}
            </h4>
            <div className="mt-2 pt-2 border-t border-slate-100 flex items-center justify-between text-xs">
              <span className="text-slate-500">
                {activeEvent ? (
                  <span className="font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200/80 px-2 py-0.5 rounded-full text-[11px]">
                    Active on Kiosk
                  </span>
                ) : (
                  <span className="font-medium text-slate-400">No Active Promotion</span>
                )}
              </span>
              <span className="font-bold text-blue-600 truncate max-w-[160px] sm:max-w-none">
                {activeEvent ? activeEvent.rewardTitle : "—"}
              </span>
            </div>
          </div>
        </div>

        {/* Card 2: Rewards Unlocked */}
        <div
          onClick={() => setActiveTab("claims")}
          className="bg-white rounded-xl p-4 sm:p-5 border border-slate-200/80 shadow-2xs flex flex-col justify-between col-span-1 cursor-pointer hover:border-slate-300 transition-all"
        >
          <div className="flex items-center justify-between gap-1">
            <span className="text-xs font-medium text-slate-500 truncate">
              <span className="sm:hidden">Total Earned</span>
              <span className="hidden sm:inline">Total Rewards Earned</span>
            </span>
            <div className="w-9 h-9 rounded-lg bg-purple-50 flex items-center justify-center text-purple-600 shrink-0">
              <Award className="h-4.5 w-4.5" />
            </div>
          </div>
          <div className="mt-3 sm:mt-4">
            <div className="flex items-baseline gap-1.5 sm:gap-2">
              <span className="text-2xl sm:text-3xl font-bold text-slate-900 leading-none">
                {claimsSummary.totalClaims}
              </span>
              <span className="text-xs text-slate-400 font-medium truncate">perks</span>
            </div>
            <div className="mt-2 pt-2 border-t border-slate-100 text-xs text-slate-500 flex items-center justify-between">
              <span className="hidden sm:inline">Lifetime customer perks</span>
              <span className="text-blue-600 font-semibold hover:underline inline-flex items-center gap-1">
                <span>Claims</span>
                <ArrowRight className="w-3.5 h-3.5 inline" />
              </span>
            </div>
          </div>
        </div>

        {/* Card 3: Pending Redemptions */}
        <div
          onClick={() => {
            setActiveTab("claims");
            setClaimsStatus("PENDING");
            setClaimsPage(1);
          }}
          className="bg-white rounded-xl p-4 sm:p-5 border border-slate-200/80 shadow-2xs flex flex-col justify-between col-span-1 cursor-pointer hover:border-slate-300 transition-all"
        >
          <div className="flex items-center justify-between gap-1">
            <span className="text-xs font-medium text-slate-500 truncate">
              <span className="sm:hidden">Pending</span>
              <span className="hidden sm:inline">Pending Redemption</span>
            </span>
            <div className="w-9 h-9 rounded-lg bg-amber-50 flex items-center justify-center text-amber-600 shrink-0">
              <Clock className="h-4.5 w-4.5" />
            </div>
          </div>
          <div className="mt-3 sm:mt-4">
            <div className="flex items-baseline gap-1.5 sm:gap-2">
              <span className="text-2xl sm:text-3xl font-bold text-amber-600 leading-none">
                {claimsSummary.pendingCount}
              </span>
              <span className="text-xs text-slate-400 font-medium truncate">waiting</span>
            </div>
            <div className="mt-2 pt-2 border-t border-slate-100 text-xs text-slate-500 flex items-center justify-between">
              <span className="hidden sm:inline">Ready for checkout discount</span>
              <span className="text-amber-700 font-semibold hover:underline inline-flex items-center gap-1">
                <span>View</span>
                <ArrowRight className="w-3.5 h-3.5 inline" />
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Tabs Navigation */}
      <div className="flex gap-1.5 p-1 bg-slate-100 rounded-lg w-fit">
        <button
          type="button"
          onClick={() => setActiveTab("events")}
          className={`flex items-center gap-2 px-3.5 py-1.5 rounded-md text-xs font-semibold transition-all cursor-pointer ${
            activeTab === "events"
              ? "bg-white text-slate-900 shadow-2xs"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          <Layers className="w-4 h-4" />
          <span>Promotions ({events.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("claims")}
          className={`flex items-center gap-2 px-3.5 py-1.5 rounded-md text-xs font-semibold transition-all cursor-pointer ${
            activeTab === "claims"
              ? "bg-white text-slate-900 shadow-2xs"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          <Gift className="w-4 h-4" />
          <span>Reward Claims ({claimsSummary.totalClaims})</span>
          {claimsSummary.pendingCount > 0 && (
            <span className="bg-amber-100 text-amber-800 text-[10px] px-1.5 py-0.2 rounded-full font-bold">
              {claimsSummary.pendingCount}
            </span>
          )}
        </button>
      </div>

      {/* TAB 1: PROMOTIONS LIST */}
      {activeTab === "events" && (
        <div className="space-y-4">
          {loading ? (
            <div className="bg-white rounded-xl p-12 text-center text-sm font-semibold text-slate-400 border border-slate-200/80 shadow-2xs">
              Loading events...
            </div>
          ) : events.length === 0 ? (
            <div className="bg-white rounded-xl p-12 text-center border border-slate-200/80 shadow-2xs">
              <div className="w-12 h-12 rounded-xl bg-slate-100 flex items-center justify-center text-slate-400 mx-auto mb-3">
                <Gift className="h-6 w-6" />
              </div>
              <h3 className="text-base font-bold text-slate-900">No promotional events configured</h3>
              <p className="text-xs sm:text-sm text-slate-400 mt-1 max-w-sm mx-auto">
                Click &quot;Create Event&quot; above to set up your first check-in stamp card or welcome promotion.
              </p>
            </div>
          ) : (
            <>
              {/* Desktop Table View */}
              <div className="hidden md:block bg-white rounded-xl border border-slate-200/80 shadow-2xs overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="bg-slate-50/80 text-[10px] font-medium text-slate-500 border-b border-slate-100">
                        <th className="py-2 px-3.5">Campaign Name</th>
                        <th className="py-2 px-3">Condition</th>
                        <th className="py-2 px-3">Reward</th>
                        <th className="py-2 px-3">Status</th>
                        <th className="py-2 px-3">Claims</th>
                        <th className="py-2 px-3.5 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {paginatedEvents.map((evt) => (
                        <tr key={evt.id} className="hover:bg-slate-50/60 transition-colors">
                          <td className="py-3.5 px-4 font-bold text-slate-900">
                            <div>{evt.name}</div>
                            <div className="text-xs text-slate-400 font-normal mt-0.5 flex items-center gap-1.5 flex-wrap">
                              {evt.startDate || evt.endDate ? (
                                <span
                                  className={`inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-md border ${
                                    evt.endDate && new Date(evt.endDate) < new Date()
                                      ? "bg-amber-50/80 text-amber-700 border-amber-200/80 font-medium"
                                      : "bg-slate-100 text-slate-600 border border-slate-200/60"
                                  }`}
                                >
                                  <Calendar className="w-3 h-3 text-slate-500" />
                                  {evt.startDate ? new Date(evt.startDate).toLocaleDateString() : "Start"} – {evt.endDate ? new Date(evt.endDate).toLocaleDateString() : "Ongoing"}
                                  {evt.endDate && new Date(evt.endDate) < new Date() && " (Expired)"}
                                </span>
                              ) : (
                                <span className="text-[11px] text-slate-400">No expiration</span>
                              )}
                            </div>
                            {evt.description && (
                              <div className="text-xs text-slate-400 font-normal mt-0.5 line-clamp-1 max-w-xs">
                                {evt.description}
                              </div>
                            )}
                          </td>
                          <td className="py-3.5 px-3 text-xs font-semibold text-slate-700">
                            {evt.triggerType === "VISIT_COUNT" && (
                              <span className="inline-flex items-center gap-1 bg-blue-50 text-blue-700 border border-blue-200/80 px-2.5 py-0.5 rounded-full">
                                {evt.targetVisits} Check-ins
                              </span>
                            )}
                            {evt.triggerType === "FIRST_VISIT" && (
                              <span className="inline-flex items-center gap-1 bg-emerald-50 text-emerald-700 border border-emerald-200/80 px-2.5 py-0.5 rounded-full">
                                1st Visit Only
                              </span>
                            )}
                            {evt.triggerType === "EVERY_VISIT" && (
                              <span className="inline-flex items-center gap-1 bg-purple-50 text-purple-700 border border-purple-200/80 px-2.5 py-0.5 rounded-full">
                                Every Check-in
                              </span>
                            )}
                          </td>
                          <td className="py-3.5 px-3">
                            <span className="font-bold text-blue-600 text-sm">
                              {evt.rewardTitle}
                            </span>
                          </td>
                          <td className="py-3.5 px-3">
                            {(() => {
                              const status = getEventTimeStatus(evt);
                              if (status === "ACTIVE") {
                                return (
                                  <button
                                    type="button"
                                    onClick={() => handleStatusClick(evt)}
                                    title="Active on Kiosk. Click to pause."
                                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200/80 transition-all cursor-pointer shadow-2xs"
                                  >
                                    <Power className="w-3 h-3 text-emerald-600" />
                                    <span>Active</span>
                                  </button>
                                );
                              }
                              if (status === "EXPIRED") {
                                return (
                                  <button
                                    type="button"
                                    onClick={() => handleStatusClick(evt)}
                                    title="Event expired. Click to edit and extend end date."
                                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold bg-amber-50 text-amber-700 hover:bg-amber-100 border border-amber-200/80 transition-all cursor-pointer shadow-2xs"
                                  >
                                    <Clock className="w-3 h-3 text-amber-600" />
                                    <span>Expired</span>
                                  </button>
                                );
                              }
                              if (status === "UPCOMING") {
                                return (
                                  <button
                                    type="button"
                                    onClick={() => handleStatusClick(evt)}
                                    title="Scheduled to start. Click to pause."
                                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold bg-blue-50 text-blue-700 hover:bg-blue-100 border border-blue-200/80 transition-all cursor-pointer shadow-2xs"
                                  >
                                    <Calendar className="w-3 h-3 text-blue-600" />
                                    <span>Upcoming</span>
                                  </button>
                                );
                              }
                              return (
                                <button
                                  type="button"
                                  onClick={() => handleStatusClick(evt)}
                                  title="Paused. Click to activate."
                                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold bg-slate-100 text-slate-600 hover:bg-slate-200 border border-slate-200/80 transition-all cursor-pointer"
                                >
                                  <Power className="w-3 h-3 text-slate-500" />
                                  <span>Paused</span>
                                </button>
                              );
                            })()}
                          </td>
                          <td className="py-3.5 px-3 text-xs font-semibold text-slate-500">
                            <button
                              type="button"
                              onClick={() => setActiveTab("claims")}
                              className="text-slate-600 hover:text-blue-600 hover:underline font-semibold cursor-pointer"
                            >
                              {evt._count?.claims || 0} claimed
                            </button>
                          </td>
                          <td className="py-3.5 px-4 text-right">
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleOpenEditModal(evt)}
                                title="Edit Event"
                                className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 border border-slate-200/80 transition-colors cursor-pointer"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteEvent(evt.id, evt.name)}
                                className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 border border-rose-200/80 transition-colors cursor-pointer"
                                title="Delete Event"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Mobile Cards View */}
              <div className="md:hidden space-y-2">
                {paginatedEvents.map((evt) => (
                  <div
                    key={evt.id}
                    className="bg-white rounded-xl p-3 space-y-1.5 hover:bg-slate-50/80 transition-colors"
                  >
                    {/* Row 1: Icon, Name & Status Badge */}
                    <div className="flex items-center justify-between gap-2 min-w-0">
                      <div className="flex items-center gap-2 min-w-0 truncate">
                        <div className="w-7 h-7 rounded-lg bg-blue-50 flex items-center justify-center text-blue-600 shrink-0">
                          <Gift className="w-3.5 h-3.5" />
                        </div>
                        <span className="font-semibold text-slate-900 text-xs sm:text-[13px] truncate">
                          {evt.name}
                        </span>
                      </div>
                      <div className="shrink-0">
                        {(() => {
                          const status = getEventTimeStatus(evt);
                          if (status === "ACTIVE") {
                            return (
                              <button
                                type="button"
                                onClick={() => handleStatusClick(evt)}
                                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200/80 cursor-pointer active:scale-95 transition-transform"
                              >
                                <Power className="w-2.5 h-2.5 text-emerald-600" />
                                <span>Active</span>
                              </button>
                            );
                          }
                          if (status === "EXPIRED") {
                            return (
                              <button
                                type="button"
                                onClick={() => handleStatusClick(evt)}
                                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-amber-50 text-amber-700 border border-amber-200/80 cursor-pointer active:scale-95 transition-transform"
                              >
                                <Clock className="w-2.5 h-2.5 text-amber-600" />
                                <span>Expired</span>
                              </button>
                            );
                          }
                          if (status === "UPCOMING") {
                            return (
                              <button
                                type="button"
                                onClick={() => handleStatusClick(evt)}
                                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-blue-50 text-blue-700 border border-blue-200/80 cursor-pointer active:scale-95 transition-transform"
                              >
                                <Calendar className="w-2.5 h-2.5 text-blue-600" />
                                <span>Upcoming</span>
                              </button>
                            );
                          }
                          return (
                            <button
                              type="button"
                              onClick={() => handleStatusClick(evt)}
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-slate-100 text-slate-600 border border-slate-200 cursor-pointer active:scale-95 transition-transform"
                            >
                              <Power className="w-2.5 h-2.5 text-slate-500" />
                              <span>Paused</span>
                            </button>
                          );
                        })()}
                      </div>
                    </div>

                    {/* Row 2: Reward Summary & Milestone + Detail Button */}
                    <div className="flex items-center justify-between gap-2 pt-0.5 text-xs">
                      <div className="flex items-center gap-1.5 min-w-0 truncate text-[11px] text-slate-500">
                        <span className="font-medium text-blue-600 truncate">
                          {evt.rewardTitle}
                        </span>
                        <span className="text-slate-300">•</span>
                        <span className="shrink-0">
                          {evt.triggerType === "VISIT_COUNT" ? `${evt.targetVisits} visits` : evt.triggerType}
                        </span>
                      </div>

                      <div className="shrink-0">
                        <button
                          type="button"
                          onClick={() => setSelectedEventDetail(evt)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-lg bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200/80 transition-colors cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5 text-slate-500" />
                          <span>Detail</span>
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {/* Pagination Controls */}
              <div className="bg-white rounded-xl p-4 sm:p-5 border border-slate-200/80 shadow-2xs flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
                <div className="flex items-center gap-4 flex-wrap">
                  <span>
                    Showing{" "}
                    <strong className="text-slate-900">
                      {events.length === 0 ? 0 : (eventsPage - 1) * eventsLimit + 1}
                    </strong>{" "}
                    to{" "}
                    <strong className="text-slate-900">
                      {Math.min(eventsPage * eventsLimit, events.length)}
                    </strong>{" "}
                    of{" "}
                    <strong className="text-slate-900">
                      {events.length}
                    </strong>{" "}
                    promotions
                  </span>

                  <div className="flex items-center gap-2 pl-3 border-l border-slate-200">
                    <span className="text-xs text-slate-500 whitespace-nowrap">Rows per page:</span>
                    <Select
                      value={eventsLimit}
                      onValueChange={(val) => {
                        setEventsLimit(Number(val));
                        setEventsPage(1);
                      }}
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
                    onClick={() => setEventsPage((p) => Math.max(1, p - 1))}
                    disabled={eventsPage <= 1}
                    className="p-2 rounded-lg border border-slate-200/80 text-slate-600 hover:bg-slate-50 transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                    aria-label="Previous page"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>

                  {Array.from(
                    { length: totalEventsPages },
                    (_, i) => i + 1,
                  )
                    .filter((p) => {
                      return (
                        p === 1 ||
                        p === totalEventsPages ||
                        Math.abs(p - eventsPage) <= 1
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
                            onClick={() => setEventsPage(p)}
                            className={`min-w-8 h-8 px-2 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                              p === eventsPage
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
                      setEventsPage((p) =>
                        Math.min(totalEventsPages, p + 1),
                      )
                    }
                    disabled={eventsPage >= totalEventsPages}
                    className="p-2 rounded-lg border border-slate-200/80 text-slate-600 hover:bg-slate-50 transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                    aria-label="Next page"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* TAB 2: REWARD CLAIMS LIST */}
      {activeTab === "claims" && (
        <div className="space-y-4">
          {claimsError && <Alert type="error" message={claimsError} />}

          {/* Toolbar: Search, Status Filter, Event Filter, Rows Selector */}
          <div className="space-y-2">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              {/* Left: Search Bar */}
              <div className="relative flex-1 max-w-md">
                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 pointer-events-none stroke-[1.8]" />
                <input
                  type="text"
                  value={claimsSearchQuery}
                  onChange={(e) => setClaimsSearchQuery(e.target.value)}
                  placeholder="Search client name, phone, claim code, reward..."
                  className="w-full pl-10 pr-10 py-2 rounded-xl bg-white border border-slate-200/80 text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 transition-all font-medium"
                />
                {claimsSearchQuery && (
                  <button
                    type="button"
                    onClick={() => {
                      setClaimsSearchQuery("");
                      setClaimsSearchTerm("");
                      setClaimsPage(1);
                    }}
                    className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                    title="Clear search"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>

              {/* Right: Count */}
              <div className="text-xs font-semibold text-slate-500 hidden sm:block">
                {claimsMeta.total} {claimsMeta.total === 1 ? "claim" : "claims"}
              </div>
            </div>

            {/* Active Filter Chips & Reset */}
            {(claimsSearchTerm ||
              claimsStatus !== "ALL" ||
              claimsEvent !== "ALL") && (
              <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
                <span className="text-slate-400 font-medium">Active filters:</span>
                {claimsSearchTerm && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white text-slate-700 font-semibold border border-slate-200/80 shadow-2xs">
                    Search: &ldquo;{claimsSearchTerm}&rdquo;
                    <button
                      type="button"
                      onClick={() => {
                        setClaimsSearchQuery("");
                        setClaimsSearchTerm("");
                        setClaimsPage(1);
                      }}
                      className="hover:text-rose-600 cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                )}
                {claimsStatus !== "ALL" && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white text-slate-700 font-semibold border border-slate-200/80 shadow-2xs">
                    Status:{" "}
                    {claimsStatus === "PENDING" ? "Unused Perks" : "Redeemed"}
                    <button
                      type="button"
                      onClick={() => {
                        setClaimsStatus("ALL");
                        setClaimsPage(1);
                      }}
                      className="hover:text-rose-600 cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                )}
                {claimsEvent !== "ALL" && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white text-slate-700 font-semibold border border-slate-200/80 shadow-2xs">
                    Campaign:{" "}
                    {events.find((e) => e.id === claimsEvent)?.name ||
                      "Selected"}
                    <button
                      type="button"
                      onClick={() => {
                        setClaimsEvent("ALL");
                        setClaimsPage(1);
                      }}
                      className="hover:text-rose-600 cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setClaimsSearchQuery("");
                    setClaimsSearchTerm("");
                    setClaimsStatus("ALL");
                    setClaimsEvent("ALL");
                    setClaimsPage(1);
                  }}
                  className="text-blue-600 font-semibold hover:underline ml-auto cursor-pointer"
                >
                  Reset all filters
                </button>
              </div>
            )}
          </div>

          {claimsLoading ? (
            <div className="bg-white rounded-xl p-12 text-center text-sm font-semibold text-slate-400 border border-slate-200/80 shadow-2xs">
              Loading reward claims...
            </div>
          ) : claims.length === 0 ? (
            <div className="bg-white rounded-xl p-12 text-center border border-slate-200/80 shadow-2xs">
              <div className="w-12 h-12 rounded-xl bg-slate-100 flex items-center justify-center text-slate-400 mx-auto mb-3">
                <Award className="h-6 w-6" />
              </div>
              <h3 className="text-base font-bold text-slate-900">
                {claimsSearchTerm ||
                claimsStatus !== "ALL" ||
                claimsEvent !== "ALL"
                  ? "No reward claims match your filters"
                  : "No rewards claimed yet"}
              </h3>
              <p className="text-xs sm:text-sm text-slate-400 mt-1 max-w-sm mx-auto">
                {claimsSearchTerm ||
                claimsStatus !== "ALL" ||
                claimsEvent !== "ALL"
                  ? "Try adjusting your search keywords, status filter, or campaign selection."
                  : "When customers complete check-in milestones, their unlocked reward codes will appear here for checkout redemption."}
              </p>
              {(claimsSearchTerm ||
                claimsStatus !== "ALL" ||
                claimsEvent !== "ALL") && (
                <button
                  type="button"
                  onClick={() => {
                    setClaimsSearchQuery("");
                    setClaimsSearchTerm("");
                    setClaimsStatus("ALL");
                    setClaimsEvent("ALL");
                    setClaimsPage(1);
                  }}
                  className="mt-4 px-3.5 py-2 rounded-lg bg-slate-100 text-xs font-semibold text-slate-700 hover:bg-slate-200 transition-colors cursor-pointer"
                >
                  Clear Filters
                </button>
              )}
            </div>
          ) : (
            <>
              {/* Desktop Table View */}
              <div className="hidden md:block bg-white rounded-xl border border-slate-200/80 shadow-2xs overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="bg-slate-50/80 text-[10px] font-medium text-slate-500 border-b border-slate-100">
                        <th className="py-2 px-3.5">Client</th>
                        <th className="py-2 px-3">
                          <TableColumnFilter
                            title="Campaign"
                            value={claimsEvent}
                            onChange={(val) => {
                              setClaimsEvent(val);
                              setClaimsPage(1);
                            }}
                            options={[
                              { value: "ALL", label: "All Campaigns" },
                              ...events.map((e) => ({
                                value: e.id,
                                label: e.name,
                              })),
                            ]}
                          />
                        </th>
                        <th className="py-2.5 px-3">Claim Code</th>
                        <th className="py-2.5 px-3">Milestone</th>
                        <th className="py-2.5 px-3">
                          <TableColumnFilter
                            title="Status"
                            value={claimsStatus}
                            onChange={(val) => {
                              setClaimsStatus(val);
                              setClaimsPage(1);
                            }}
                            options={CLAIMS_STATUS_OPTIONS}
                          />
                        </th>
                        <th className="py-2.5 px-3.5 text-right">
                          Actions
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {claims.map((claim) => (
                        <tr
                          key={claim.id}
                          className="hover:bg-slate-50/60 transition-colors"
                        >
                          <td className="py-2.5 px-3.5 font-medium text-slate-900">
                            <div className="text-[12px] font-semibold">{claim.customerName}</div>
                            <div className="text-[11px] text-slate-400 font-normal flex items-center gap-1 mt-0.5">
                              <Phone className="w-3 h-3 text-slate-400" />
                              <span>{claim.customerPhone}</span>
                            </div>
                          </td>
                          <td className="py-2.5 px-3 font-medium text-blue-600">
                            <div className="text-[12px] font-semibold">{claim.rewardSummary}</div>
                            {claim.event?.name && (
                              <div className="text-[10px] text-slate-400 font-normal mt-0.5">
                                {claim.event.name}
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-3 font-mono text-[11px]">
                            <span className="bg-blue-50 text-blue-700 border border-blue-200/80 rounded-md px-1.5 py-0.5 font-semibold">
                              {claim.claimCode}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-[11px] text-slate-500 font-medium">
                            Visit #{claim.visitsCompleted}
                          </td>
                          <td className="py-2.5 px-3">
                            {claim.isRedeemed ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-medium bg-slate-100 text-slate-600 border border-slate-200">
                                <CheckCircle2 className="w-3 h-3 text-slate-500" />
                                Redeemed
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-medium bg-amber-50 text-amber-700 border border-amber-200/80">
                                <Award className="w-3 h-3" />
                                Unused Perk
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-3.5 text-right">
                            {!claim.isRedeemed && (
                              <button
                                type="button"
                                onClick={() =>
                                  handleRedeemClaim(
                                    claim.id,
                                    claim.customerName,
                                  )
                                }
                                className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white shadow-2xs transition-colors cursor-pointer"
                              >
                                Apply Discount
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Mobile Cards View */}
              <div className="md:hidden space-y-2">
                {claims.map((claim) => (
                  <div
                    key={claim.id}
                    className="bg-white rounded-xl p-3 space-y-1.5 hover:bg-slate-50/80 transition-colors"
                  >
                    {/* Row 1: Customer Name, Phone & Status Badge */}
                    <div className="flex items-center justify-between gap-2 min-w-0">
                      <div className="flex items-center gap-1.5 min-w-0 truncate">
                        <span className="font-semibold text-slate-900 text-xs sm:text-[13px] truncate">
                          {claim.customerName}
                        </span>
                        <span className="text-slate-300">•</span>
                        <span className="text-[11px] text-slate-400 font-mono truncate">
                          {claim.customerPhone}
                        </span>
                      </div>
                      <div className="shrink-0">
                        {claim.isRedeemed ? (
                          <span className="inline-flex items-center px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-slate-100 text-slate-600 border border-slate-200">
                            Redeemed
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-amber-50 text-amber-700 border border-amber-200/80">
                            Unused Perk
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Row 2: Claim Code & Reward + Detail Button */}
                    <div className="flex items-center justify-between gap-2 pt-0.5 text-xs">
                      <div className="flex items-center gap-1.5 min-w-0 truncate">
                        <span className="font-mono font-bold text-blue-600 bg-blue-50 px-1.5 py-0.2 rounded border border-blue-200/80 text-[10px] shrink-0">
                          {claim.claimCode}
                        </span>
                        <span className="text-[11px] font-medium text-slate-700 truncate">
                          {claim.rewardSummary}
                        </span>
                      </div>

                      <div className="shrink-0">
                        <button
                          type="button"
                          onClick={() => setSelectedClaimDetail(claim)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-lg bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200/80 transition-colors cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5 text-slate-500" />
                          <span>Detail</span>
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {/* Pagination Controls */}
              <div className="bg-white rounded-xl p-4 sm:p-5 border border-slate-200/80 shadow-2xs flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
                <div className="flex items-center gap-4 flex-wrap">
                  <span>
                    Showing{" "}
                    <strong className="text-slate-900">
                      {(claimsMeta.page - 1) * claimsMeta.limit + 1}
                    </strong>{" "}
                    to{" "}
                    <strong className="text-slate-900">
                      {Math.min(
                        claimsMeta.page * claimsMeta.limit,
                        claimsMeta.total,
                      )}
                    </strong>{" "}
                    of{" "}
                    <strong className="text-slate-900">
                      {claimsMeta.total}
                    </strong>{" "}
                    claims
                  </span>

                  <div className="flex items-center gap-2 pl-3 border-l border-slate-200">
                    <span className="text-xs text-slate-500 whitespace-nowrap">Rows per page:</span>
                    <Select
                      value={claimsLimit}
                      onValueChange={(val) => {
                        setClaimsLimit(Number(val));
                        setClaimsPage(1);
                      }}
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
                    onClick={() => setClaimsPage((p) => Math.max(1, p - 1))}
                    disabled={claimsMeta.page <= 1 || claimsLoading}
                    className="p-2 rounded-lg border border-slate-200/80 text-slate-600 hover:bg-slate-50 transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                    aria-label="Previous page"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>

                  {Array.from(
                    { length: claimsMeta.totalPages },
                    (_, i) => i + 1,
                  )
                    .filter((p) => {
                      return (
                        p === 1 ||
                        p === claimsMeta.totalPages ||
                        Math.abs(p - claimsMeta.page) <= 1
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
                            onClick={() => setClaimsPage(p)}
                            className={`min-w-8 h-8 px-2 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                              p === claimsMeta.page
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
                      setClaimsPage((p) =>
                        Math.min(claimsMeta.totalPages, p + 1),
                      )
                    }
                    disabled={
                      claimsMeta.page >= claimsMeta.totalPages || claimsLoading
                    }
                    className="p-2 rounded-lg border border-slate-200/80 text-slate-600 hover:bg-slate-50 transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                    aria-label="Next page"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* CREATE / EDIT EVENT MODAL */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-xl max-w-xl w-full p-6 space-y-5 max-h-[90vh] overflow-y-auto border border-slate-200/80 shadow-xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <span className="text-[11px] font-medium text-slate-400">
                  {editingEventId ? "Modify Campaign" : "New Campaign"}
                </span>
                <h3 className="text-base sm:text-lg font-bold text-slate-900">
                  {editingEventId ? "Edit Check-in Event" : "Create Check-in Event"}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEvent} className="space-y-4">
              <Input
                label="Campaign Name"
                required
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                placeholder="e.g. Loyalty Stamp Card"
              />

              <div className="space-y-1">
                <Input
                  label="Kiosk Welcome Banner Text (Optional)"
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  placeholder="Leave empty to auto-generate from reward title"
                />
                <p className="text-[11px] text-slate-400">
                  Displays at the top of the Kiosk welcome screen. If empty, auto-generates:{" "}
                  <span className="text-blue-600 font-semibold">
                    &quot;{previewBannerText}&quot;
                  </span>
                </p>
              </div>

              {/* Campaign Schedule: Start & End Date */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-semibold text-slate-700 select-none block mb-1">
                    Start Date <span className="text-slate-400 font-normal">(Optional)</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => setIsStartDatePickerOpen(true)}
                    className="w-full flex items-center justify-between px-3.5 py-2 text-sm rounded-lg bg-slate-50 border border-slate-200/80 hover:bg-white hover:border-slate-300 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 font-medium text-slate-900 transition-all cursor-pointer text-left"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <Calendar className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                      <span className={formData.startDate ? "text-slate-900 truncate" : "text-slate-400 truncate"}>
                        {formData.startDate
                          ? (() => {
                              try {
                                const [y, m, d] = formData.startDate.split("-");
                                return `${d}/${m}/${y}`;
                              } catch {
                                return formData.startDate;
                              }
                            })()
                          : "No start date"}
                      </span>
                    </div>
                    <div className="flex items-center gap-1">
                      {formData.startDate && (
                        <span
                          role="button"
                          tabIndex={0}
                          onClick={(e) => {
                            e.stopPropagation();
                            setFormData({ ...formData, startDate: "" });
                          }}
                          className="p-0.5 rounded hover:bg-slate-200 text-slate-400 hover:text-slate-600 transition-colors cursor-pointer"
                          title="Clear date"
                        >
                          <X className="h-3 w-3" />
                        </span>
                      )}
                      <Calendar className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                    </div>
                  </button>
                  <MiniCalendarModal
                    isOpen={isStartDatePickerOpen}
                    onClose={() => setIsStartDatePickerOpen(false)}
                    selectedDate={formData.startDate}
                    onChange={(newDate) => {
                      setFormData({ ...formData, startDate: newDate });
                      setIsStartDatePickerOpen(false);
                    }}
                    title="Select Campaign Start Date"
                  />
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-700 select-none block mb-1">
                    End Date <span className="text-slate-400 font-normal">(Optional)</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => setIsEndDatePickerOpen(true)}
                    className="w-full flex items-center justify-between px-3.5 py-2 text-sm rounded-lg bg-slate-50 border border-slate-200/80 hover:bg-white hover:border-slate-300 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 font-medium text-slate-900 transition-all cursor-pointer text-left"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <Calendar className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                      <span className={formData.endDate ? "text-slate-900 truncate" : "text-slate-400 truncate"}>
                        {formData.endDate
                          ? (() => {
                              try {
                                const [y, m, d] = formData.endDate.split("-");
                                return `${d}/${m}/${y}`;
                              } catch {
                                return formData.endDate;
                              }
                            })()
                          : "No expiration"}
                      </span>
                    </div>
                    <div className="flex items-center gap-1">
                      {formData.endDate && (
                        <span
                          role="button"
                          tabIndex={0}
                          onClick={(e) => {
                            e.stopPropagation();
                            setFormData({ ...formData, endDate: "" });
                          }}
                          className="p-0.5 rounded hover:bg-slate-200 text-slate-400 hover:text-slate-600 transition-colors cursor-pointer"
                          title="Clear date"
                        >
                          <X className="h-3 w-3" />
                        </span>
                      )}
                      <Calendar className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                    </div>
                  </button>
                  <MiniCalendarModal
                    isOpen={isEndDatePickerOpen}
                    onClose={() => setIsEndDatePickerOpen(false)}
                    selectedDate={formData.endDate}
                    minDateStr={formData.startDate || undefined}
                    onChange={(newDate) => {
                      setFormData({ ...formData, endDate: newDate });
                      setIsEndDatePickerOpen(false);
                    }}
                    title="Select Campaign End Date"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Select
                  label="Condition (Trigger)"
                  value={formData.triggerType}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      triggerType: e.target.value as "VISIT_COUNT" | "FIRST_VISIT" | "EVERY_VISIT",
                    })
                  }
                >
                  <option value="VISIT_COUNT">Milestone Visits (e.g. 5 Visits)</option>
                  <option value="FIRST_VISIT">First-Time Customer Welcome</option>
                  <option value="EVERY_VISIT">Every Check-in Instant Perk</option>
                </Select>

                {formData.triggerType === "VISIT_COUNT" && (
                  <Input
                    label="Target Number of Check-ins"
                    type="number"
                    min="1"
                    required
                    value={formData.targetVisits}
                    onChange={(e) =>
                      setFormData({ ...formData, targetVisits: parseInt(e.target.value, 10) || 1 })
                    }
                  />
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Select
                  label="Reward Type"
                  value={formData.rewardType}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      rewardType: e.target.value as "FIXED_AMOUNT" | "PERCENTAGE" | "FREE_ITEM" | "CUSTOM",
                    })
                  }
                >
                  <option value="FIXED_AMOUNT">Fixed Dollar ($ OFF)</option>
                  <option value="PERCENTAGE">Percentage (% OFF)</option>
                  <option value="FREE_ITEM">Free Service / Item</option>
                  <option value="CUSTOM">Custom Experience Perk</option>
                </Select>

                <Input
                  label="Reward Title"
                  required
                  value={formData.rewardTitle}
                  onChange={(e) => setFormData({ ...formData, rewardTitle: e.target.value })}
                  placeholder="e.g. $10 OFF Next Service"
                />
              </div>

              {/* Custom Message Field */}
              <div className="space-y-1">
                <Input
                  label="Custom Announcement Template (Optional)"
                  value={formData.customMessage}
                  onChange={(e) => setFormData({ ...formData, customMessage: e.target.value })}
                  placeholder="Leave empty for auto-generated messages"
                />
                <div className="text-[11px] text-slate-400 flex items-center gap-1.5 flex-wrap pt-0.5">
                  <span>Available placeholders:</span>
                  <span className="font-mono bg-slate-100 px-1 py-0.5 rounded text-[10px]">&#123;name&#125;</span>
                  <span className="font-mono bg-slate-100 px-1 py-0.5 rounded text-[10px]">&#123;current&#125;</span>
                  <span className="font-mono bg-slate-100 px-1 py-0.5 rounded text-[10px]">&#123;target&#125;</span>
                  <span className="font-mono bg-slate-100 px-1 py-0.5 rounded text-[10px]">&#123;remaining&#125;</span>
                  <span className="font-mono bg-slate-100 px-1 py-0.5 rounded text-[10px]">&#123;reward&#125;</span>
                </div>
              </div>

              {/* LIVE KIOSK PREVIEW BOX */}
              <div className="bg-slate-50 rounded-lg p-4 border border-slate-200/80 space-y-2.5">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-blue-600">
                  <Monitor className="w-3.5 h-3.5" />
                  <span>Live Kiosk Display Preview</span>
                </div>
                <div className="space-y-2 text-xs">
                  {/* PREVIEW 1: WELCOME SCREEN BANNER */}
                  <div className="bg-white p-3 rounded-lg border border-slate-200/80 space-y-1.5">
                    <span className="text-[10px] font-semibold text-blue-600 block">
                      1. Welcome Screen Banner (Top of Kiosk):
                    </span>
                    <div className="flex flex-col items-center justify-center gap-1.5 text-center text-blue-600 py-1.5 px-1">
                      <Gift className="w-5 h-5 text-blue-600 mx-auto shrink-0" />
                      <p className="text-xs font-bold text-slate-900 leading-snug max-w-xs text-center">
                        {previewBannerText}
                      </p>
                    </div>
                  </div>

                  {/* PREVIEW 2: IN-PROGRESS / RETURNING SCREEN */}
                  <div className="bg-white p-3 rounded-lg border border-slate-200/80 space-y-1">
                    <span className="text-[10px] font-medium text-slate-400 block">
                      2. Check-in Result (In-Progress / Notice Screen):
                    </span>
                    <p className="text-slate-800 font-medium mt-0.5">{previewProgressText}</p>
                  </div>

                  {/* PREVIEW 3: REWARD UNLOCKED SCREEN */}
                  <div className="bg-white p-3 rounded-lg border border-slate-200/80 space-y-1">
                    <span className="text-[10px] font-medium text-emerald-700 block">
                      3. Check-in Result (Reward Unlocked):
                    </span>
                    <p className="text-emerald-900 font-medium mt-0.5">{previewUnlockedText}</p>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 pt-2">
                <input
                  type="checkbox"
                  id="isActive"
                  checked={formData.isActive}
                  onChange={(e) => setFormData({ ...formData, isActive: e.target.checked })}
                  className="rounded h-4 w-4 text-blue-600 focus:ring-blue-600"
                />
                <label htmlFor="isActive" className="text-xs font-semibold text-slate-900 cursor-pointer">
                  Activate this campaign immediately (runs on kiosk)
                </label>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-3.5 py-2 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 transition-all shadow-2xs disabled:opacity-50 cursor-pointer"
                >
                  {submitting ? "Saving..." : (editingEventId ? "Save Changes" : "Create Campaign")}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Mobile Event Detail Centered Modal */}
      {selectedEventDetail && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="event-detail-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-xs animate-in fade-in duration-200"
          onClick={() => setSelectedEventDetail(null)}
        >
          <div
            className="bg-white rounded-2xl p-5 max-w-sm sm:max-w-md w-full shadow-2xl border border-slate-200/90 overflow-hidden flex flex-col max-h-[85vh] animate-in zoom-in-95 duration-200 my-auto space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                  <Gift className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h3 id="event-detail-modal-title" className="font-semibold text-sm sm:text-base text-slate-900 truncate">
                    {selectedEventDetail.name}
                  </h3>
                  <span className="text-xs text-blue-600 font-semibold block mt-0.5">
                    {selectedEventDetail.rewardTitle}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedEventDetail(null)}
                className="w-7 h-7 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-500 flex items-center justify-center transition-colors cursor-pointer shrink-0"
                aria-label="Close"
              >
                <X size={15} />
              </button>
            </div>

            {/* Modal Body - Details List */}
            <div className="space-y-2.5 text-xs">
              <div className="flex items-center justify-between py-1 border-b border-slate-100/70">
                <span className="text-slate-500">Status:</span>
                {(() => {
                  const status = getEventTimeStatus(selectedEventDetail);
                  if (status === "ACTIVE") {
                    return (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200/80">
                        <Power className="w-2.5 h-2.5 text-emerald-600" />
                        <span>Active</span>
                      </span>
                    );
                  }
                  if (status === "EXPIRED") {
                    return (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold bg-amber-50 text-amber-700 border border-amber-200/80">
                        <Clock className="w-2.5 h-2.5 text-amber-600" />
                        <span>Expired</span>
                      </span>
                    );
                  }
                  if (status === "UPCOMING") {
                    return (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold bg-blue-50 text-blue-700 border border-blue-200/80">
                        <Calendar className="w-2.5 h-2.5 text-blue-600" />
                        <span>Upcoming</span>
                      </span>
                    );
                  }
                  return (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold bg-slate-100 text-slate-600 border border-slate-200">
                      <Power className="w-2.5 h-2.5 text-slate-500" />
                      <span>Paused</span>
                    </span>
                  );
                })()}
              </div>
              <div className="flex items-center justify-between py-1 border-b border-slate-100/70">
                <span className="text-slate-500">Milestone Trigger:</span>
                <span className="font-medium text-slate-800">
                  {selectedEventDetail.triggerType === "VISIT_COUNT" ? `${selectedEventDetail.targetVisits} Visits` : selectedEventDetail.triggerType}
                </span>
              </div>
              <div className="flex items-center justify-between py-1 border-b border-slate-100/70">
                <span className="text-slate-500">Schedule:</span>
                <span className="font-medium text-slate-800">
                  {selectedEventDetail.startDate || selectedEventDetail.endDate ? (
                    `${selectedEventDetail.startDate ? new Date(selectedEventDetail.startDate).toLocaleDateString() : 'Start'} – ${selectedEventDetail.endDate ? new Date(selectedEventDetail.endDate).toLocaleDateString() : 'Ongoing'}`
                  ) : (
                    'Ongoing (No expiry)'
                  )}
                </span>
              </div>
              <div className="flex items-center justify-between py-1 border-b border-slate-100/70">
                <span className="text-slate-500">Rewards Earned:</span>
                <span className="font-semibold text-slate-900">
                  {selectedEventDetail._count?.claims || 0} times
                </span>
              </div>
              {selectedEventDetail.description && (
                <div className="py-1 border-b border-slate-100/70 space-y-1">
                  <span className="text-slate-500 block">Description:</span>
                  <p className="text-slate-700 bg-slate-50 p-2 rounded-lg border border-slate-100">
                    {selectedEventDetail.description}
                  </p>
                </div>
              )}
            </div>

            {/* Modal Actions Footer */}
            <div className="pt-3 border-t border-slate-100 flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const evt = selectedEventDetail;
                  setSelectedEventDetail(null);
                  handleStatusClick(evt);
                }}
                className={`flex-1 py-2 px-3 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                  getEventTimeStatus(selectedEventDetail) === "ACTIVE"
                    ? "bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200"
                    : getEventTimeStatus(selectedEventDetail) === "EXPIRED"
                    ? "bg-amber-50 hover:bg-amber-100 text-amber-700 border-amber-200"
                    : "bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border-emerald-200"
                }`}
              >
                {getEventTimeStatus(selectedEventDetail) === "ACTIVE"
                  ? "Pause Campaign"
                  : getEventTimeStatus(selectedEventDetail) === "EXPIRED"
                  ? "Extend Campaign Date"
                  : "Activate Campaign"}
              </button>
              <button
                type="button"
                onClick={() => {
                  const evt = selectedEventDetail;
                  setSelectedEventDetail(null);
                  handleOpenEditModal(evt);
                }}
                className="py-2 px-3.5 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white shadow-2xs transition-colors inline-flex items-center justify-center gap-1 cursor-pointer"
              >
                <Edit2 className="w-3.5 h-3.5" />
                <span>Edit</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const evt = selectedEventDetail;
                  setSelectedEventDetail(null);
                  handleDeleteEvent(evt.id, evt.name);
                }}
                className="p-2 text-rose-600 hover:bg-rose-50 rounded-lg border border-rose-200 transition-colors shrink-0 cursor-pointer"
                title="Delete"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mobile Claim Detail Centered Modal */}
      {selectedClaimDetail && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="claim-detail-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-xs animate-in fade-in duration-200"
          onClick={() => setSelectedClaimDetail(null)}
        >
          <div
            className="bg-white rounded-2xl p-5 max-w-sm sm:max-w-md w-full shadow-2xl border border-slate-200/90 overflow-hidden flex flex-col max-h-[85vh] animate-in zoom-in-95 duration-200 my-auto space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center shrink-0">
                  <Award className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h3 id="claim-detail-modal-title" className="font-semibold text-sm sm:text-base text-slate-900 truncate">
                    {selectedClaimDetail.customerName}
                  </h3>
                  <div className="flex items-center gap-1 text-xs text-slate-400 mt-0.5">
                    <Phone className="h-3 w-3 text-slate-400" />
                    <span>{selectedClaimDetail.customerPhone}</span>
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedClaimDetail(null)}
                className="w-7 h-7 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-500 flex items-center justify-center transition-colors cursor-pointer shrink-0"
                aria-label="Close"
              >
                <X size={15} />
              </button>
            </div>

            {/* Modal Body - Details List */}
            <div className="space-y-2.5 text-xs">
              <div className="flex items-center justify-between py-1 border-b border-slate-100/70">
                <span className="text-slate-500">Claim Code:</span>
                <span className="font-mono font-bold text-blue-600 bg-blue-50 px-2 py-0.5 rounded-md border border-blue-200 text-xs">
                  {selectedClaimDetail.claimCode}
                </span>
              </div>
              <div className="flex items-center justify-between py-1 border-b border-slate-100/70">
                <span className="text-slate-500">Reward:</span>
                <span className="font-bold text-slate-900 text-xs sm:text-sm text-right">
                  {selectedClaimDetail.rewardSummary}
                </span>
              </div>
              <div className="flex items-center justify-between py-1 border-b border-slate-100/70">
                <span className="text-slate-500">Status:</span>
                {selectedClaimDetail.isRedeemed ? (
                  <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-semibold bg-slate-100 text-slate-600 border border-slate-200">
                    Redeemed
                  </span>
                ) : (
                  <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-semibold bg-amber-50 text-amber-700 border border-amber-200/80">
                    Unused Perk
                  </span>
                )}
              </div>
              {selectedClaimDetail.event?.name && (
                <div className="flex items-center justify-between py-1 border-b border-slate-100/70">
                  <span className="text-slate-500">Campaign:</span>
                  <span className="font-medium text-slate-800 text-right">
                    {selectedClaimDetail.event.name}
                  </span>
                </div>
              )}
              <div className="flex items-center justify-between py-1 border-b border-slate-100/70">
                <span className="text-slate-500">Milestone Trigger:</span>
                <span className="font-medium text-slate-800">
                  Visit #{selectedClaimDetail.visitsCompleted}
                </span>
              </div>
              <div className="flex items-center justify-between py-1">
                <span className="text-slate-500">Earned Date:</span>
                <span className="font-medium text-slate-800">
                  {new Date(selectedClaimDetail.createdAt).toLocaleDateString()}
                </span>
              </div>
            </div>

            {/* Modal Actions Footer */}
            {!selectedClaimDetail.isRedeemed && (
              <div className="pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => {
                    const claim = selectedClaimDetail;
                    setSelectedClaimDetail(null);
                    handleRedeemClaim(claim.id, claim.customerName);
                  }}
                  className="w-full py-2.5 px-3 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white shadow-2xs transition-colors cursor-pointer text-center"
                >
                  Apply Discount at Checkout
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Centered Confirm Modal */}
      <ConfirmModal
        isOpen={confirmDialog.isOpen}
        title={confirmDialog.title}
        message={confirmDialog.message}
        confirmText={confirmDialog.confirmText}
        variant={confirmDialog.variant}
        isLoading={confirmDialog.isLoading}
        onConfirm={confirmDialog.onConfirm || (() => {})}
        onCancel={() => setConfirmDialog((prev) => ({ ...prev, isOpen: false }))}
      />

      {/* Floating Action Button (FAB) Speed Dial for Mobile */}
      <AdminMobileFAB
        actions={mobileActions}
        filters={mobileFilters}
        onResetAllFilters={() => {
          setClaimsStatus("ALL");
          setClaimsEvent("ALL");
          setClaimsPage(1);
        }}
      />
    </div>
  );
}

export default function AdminEventsPage() {
  return (
    <React.Suspense
      fallback={
        <div className="p-8 text-center text-sm font-semibold text-muted">
          Loading events...
        </div>
      }
    >
      <AdminEventsContent />
    </React.Suspense>
  );
}

