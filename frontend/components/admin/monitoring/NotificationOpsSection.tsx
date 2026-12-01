"use client";

import * as React from "react";
import {
  Activity,
  Bell,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Inbox,
  RefreshCw,
  Send,
  ShieldAlert,
  Trash2,
} from "lucide-react";
import { Alert } from "../../ui/Alert";
import { Button } from "../../ui/Button";
import { Select } from "../../ui/Select";
import { notificationOpsApi } from "../../../lib/notifications/ops-api";
import {
  canAcknowledgeDelivery,
  classifyOpsError,
  formatAlertObservedValue,
  formatEventDetailsSummary,
  formatMaskedDeliveryTarget,
  formatNullableCount,
  formatNullableMs,
  formatNullableSeconds,
  formatOpsTimestamp,
  formatRetentionBacklogFlag,
  formatRetentionExecutionStatus,
  getAlertStatusPresentation,
  getDeliveryBadgePresentation,
  getEventSeverityTone,
  getOutboxStatusTone,
  getOverallHealthPresentation,
  getToneBadgeClasses,
  getWorkerDisplayName,
  getWorkerStatusPresentation,
  type ClassifiedOpsError,
} from "../../../lib/notifications/ops-state";
import type {
  DeliveryStatus,
  OperationalEventSeverity,
  OpsAcknowledgeDeliveryResponse,
  OpsDeliveriesResponse,
  OpsDeliveryItem,
  OpsEventsResponse,
  OpsOutboxResponse,
  OpsRetentionResponse,
  OpsSummaryResponse,
  OutboxStatus,
  WorkerHealthSnapshot,
  WorkerName,
} from "../../../lib/notifications/ops-types";
import { AcknowledgeAmbiguousModal } from "./AcknowledgeAmbiguousModal";

type OpsTabId = "overview" | "deliveries" | "outbox" | "retention";

export interface NotificationOpsSectionProps {
  refreshSignal: number;
  onUnauthorized: () => void;
  onForbidden: (message: string) => void;
}

const DEFAULT_PAGE_LIMIT = 20;
const EVENTS_PAGE_SIZE = 15;

export function NotificationOpsSection({
  refreshSignal,
  onUnauthorized,
  onForbidden,
}: NotificationOpsSectionProps) {
  const [activeTab, setActiveTab] = React.useState<OpsTabId>("overview");

  // Overview + Retention + Events state
  const [summary, setSummary] = React.useState<OpsSummaryResponse | null>(null);
  const [summaryError, setSummaryError] =
    React.useState<ClassifiedOpsError | null>(null);
  const [summaryLoading, setSummaryLoading] = React.useState(true);
  const [lastUpdatedIso, setLastUpdatedIso] = React.useState<string | null>(
    null,
  );

  // Push Deliveries state
  const [deliveries, setDeliveries] =
    React.useState<OpsDeliveriesResponse | null>(null);
  const [deliveriesError, setDeliveriesError] =
    React.useState<ClassifiedOpsError | null>(null);
  const [deliveriesLoading, setDeliveriesLoading] = React.useState(false);
  const [deliveryStatusFilter, setDeliveryStatusFilter] =
    React.useState<string>("ALL");
  const [deliveryFailedType, setDeliveryFailedType] =
    React.useState<string>("ALL");
  const [deliveryScopeFilter, setDeliveryScopeFilter] =
    React.useState<string>("ALL");
  const [deliveryEventType, setDeliveryEventType] = React.useState("");
  const [deliverySortOrder, setDeliverySortOrder] = React.useState<
    "desc" | "asc"
  >("desc");
  const [deliveryCursorStack, setDeliveryCursorStack] = React.useState<
    string[]
  >([]);
  const [deliveryCurrentCursor, setDeliveryCurrentCursor] = React.useState<
    string | undefined
  >(undefined);

  // Outbox state
  const [outbox, setOutbox] = React.useState<OpsOutboxResponse | null>(null);
  const [outboxError, setOutboxError] =
    React.useState<ClassifiedOpsError | null>(null);
  const [outboxLoading, setOutboxLoading] = React.useState(false);
  const [outboxStatusFilter, setOutboxStatusFilter] =
    React.useState<string>("ALL");
  const [outboxSpecialFilter, setOutboxSpecialFilter] =
    React.useState<string>("ALL");
  const [outboxEventType, setOutboxEventType] = React.useState("");
  const [outboxSortOrder, setOutboxSortOrder] = React.useState<"desc" | "asc">(
    "desc",
  );
  const [outboxCursorStack, setOutboxCursorStack] = React.useState<string[]>(
    [],
  );
  const [outboxCurrentCursor, setOutboxCurrentCursor] = React.useState<
    string | undefined
  >(undefined);

  // Retention & Events state
  const [retention, setRetention] =
    React.useState<OpsRetentionResponse | null>(null);
  const [retentionError, setRetentionError] =
    React.useState<ClassifiedOpsError | null>(null);
  const [events, setEvents] = React.useState<OpsEventsResponse | null>(null);
  const [eventsError, setEventsError] =
    React.useState<ClassifiedOpsError | null>(null);
  const [retentionLoading, setRetentionLoading] = React.useState(false);
  const [eventWorkerFilter, setEventWorkerFilter] =
    React.useState<string>("ALL");
  const [eventSeverityFilter, setEventSeverityFilter] =
    React.useState<string>("ALL");
  const [eventsPage, setEventsPage] = React.useState<number>(1);

  // Acknowledge modal & banner state
  const [ackTarget, setAckTarget] = React.useState<OpsDeliveryItem | null>(
    null,
  );
  const [ackSuccessMessage, setAckSuccessMessage] = React.useState<
    string | null
  >(null);

  const handleAuthEscalation = React.useCallback(
    (classified: ClassifiedOpsError) => {
      if (classified.kind === "unauthorized") {
        onUnauthorized();
        return true;
      }
      if (classified.kind === "forbidden") {
        onForbidden(classified.message);
        return true;
      }
      return false;
    },
    [onUnauthorized, onForbidden],
  );

  const loadSummary = React.useCallback(async () => {
    try {
      const data = await notificationOpsApi.getSummary();
      setSummary(data);
      setSummaryError(null);
      setLastUpdatedIso(new Date().toISOString());
    } catch (err: unknown) {
      const classified = classifyOpsError(err);
      if (handleAuthEscalation(classified)) return;
      setSummaryError(classified);
    } finally {
      setSummaryLoading(false);
    }
  }, [handleAuthEscalation]);

  const loadDeliveries = React.useCallback(async () => {
    setDeliveriesLoading(true);
    try {
      const data = await notificationOpsApi.listDeliveries({
        cursor: deliveryCurrentCursor,
        limit: DEFAULT_PAGE_LIMIT,
        status:
          deliveryStatusFilter !== "ALL"
            ? (deliveryStatusFilter as DeliveryStatus)
            : undefined,
        failedType:
          deliveryFailedType !== "ALL"
            ? (deliveryFailedType as "STANDARD" | "AMBIGUOUS")
            : undefined,
        ambiguousOnly: deliveryScopeFilter === "AMBIGUOUS_ONLY",
        unacknowledgedAmbiguousOnly:
          deliveryScopeFilter === "UNACKNOWLEDGED_AMBIGUOUS_ONLY",
        eventType: deliveryEventType,
        sortOrder: deliverySortOrder,
      });
      setDeliveries(data);
      setDeliveriesError(null);
    } catch (err: unknown) {
      const classified = classifyOpsError(err);
      if (handleAuthEscalation(classified)) return;
      setDeliveriesError(classified);
    } finally {
      setDeliveriesLoading(false);
    }
  }, [
    deliveryCurrentCursor,
    deliveryStatusFilter,
    deliveryFailedType,
    deliveryScopeFilter,
    deliveryEventType,
    deliverySortOrder,
    handleAuthEscalation,
  ]);

  const loadOutbox = React.useCallback(async () => {
    setOutboxLoading(true);
    try {
      const data = await notificationOpsApi.listOutbox({
        cursor: outboxCurrentCursor,
        limit: DEFAULT_PAGE_LIMIT,
        status:
          outboxStatusFilter !== "ALL"
            ? (outboxStatusFilter as OutboxStatus)
            : undefined,
        retryingOnly: outboxSpecialFilter === "RETRYING_ONLY",
        expiredLeaseOnly: outboxSpecialFilter === "EXPIRED_LEASE_ONLY",
        eventType: outboxEventType,
        sortOrder: outboxSortOrder,
      });
      setOutbox(data);
      setOutboxError(null);
    } catch (err: unknown) {
      const classified = classifyOpsError(err);
      if (handleAuthEscalation(classified)) return;
      setOutboxError(classified);
    } finally {
      setOutboxLoading(false);
    }
  }, [
    outboxCurrentCursor,
    outboxStatusFilter,
    outboxSpecialFilter,
    outboxEventType,
    outboxSortOrder,
    handleAuthEscalation,
  ]);

  const loadRetentionAndEvents = React.useCallback(async () => {
    setRetentionLoading(true);
    const [retRes, evtRes] = await Promise.allSettled([
      notificationOpsApi.getRetention(),
      notificationOpsApi.listEvents({
        limit: 200,
        workerName:
          eventWorkerFilter !== "ALL"
            ? (eventWorkerFilter as WorkerName)
            : undefined,
        severity:
          eventSeverityFilter !== "ALL"
            ? (eventSeverityFilter as OperationalEventSeverity)
            : undefined,
      }),
    ]);

    if (retRes.status === "fulfilled") {
      setRetention(retRes.value);
      setRetentionError(null);
    } else {
      const classified = classifyOpsError(retRes.reason);
      if (handleAuthEscalation(classified)) {
        setRetentionLoading(false);
        return;
      }
      setRetentionError(classified);
    }

    if (evtRes.status === "fulfilled") {
      setEvents(evtRes.value);
      setEventsError(null);
    } else {
      const classified = classifyOpsError(evtRes.reason);
      if (handleAuthEscalation(classified)) {
        setRetentionLoading(false);
        return;
      }
      setEventsError(classified);
    }

    setRetentionLoading(false);
  }, [eventWorkerFilter, eventSeverityFilter, handleAuthEscalation]);

  // Initial load + parent refresh signal synchronization
  React.useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (active) {
        void loadSummary();
      }
    });
    return () => {
      active = false;
    };
  }, [refreshSignal, loadSummary]);

  // Tab, filter, and refresh synchronization
  React.useEffect(() => {
    if (activeTab !== "deliveries") return;
    let active = true;
    void Promise.resolve().then(() => {
      if (active) {
        void loadDeliveries();
      }
    });
    return () => {
      active = false;
    };
  }, [activeTab, refreshSignal, loadDeliveries]);

  React.useEffect(() => {
    if (activeTab !== "outbox") return;
    let active = true;
    void Promise.resolve().then(() => {
      if (active) {
        void loadOutbox();
      }
    });
    return () => {
      active = false;
    };
  }, [activeTab, refreshSignal, loadOutbox]);

  React.useEffect(() => {
    if (activeTab !== "retention") return;
    let active = true;
    void Promise.resolve().then(() => {
      if (active) {
        void loadRetentionAndEvents();
      }
    });
    return () => {
      active = false;
    };
  }, [activeTab, refreshSignal, loadRetentionAndEvents]);

  const healthPresentation = getOverallHealthPresentation(summary, summaryError);
  const ambiguousUnackCount =
    summary?.queues.deliveries.ambiguousUnacknowledged ?? null;

  const allEvents = events?.events ?? [];
  const totalEventPages = Math.max(
    1,
    Math.ceil(allEvents.length / EVENTS_PAGE_SIZE),
  );
  const currentEventsPage = Math.min(eventsPage, totalEventPages);
  const eventPageStart = (currentEventsPage - 1) * EVENTS_PAGE_SIZE;
  const paginatedEvents = allEvents.slice(
    eventPageStart,
    eventPageStart + EVENTS_PAGE_SIZE,
  );

  const handleOpenUnacknowledgedAmbiguous = () => {
    setDeliveryStatusFilter("ALL");
    setDeliveryFailedType("ALL");
    setDeliveryScopeFilter("UNACKNOWLEDGED_AMBIGUOUS_ONLY");
    setDeliveryEventType("");
    setDeliveryCursorStack([]);
    setDeliveryCurrentCursor(undefined);
    setActiveTab("deliveries");
  };

  const handleAcknowledged = async (result: OpsAcknowledgeDeliveryResponse) => {
    setAckTarget(null);
    setAckSuccessMessage(
      `Delivery ${result.id.slice(0, 8)}... acknowledged as reviewed (${result.outcome}). No duplicate notification was sent.`,
    );
    await Promise.all([loadDeliveries(), loadSummary()]);
  };

  const handleAckConflict = async () => {
    await Promise.all([loadDeliveries(), loadSummary()]);
  };

  const renderWorkerCard = (worker: WorkerHealthSnapshot | null | undefined) => {
    const pres = getWorkerStatusPresentation(worker);
    const workerLabel = worker ? getWorkerDisplayName(worker.workerName) : "Worker";

    return (
      <div
        key={worker?.workerName ?? workerLabel}
        className="rounded-xl border border-slate-200/80 bg-slate-50/40 p-4 flex flex-col justify-between gap-3"
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <h4 className="text-xs sm:text-sm font-semibold text-slate-900">
              {workerLabel}
            </h4>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {worker
                ? `${worker.enabled ? "Enabled" : "Disabled"} • ${worker.running ? "Active" : "Idle / Inactive"}`
                : "Telemetry unavailable"}
            </p>
          </div>
          <span
            className={`px-2 py-0.5 rounded-md border text-[11px] font-semibold shrink-0 ${getToneBadgeClasses(
              pres.tone,
            )}`}
          >
            {pres.label}
          </span>
        </div>

        {pres.note && (
          <div className="text-[11px] text-slate-600 bg-white border border-slate-200/70 rounded-lg px-2.5 py-1.5">
            {pres.note}
          </div>
        )}

        <div className="space-y-1.5 text-xs">
          <div className="flex justify-between gap-2">
            <span className="text-slate-500">Last Poll</span>
            <span className="font-medium text-slate-800 text-right">
              {formatOpsTimestamp(worker?.lastPollAt)}
            </span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-slate-500">Last Success</span>
            <span className="font-medium text-slate-800 text-right">
              {formatOpsTimestamp(worker?.lastSuccessAt)}
            </span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-slate-500">Consecutive Failures</span>
            <span
              className={`font-semibold ${
                worker && worker.consecutiveFailures > 0
                  ? "text-rose-700"
                  : "text-slate-800"
              }`}
            >
              {worker ? worker.consecutiveFailures : "Not available"}
            </span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-slate-500">Last Duration</span>
            <span className="font-medium text-slate-800">
              {formatNullableMs(worker?.lastDurationMs)}
            </span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-slate-500">Current Backlog</span>
            <span className="font-medium text-slate-800">
              {formatNullableCount(worker?.currentBacklog)}
            </span>
          </div>
          {(worker?.lastErrorCategory || worker?.lastErrorCode) && (
            <div className="pt-1.5 mt-1 border-t border-slate-200/80 text-[11px] text-rose-700">
              Last Error:{" "}
              <span className="font-mono font-semibold">
                {worker.lastErrorCategory || "UNKNOWN"}
                {worker.lastErrorCode ? ` (${worker.lastErrorCode})` : ""}
              </span>
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <section
      aria-label="Notification System Operations"
      className="bg-white rounded-xl p-4 sm:p-5 border border-slate-200/80 shadow-2xs space-y-4"
    >
      {/* Header + Overall Health vs Telemetry Status */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 pb-3.5 border-b border-slate-100">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
            <Bell className="w-4 h-4 stroke-[1.8]" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm sm:text-base font-bold text-slate-900">
                Notification Pipeline Operations
              </h2>
              <span
                className={`px-2 py-0.5 rounded-md border text-[11px] font-semibold ${getToneBadgeClasses(
                  healthPresentation.tone,
                )}`}
              >
                Overall: {healthPresentation.label}
              </span>
              <span
                className={`px-2 py-0.5 rounded-md border text-[11px] font-medium ${getToneBadgeClasses(
                  healthPresentation.telemetryTone,
                )}`}
              >
                {healthPresentation.telemetryLabel}
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              {healthPresentation.description}
              {lastUpdatedIso
                ? ` • Last synced: ${formatOpsTimestamp(lastUpdatedIso)}`
                : ""}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {typeof ambiguousUnackCount === "number" && ambiguousUnackCount > 0 && (
            <Button
              type="button"
              variant="danger"
              size="sm"
              onClick={handleOpenUnacknowledgedAmbiguous}
            >
              <ShieldAlert className="w-3.5 h-3.5 mr-1.5 stroke-[1.8]" />
              Review Ambiguous ({ambiguousUnackCount})
            </Button>
          )}
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => {
              void loadSummary();
              if (activeTab === "deliveries") void loadDeliveries();
              if (activeTab === "outbox") void loadOutbox();
              if (activeTab === "retention") void loadRetentionAndEvents();
            }}
          >
            <RefreshCw className="w-3.5 h-3.5 mr-1.5 stroke-[1.8]" />
            Refresh Ops
          </Button>
        </div>
      </div>

      {/* Global Summary Error / Stale Banner */}
      {summaryError && (
        <Alert
          type={summaryError.kind === "rate_limited" ? "warning" : "error"}
          title="Notification Telemetry Unavailable"
          message={summaryError.message}
        />
      )}

      {ackSuccessMessage && (
        <Alert
          type="success"
          title="Ambiguous Delivery Acknowledged"
          message={ackSuccessMessage}
          onClose={() => setAckSuccessMessage(null)}
        />
      )}

      {/* Navigation Tabs */}
      <div
        role="tablist"
        aria-label="Notification operational sections"
        className="flex flex-wrap items-center gap-1.5 border-b border-slate-100 pb-3"
      >
        {(
          [
            {
              id: "overview",
              label: "Overview & Alerts",
              icon: Activity,
              badge:
                summary &&
                summary.alertCounts.critical + summary.alertCounts.warning > 0
                  ? summary.alertCounts.critical + summary.alertCounts.warning
                  : null,
            },
            {
              id: "deliveries",
              label: "Push Deliveries",
              icon: Send,
              badge:
                typeof ambiguousUnackCount === "number" &&
                ambiguousUnackCount > 0
                  ? ambiguousUnackCount
                  : null,
            },
            {
              id: "outbox",
              label: "Outbox Queue",
              icon: Inbox,
              badge: null,
            },
            {
              id: "retention",
              label: "Retention & Events",
              icon: Trash2,
              badge: null,
            },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer border ${
                isActive
                  ? "bg-slate-900 text-white border-slate-900"
                  : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
              }`}
            >
              <Icon className="w-3.5 h-3.5 stroke-[1.8]" />
              <span>{tab.label}</span>
              {tab.badge !== null && (
                <span
                  className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                    isActive
                      ? "bg-white/20 text-white"
                      : "bg-rose-100 text-rose-700"
                  }`}
                >
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* TAB 1: OVERVIEW & ALERTS */}
      {activeTab === "overview" && (
        <div className="space-y-5">
          {summaryLoading && !summary ? (
            <div className="py-8 text-center text-xs text-slate-500">
              Loading notification operational telemetry...
            </div>
          ) : !summary ? (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600">
              Overview status is currently <strong>UNKNOWN</strong> because the summary endpoint did not return telemetry.
            </div>
          ) : (
            <>
              {/* Queue & Channel Overview */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                {/* Outbox Queue Card */}
                <div className="rounded-xl border border-slate-200/80 p-4 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-semibold text-slate-900 uppercase tracking-wider">
                      Outbox Queue
                    </h3>
                    <span className="text-[11px] font-medium text-slate-500">
                      Oldest: {formatNullableSeconds(summary.queues.outbox.oldestPendingAgeSeconds)}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="rounded-lg bg-slate-50 p-2">
                      <span className="text-slate-500 block text-[11px]">Pending</span>
                      <strong className="text-slate-900 font-semibold">
                        {formatNullableCount(summary.queues.outbox.counts?.PENDING)}
                      </strong>
                    </div>
                    <div className="rounded-lg bg-slate-50 p-2">
                      <span className="text-slate-500 block text-[11px]">Claimed</span>
                      <strong className="text-slate-900 font-semibold">
                        {formatNullableCount(summary.queues.outbox.counts?.CLAIMED)}
                      </strong>
                    </div>
                    <div className="rounded-lg bg-slate-50 p-2">
                      <span className="text-slate-500 block text-[11px]">Retrying</span>
                      <strong className="text-slate-900 font-semibold">
                        {formatNullableCount(summary.queues.outbox.retryingPending)}
                      </strong>
                    </div>
                    <div className="rounded-lg bg-slate-50 p-2">
                      <span className="text-slate-500 block text-[11px]">Failed</span>
                      <strong
                        className={`font-semibold ${
                          (summary.queues.outbox.counts?.FAILED ?? 0) > 0
                            ? "text-rose-700"
                            : "text-slate-900"
                        }`}
                      >
                        {formatNullableCount(summary.queues.outbox.counts?.FAILED)}
                      </strong>
                    </div>
                  </div>
                  <div className="flex justify-between text-[11px] text-slate-500 pt-1 border-t border-slate-100">
                    <span>Expired Leases</span>
                    <strong className="text-slate-800">
                      {formatNullableCount(summary.queues.outbox.expiredClaimedLeases)}
                    </strong>
                  </div>
                </div>

                {/* Push Delivery Queue Card */}
                <div className="rounded-xl border border-slate-200/80 p-4 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-semibold text-slate-900 uppercase tracking-wider">
                      Push Deliveries
                    </h3>
                    <span className="text-[11px] font-medium text-slate-500">
                      Failed (1h): {formatNullableCount(summary.queues.deliveries.failedLast1h)}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="rounded-lg bg-slate-50 p-2">
                      <span className="text-slate-500 block text-[11px]">Pending / Claimed</span>
                      <strong className="text-slate-900 font-semibold">
                        {summary.queues.deliveries.counts
                          ? `${summary.queues.deliveries.counts.PENDING} / ${summary.queues.deliveries.counts.CLAIMED}`
                          : "Not available"}
                      </strong>
                    </div>
                    <div className="rounded-lg bg-slate-50 p-2">
                      <span className="text-slate-500 block text-[11px]">Retry</span>
                      <strong className="text-slate-900 font-semibold">
                        {formatNullableCount(summary.queues.deliveries.counts?.RETRY)}
                      </strong>
                    </div>
                    <div className="rounded-lg bg-slate-50 p-2">
                      <span className="text-slate-500 block text-[11px]">Failed Total</span>
                      <strong className="text-slate-900 font-semibold">
                        {formatNullableCount(summary.queues.deliveries.counts?.FAILED)}
                      </strong>
                    </div>
                    <div className="rounded-lg bg-slate-50 p-2">
                      <span className="text-slate-500 block text-[11px]">Ambiguous (Unack)</span>
                      <strong
                        className={`font-semibold ${
                          (summary.queues.deliveries.ambiguousUnacknowledged ?? 0) > 0
                            ? "text-rose-700"
                            : "text-slate-900"
                        }`}
                      >
                        {formatNullableCount(
                          summary.queues.deliveries.ambiguousUnacknowledged,
                        )}
                      </strong>
                    </div>
                  </div>
                  <div className="flex justify-between text-[11px] text-slate-500 pt-1 border-t border-slate-100">
                    <span>Accepted / Expired Leases</span>
                    <strong className="text-slate-800">
                      {formatNullableCount(summary.queues.deliveries.counts?.ACCEPTED)} /{" "}
                      {formatNullableCount(summary.queues.deliveries.expiredClaimedLeases)}
                    </strong>
                  </div>
                </div>

                {/* Channels & Subscriptions Card */}
                <div className="rounded-xl border border-slate-200/80 p-4 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-semibold text-slate-900 uppercase tracking-wider">
                      Subscriptions & Config
                    </h3>
                    <span className="text-[11px] font-medium text-slate-500">
                      SMTP: {summary.smtp.configured ? "Configured" : "Not configured"}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-xs">
                    <div className="rounded-lg bg-slate-50 p-2">
                      <span className="text-slate-500 block text-[11px]">Active</span>
                      <strong className="text-slate-900 font-semibold">
                        {formatNullableCount(summary.subscriptions?.ACTIVE)}
                      </strong>
                    </div>
                    <div className="rounded-lg bg-slate-50 p-2">
                      <span className="text-slate-500 block text-[11px]">Revoked</span>
                      <strong className="text-slate-900 font-semibold">
                        {formatNullableCount(summary.subscriptions?.REVOKED)}
                      </strong>
                    </div>
                    <div className="rounded-lg bg-slate-50 p-2">
                      <span className="text-slate-500 block text-[11px]">Expired</span>
                      <strong className="text-slate-900 font-semibold">
                        {formatNullableCount(summary.subscriptions?.EXPIRED)}
                      </strong>
                    </div>
                  </div>
                  <div className="space-y-1 text-[11px] text-slate-600 pt-1 border-t border-slate-100">
                    <div className="flex justify-between">
                      <span>Web Push VAPID</span>
                      <strong className="text-slate-800">
                        {summary.vapid.configured ? "Configured" : "Not configured"}
                      </strong>
                    </div>
                    <div className="flex justify-between">
                      <span>VAPID Auth Errors (1h / Consec.)</span>
                      <strong
                        className={
                          summary.vapid.recentAuthFailureActive
                            ? "text-rose-700"
                            : "text-slate-800"
                        }
                      >
                        {formatNullableCount(summary.vapid.authErrors1h)} /{" "}
                        {formatNullableCount(summary.vapid.consecutiveAuthErrors)}
                      </strong>
                    </div>
                  </div>
                </div>
              </div>

              {/* Workers Health */}
              <div className="space-y-2.5">
                <h3 className="text-xs font-semibold text-slate-900 uppercase tracking-wider">
                  Worker Health
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                  {renderWorkerCard(summary.workers.outbox)}
                  {renderWorkerCard(summary.workers.push)}
                  {renderWorkerCard(summary.workers.retention)}
                </div>
              </div>

              {/* Backend-Evaluated Alerts */}
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold text-slate-900 uppercase tracking-wider">
                    Operational Alert Rules ({summary.alerts.length})
                  </h3>
                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-600">
                    <span>Critical: <strong>{summary.alertCounts.critical}</strong></span>
                    <span>•</span>
                    <span>Warning: <strong>{summary.alertCounts.warning}</strong></span>
                    <span>•</span>
                    <span>Unknown: <strong>{summary.alertCounts.unknown}</strong></span>
                    <span>•</span>
                    <span>Disabled/Unconf: <strong>{summary.alertCounts.disabled + summary.alertCounts.notConfigured}</strong></span>
                    <span>•</span>
                    <span>Healthy: <strong>{summary.alertCounts.healthy}</strong></span>
                  </div>
                </div>

                <div className="divide-y divide-slate-100 border border-slate-200/80 rounded-xl overflow-hidden">
                  {summary.alerts.map((alert) => {
                    const badge = getAlertStatusPresentation(alert);
                    return (
                      <div
                        key={alert.code}
                        className="p-3 sm:px-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 bg-white"
                      >
                        <div className="space-y-0.5 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`px-2 py-0.5 rounded border text-[10px] font-bold ${getToneBadgeClasses(
                                badge.tone,
                              )}`}
                            >
                              {badge.label}
                            </span>
                            <span className="text-xs font-semibold text-slate-900">
                              {alert.metricName}
                            </span>
                            <span className="text-[11px] font-mono text-slate-400">
                              {alert.code}
                            </span>
                          </div>
                          <p className="text-xs text-slate-600">
                            {alert.message}
                          </p>
                          {alert.triggeredAt && (
                            <p className="text-[11px] text-slate-400">
                              Triggered: {formatOpsTimestamp(alert.triggeredAt)}
                            </p>
                          )}
                        </div>
                        <div className="text-left sm:text-right shrink-0 text-xs">
                          <div className="font-semibold text-slate-800">
                            Observed: {formatAlertObservedValue(alert)}
                          </div>
                          {(alert.warningThreshold !== null ||
                            alert.criticalThreshold !== null) && (
                            <div className="text-[11px] text-slate-500">
                              Warn: {alert.warningThreshold ?? "—"} • Crit:{" "}
                              {alert.criticalThreshold ?? "—"}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* TAB 2: PUSH DELIVERIES & AMBIGUOUS ACKNOWLEDGEMENT */}
      {activeTab === "deliveries" && (
        <div className="space-y-4">
          {deliveriesError && (
            <Alert
              type={deliveriesError.kind === "rate_limited" ? "warning" : "error"}
              title="Failed to Load Push Deliveries"
              message={deliveriesError.message}
            />
          )}

          {/* Filter Bar */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 bg-slate-50/70 p-3 rounded-xl border border-slate-200/70">
            <Select
              label="Status"
              value={deliveryStatusFilter}
              onValueChange={(val) => {
                setDeliveryStatusFilter(val);
                setDeliveryCursorStack([]);
                setDeliveryCurrentCursor(undefined);
              }}
              options={[
                { value: "ALL", label: "All Statuses" },
                { value: "FAILED", label: "FAILED" },
                { value: "RETRY", label: "RETRY" },
                { value: "PENDING", label: "PENDING" },
                { value: "CLAIMED", label: "CLAIMED" },
                { value: "ACCEPTED", label: "ACCEPTED" },
                { value: "EXPIRED", label: "EXPIRED" },
                { value: "CANCELLED", label: "CANCELLED" },
              ]}
            />
            <Select
              label="Failure Type"
              value={deliveryFailedType}
              onValueChange={(val) => {
                setDeliveryFailedType(val);
                setDeliveryCursorStack([]);
                setDeliveryCurrentCursor(undefined);
              }}
              options={[
                { value: "ALL", label: "All Failure Types" },
                { value: "AMBIGUOUS", label: "Ambiguous Delivery" },
                { value: "STANDARD", label: "Standard Failed" },
              ]}
            />
            <Select
              label="Review Scope"
              value={deliveryScopeFilter}
              onValueChange={(val) => {
                setDeliveryScopeFilter(val);
                setDeliveryCursorStack([]);
                setDeliveryCurrentCursor(undefined);
              }}
              options={[
                { value: "ALL", label: "All Deliveries" },
                {
                  value: "UNACKNOWLEDGED_AMBIGUOUS_ONLY",
                  label: "Unacknowledged Ambiguous",
                },
                { value: "AMBIGUOUS_ONLY", label: "All Ambiguous" },
              ]}
            />
            <Select
              label="Sort Order"
              value={deliverySortOrder}
              onValueChange={(val) => {
                setDeliverySortOrder(val === "asc" ? "asc" : "desc");
                setDeliveryCursorStack([]);
                setDeliveryCurrentCursor(undefined);
              }}
              options={[
                { value: "desc", label: "Newest First" },
                { value: "asc", label: "Oldest First" },
              ]}
            />
            <div className="space-y-1">
              <label
                htmlFor="ops-delivery-event-type"
                className="block text-xs font-semibold text-slate-700"
              >
                Event Type
              </label>
              <input
                id="ops-delivery-event-type"
                type="text"
                value={deliveryEventType}
                onChange={(e) => {
                  setDeliveryEventType(e.target.value);
                  setDeliveryCursorStack([]);
                  setDeliveryCurrentCursor(undefined);
                }}
                placeholder="e.g. APPOINTMENT_CREATED"
                className="w-full h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-blue-500"
              />
            </div>
          </div>

          {deliveries?.summary?.counts && (
            <div className="flex flex-wrap gap-2 text-[11px] text-slate-600">
              <span className="px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200">
                Accepted: <strong>{deliveries.summary.counts.ACCEPTED}</strong>
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200">
                Retry: <strong>{deliveries.summary.counts.RETRY}</strong>
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200">
                Standard Failed:{" "}
                <strong>{deliveries.summary.counts.standardFailed}</strong>
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-rose-50 border border-rose-200 text-rose-800">
                Ambiguous Unacknowledged:{" "}
                <strong>{deliveries.summary.counts.ambiguousUnacknowledged}</strong>
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200">
                Ambiguous Total:{" "}
                <strong>{deliveries.summary.counts.ambiguousFailed}</strong>
              </span>
            </div>
          )}

          {deliveriesLoading && !deliveries ? (
            <div className="py-8 text-center text-xs text-slate-500">
              Loading push delivery records...
            </div>
          ) : deliveries && deliveries.items.length === 0 ? (
            <div className="py-8 text-center rounded-xl border border-dashed border-slate-200 text-xs text-slate-500">
              No push delivery records match the selected filters.
            </div>
          ) : deliveries ? (
            <>
              <div className="overflow-x-auto border border-slate-200/80 rounded-xl">
                <table className="min-w-full divide-y divide-slate-200 text-xs">
                  <thead className="bg-slate-50 text-slate-600 font-semibold">
                    <tr>
                      <th className="px-3 py-2.5 text-left">Classification</th>
                      <th className="px-3 py-2.5 text-left">Event & Role</th>
                      <th className="px-3 py-2.5 text-left">Masked Target</th>
                      <th className="px-3 py-2.5 text-left">Attempts & Time</th>
                      <th className="px-3 py-2.5 text-left">Error Summary</th>
                      <th className="px-3 py-2.5 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {deliveries.items.map((item) => {
                      const badge = getDeliveryBadgePresentation(item);
                      const ackEligible = canAcknowledgeDelivery(item);
                      return (
                        <tr key={item.id} className="align-top">
                          <td className="px-3 py-2.5 whitespace-nowrap">
                            <span
                              className={`inline-block px-2 py-0.5 rounded border text-[10px] font-bold ${getToneBadgeClasses(
                                badge.tone,
                              )}`}
                            >
                              {badge.label}
                            </span>
                            {item.leaseExpired && (
                              <span className="block mt-1 text-[10px] font-semibold text-amber-700">
                                Lease Expired
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="font-semibold text-slate-900">
                              {item.eventType}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {item.category} • Role: {item.recipientRole || "Unknown"}
                            </div>
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="font-mono text-[11px] text-slate-800">
                              {formatMaskedDeliveryTarget(item)}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {item.deviceLabel || "Unnamed device"}
                              {item.subscriptionStatus
                                ? ` (${item.subscriptionStatus})`
                                : ""}
                            </div>
                          </td>
                          <td className="px-3 py-2.5 whitespace-nowrap">
                            <div className="font-medium text-slate-800">
                              {item.attemptCount}/{item.maxAttempts}
                              {item.responseStatusCode
                                ? ` • HTTP ${item.responseStatusCode}`
                                : ""}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {formatOpsTimestamp(
                                item.lastAttemptAt ?? item.createdAt,
                              )}
                            </div>
                          </td>
                          <td className="px-3 py-2.5 max-w-xs">
                            {item.errorCategory || item.sanitizedError ? (
                              <div className="text-[11px] text-slate-700">
                                <span className="font-semibold text-slate-900">
                                  {item.errorCategory || "ERROR"}
                                </span>
                                {item.sanitizedError
                                  ? `: ${item.sanitizedError}`
                                  : ""}
                              </div>
                            ) : (
                              <span className="text-[11px] text-slate-400">—</span>
                            )}
                          </td>
                          <td className="px-3 py-2.5 text-right whitespace-nowrap">
                            {ackEligible ? (
                              <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                onClick={() => setAckTarget(item)}
                              >
                                Acknowledge Review
                              </Button>
                            ) : item.isAmbiguous && item.isAcknowledged ? (
                              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600">
                                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 stroke-[1.8]" />
                                Reviewed
                              </span>
                            ) : (
                              <span className="text-[11px] text-slate-400">
                                Read-only
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Cursor Pagination */}
              <div className="flex items-center justify-between pt-1">
                <span className="text-[11px] text-slate-500">
                  Showing {deliveries.items.length} record(s) • Page{" "}
                  {deliveryCursorStack.length + 1}
                </span>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={
                      deliveryCursorStack.length === 0 || deliveriesLoading
                    }
                    onClick={() => {
                      const prev = [...deliveryCursorStack];
                      const prevCursor = prev.pop();
                      setDeliveryCursorStack(prev);
                      setDeliveryCurrentCursor(
                        prev.length === 0 ? undefined : prevCursor,
                      );
                    }}
                  >
                    <ChevronLeft className="w-3.5 h-3.5 mr-1" />
                    Previous
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={
                      !deliveries.pagination.hasMore ||
                      !deliveries.pagination.nextCursor ||
                      deliveriesLoading
                    }
                    onClick={() => {
                      const next = deliveries.pagination.nextCursor;
                      if (!next) return;
                      setDeliveryCursorStack((prev) => [
                        ...prev,
                        deliveryCurrentCursor ?? "__FIRST__",
                      ]);
                      setDeliveryCurrentCursor(next);
                    }}
                  >
                    Next
                    <ChevronRight className="w-3.5 h-3.5 ml-1" />
                  </Button>
                </div>
              </div>
            </>
          ) : null}
        </div>
      )}

      {/* TAB 3: OUTBOX QUEUE */}
      {activeTab === "outbox" && (
        <div className="space-y-4">
          {outboxError && (
            <Alert
              type={outboxError.kind === "rate_limited" ? "warning" : "error"}
              title="Failed to Load Outbox Queue"
              message={outboxError.message}
            />
          )}

          {/* Filter Bar */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 bg-slate-50/70 p-3 rounded-xl border border-slate-200/70">
            <Select
              label="Status"
              value={outboxStatusFilter}
              onValueChange={(val) => {
                setOutboxStatusFilter(val);
                setOutboxCursorStack([]);
                setOutboxCurrentCursor(undefined);
              }}
              options={[
                { value: "ALL", label: "All Statuses" },
                { value: "PENDING", label: "PENDING" },
                { value: "CLAIMED", label: "CLAIMED" },
                { value: "PROCESSED", label: "PROCESSED" },
                { value: "FAILED", label: "FAILED" },
              ]}
            />
            <Select
              label="Condition Filter"
              value={outboxSpecialFilter}
              onValueChange={(val) => {
                setOutboxSpecialFilter(val);
                setOutboxCursorStack([]);
                setOutboxCurrentCursor(undefined);
              }}
              options={[
                { value: "ALL", label: "All Records" },
                { value: "RETRYING_ONLY", label: "Retrying Pending Only" },
                {
                  value: "EXPIRED_LEASE_ONLY",
                  label: "Expired Claimed Leases Only",
                },
              ]}
            />
            <Select
              label="Sort Order"
              value={outboxSortOrder}
              onValueChange={(val) => {
                setOutboxSortOrder(val === "asc" ? "asc" : "desc");
                setOutboxCursorStack([]);
                setOutboxCurrentCursor(undefined);
              }}
              options={[
                { value: "desc", label: "Newest First" },
                { value: "asc", label: "Oldest First" },
              ]}
            />
            <div className="space-y-1">
              <label
                htmlFor="ops-outbox-event-type"
                className="block text-xs font-semibold text-slate-700"
              >
                Event Type
              </label>
              <input
                id="ops-outbox-event-type"
                type="text"
                value={outboxEventType}
                onChange={(e) => {
                  setOutboxEventType(e.target.value);
                  setOutboxCursorStack([]);
                  setOutboxCurrentCursor(undefined);
                }}
                placeholder="e.g. SECURITY_ACCOUNT_LOCKED"
                className="w-full h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-blue-500"
              />
            </div>
          </div>

          {outbox?.summary && (
            <div className="flex flex-wrap gap-2 text-[11px] text-slate-600">
              <span className="px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200">
                Pending: <strong>{outbox.summary.counts.PENDING}</strong>
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200">
                Claimed: <strong>{outbox.summary.counts.CLAIMED}</strong>
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200">
                Processed: <strong>{outbox.summary.counts.PROCESSED}</strong>
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200">
                Failed: <strong>{outbox.summary.counts.FAILED}</strong>
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200">
                Expired Leases:{" "}
                <strong>{outbox.summary.counts.expiredClaimedLeases}</strong>
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200">
                Oldest Pending Age:{" "}
                <strong>
                  {formatNullableSeconds(outbox.summary.oldestPendingAgeSeconds)}
                </strong>
              </span>
            </div>
          )}

          {outboxLoading && !outbox ? (
            <div className="py-8 text-center text-xs text-slate-500">
              Loading outbox records...
            </div>
          ) : outbox && outbox.items.length === 0 ? (
            <div className="py-8 text-center rounded-xl border border-dashed border-slate-200 text-xs text-slate-500">
              No outbox records match the selected filters.
            </div>
          ) : outbox ? (
            <>
              <div className="overflow-x-auto border border-slate-200/80 rounded-xl">
                <table className="min-w-full divide-y divide-slate-200 text-xs">
                  <thead className="bg-slate-50 text-slate-600 font-semibold">
                    <tr>
                      <th className="px-3 py-2.5 text-left">Status</th>
                      <th className="px-3 py-2.5 text-left">Event</th>
                      <th className="px-3 py-2.5 text-left">Retries</th>
                      <th className="px-3 py-2.5 text-left">Created / Finalized</th>
                      <th className="px-3 py-2.5 text-left">Error Summary</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {outbox.items.map((item) => (
                      <tr key={item.id} className="align-top">
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          <span
                            className={`inline-block px-2 py-0.5 rounded border text-[10px] font-bold ${getToneBadgeClasses(
                              getOutboxStatusTone(item.status),
                            )}`}
                          >
                            {item.status}
                          </span>
                          {item.leaseExpired && (
                            <span className="block mt-1 text-[10px] font-semibold text-amber-700">
                              Lease Expired
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="font-semibold text-slate-900">
                            {item.eventType}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            Category: {item.category}
                          </div>
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          {item.retryCount}/{item.maxRetries}
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          <div className="text-slate-800">
                            Created: {formatOpsTimestamp(item.createdAt)}
                          </div>
                          {(item.processedAt || item.failedAt) && (
                            <div className="text-[11px] text-slate-500">
                              {item.failedAt
                                ? `Failed: ${formatOpsTimestamp(item.failedAt)}`
                                : `Processed: ${formatOpsTimestamp(
                                    item.processedAt,
                                  )}`}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2.5 max-w-sm">
                          {item.errorCategory || item.sanitizedError ? (
                            <div className="text-[11px] text-slate-700">
                              <span className="font-semibold text-slate-900">
                                {item.errorCategory || "ERROR"}
                              </span>
                              {item.sanitizedError
                                ? `: ${item.sanitizedError}`
                                : ""}
                            </div>
                          ) : (
                            <span className="text-[11px] text-slate-400">—</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex items-center justify-between pt-1">
                <span className="text-[11px] text-slate-500">
                  Showing {outbox.items.length} record(s) • Page{" "}
                  {outboxCursorStack.length + 1}
                </span>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={outboxCursorStack.length === 0 || outboxLoading}
                    onClick={() => {
                      const prev = [...outboxCursorStack];
                      const prevCursor = prev.pop();
                      setOutboxCursorStack(prev);
                      setOutboxCurrentCursor(
                        prev.length === 0 ? undefined : prevCursor,
                      );
                    }}
                  >
                    <ChevronLeft className="w-3.5 h-3.5 mr-1" />
                    Previous
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={
                      !outbox.pagination.hasMore ||
                      !outbox.pagination.nextCursor ||
                      outboxLoading
                    }
                    onClick={() => {
                      const next = outbox.pagination.nextCursor;
                      if (!next) return;
                      setOutboxCursorStack((prev) => [
                        ...prev,
                        outboxCurrentCursor ?? "__FIRST__",
                      ]);
                      setOutboxCurrentCursor(next);
                    }}
                  >
                    Next
                    <ChevronRight className="w-3.5 h-3.5 ml-1" />
                  </Button>
                </div>
              </div>
            </>
          ) : null}
        </div>
      )}

      {/* TAB 4: RETENTION & IN-MEMORY EVENTS */}
      {activeTab === "retention" && (
        <div className="space-y-5">
          {retentionLoading && !retention && !events ? (
            <div className="py-8 text-center text-xs text-slate-500">
              Loading retention schedule and operational event stream...
            </div>
          ) : null}

          {/* Retention Status Card (NO manual trigger button) */}
          {retentionError ? (
            <Alert
              type={retentionError.kind === "rate_limited" ? "warning" : "error"}
              title="Retention Telemetry Unavailable"
              message={retentionError.message}
            />
          ) : retention ? (
            <div className="rounded-xl border border-slate-200/80 p-4 space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
                <div>
                  <h3 className="text-xs sm:text-sm font-semibold text-slate-900">
                    Notification Retention Policy & Schedule
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Automatic daily window: {retention.scheduleTime} ({retention.timezone})
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`px-2 py-0.5 rounded border text-[11px] font-semibold ${getToneBadgeClasses(
                      retention.enabled ? "healthy" : "disabled",
                    )}`}
                  >
                    {retention.enabled ? "RETENTION ENABLED" : "DISABLED"}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded border text-[11px] font-semibold ${getToneBadgeClasses(
                      formatRetentionExecutionStatus(
                        retention.execution?.lastExecutionStatus,
                      ).tone,
                    )}`}
                  >
                    {
                      formatRetentionExecutionStatus(
                        retention.execution?.lastExecutionStatus,
                      ).label
                    }
                  </span>
                </div>
              </div>

              {!retention.enabled && (
                <Alert
                  type="info"
                  title="Retention Cleanup Disabled"
                  message="Production retention cleanup is disabled by policy configuration. Disabled state is reported separately from empty queue backlog."
                />
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                <div className="space-y-1.5">
                  <div className="flex justify-between py-1 border-b border-slate-100">
                    <span className="text-slate-500">Next Scheduled Run (Local)</span>
                    <span className="font-medium text-slate-800">
                      {retention.nextRunAtLocal || "Not available"}
                    </span>
                  </div>
                  <div className="flex justify-between py-1 border-b border-slate-100">
                    <span className="text-slate-500">Next Scheduled Run (UTC)</span>
                    <span className="font-mono text-[11px] text-slate-700">
                      {retention.nextRunAtUtc || "Not available"}
                    </span>
                  </div>
                  <div className="flex justify-between py-1 border-b border-slate-100">
                    <span className="text-slate-500">Last Completed</span>
                    <span className="font-medium text-slate-800">
                      {formatOpsTimestamp(retention.execution?.lastCompletedAt)}
                    </span>
                  </div>
                  <div className="flex justify-between py-1 border-b border-slate-100">
                    <span className="text-slate-500">Batch Limit Reached</span>
                    <span className="font-medium text-slate-800">
                      {retention.execution?.batchLimitReached === null ||
                      retention.execution?.batchLimitReached === undefined
                        ? "Unknown"
                        : retention.execution.batchLimitReached
                          ? "Yes"
                          : "No"}
                    </span>
                  </div>
                  <div className="flex justify-between py-1">
                    <span className="text-slate-500">Retention Windows (Days)</span>
                    <span className="font-medium text-slate-800 text-right">
                      Notif {retention.windowsDays.notification}d • Outbox{" "}
                      {retention.windowsDays.outboxProcessed}d/{retention.windowsDays.outboxFailed}d •
                      Push {retention.windowsDays.delivery}d • Sub{" "}
                      {retention.windowsDays.subscription}d
                    </span>
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="rounded-lg bg-slate-50 p-3 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-slate-800">
                        Remaining Eligible Backlog
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded border text-[10px] font-bold ${getToneBadgeClasses(
                          formatRetentionBacklogFlag(
                            retention.remainingBacklog.anyEligibleBacklog,
                          ).tone,
                        )}`}
                      >
                        {retention.remainingBacklog.backlogStatus}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                      <div>
                        Outbox:{" "}
                        <strong>
                          {
                            formatRetentionBacklogFlag(
                              retention.remainingBacklog.outbox,
                            ).label
                          }
                        </strong>
                      </div>
                      <div>
                        Deliveries:{" "}
                        <strong>
                          {
                            formatRetentionBacklogFlag(
                              retention.remainingBacklog.deliveries,
                            ).label
                          }
                        </strong>
                      </div>
                      <div>
                        Notifications:{" "}
                        <strong>
                          {
                            formatRetentionBacklogFlag(
                              retention.remainingBacklog.notifications,
                            ).label
                          }
                        </strong>
                      </div>
                      <div>
                        Subscriptions:{" "}
                        <strong>
                          {
                            formatRetentionBacklogFlag(
                              retention.remainingBacklog.subscriptions,
                            ).label
                          }
                        </strong>
                      </div>
                    </div>
                  </div>

                  <div className="rounded-lg bg-slate-50 p-3 text-[11px] flex flex-wrap justify-between gap-2">
                    <span className="text-slate-600 font-medium">Last Deleted Counts:</span>
                    {retention.execution?.lastDeletedCounts ? (
                      <span className="font-semibold text-slate-800">
                        Outbox {retention.execution.lastDeletedCounts.outbox} •
                        Push {retention.execution.lastDeletedCounts.deliveries} •
                        Notif {retention.execution.lastDeletedCounts.notifications} •
                        Subs {retention.execution.lastDeletedCounts.subscriptions}
                      </span>
                    ) : (
                      <span className="text-slate-500">Not available</span>
                    )}
                  </div>
                </div>
              </div>
            </div>
          ) : null}

          {/* Recent Operational Events Ring Buffer */}
          <div className="space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div>
                <h3 className="text-xs sm:text-sm font-semibold text-slate-900">
                  Recent Operational Events
                </h3>
                <p className="text-[11px] text-slate-500 flex items-center gap-1.5">
                  <Clock className="w-3 h-3 stroke-[1.8]" />
                  <span>
                    In-memory ring buffer since last backend boot
                    {events
                      ? ` (${events.currentCount}/${events.capacity} buffered • ${events.totalRecordedSinceBoot} total recorded)`
                      : ""}
                  </span>
                </p>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:w-80">
                <Select
                  label="Worker"
                  value={eventWorkerFilter}
                  onValueChange={(val) => {
                    setEventWorkerFilter(val);
                    setEventsPage(1);
                  }}
                  options={[
                    { value: "ALL", label: "All Workers" },
                    { value: "outbox", label: "Outbox" },
                    { value: "push", label: "Push Delivery" },
                    { value: "retention", label: "Retention" },
                  ]}
                />
                <Select
                  label="Severity"
                  value={eventSeverityFilter}
                  onValueChange={(val) => {
                    setEventSeverityFilter(val);
                    setEventsPage(1);
                  }}
                  options={[
                    { value: "ALL", label: "All Severities" },
                    { value: "INFO", label: "INFO" },
                    { value: "WARN", label: "WARN" },
                    { value: "ERROR", label: "ERROR" },
                    { value: "DEBUG", label: "DEBUG" },
                  ]}
                />
              </div>
            </div>

            {eventsError ? (
              <Alert
                type={eventsError.kind === "rate_limited" ? "warning" : "error"}
                title="Operational Event Stream Unavailable"
                message={eventsError.message}
              />
            ) : events && allEvents.length === 0 ? (
              <div className="py-8 text-center rounded-xl border border-dashed border-slate-200 text-xs text-slate-500">
                No operational events recorded since boot match the current filters.
              </div>
            ) : events ? (
              <>
                <div className="divide-y divide-slate-100 border border-slate-200/80 rounded-xl overflow-hidden">
                  {paginatedEvents.map((evt) => {
                    const detailSummary = formatEventDetailsSummary(evt.details);
                    return (
                      <div
                        key={evt.id}
                        className="p-3 sm:px-4 bg-white flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2 text-xs"
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`px-2 py-0.5 rounded border text-[10px] font-bold ${getToneBadgeClasses(
                                getEventSeverityTone(evt.severity),
                              )}`}
                            >
                              {evt.severity}
                            </span>
                            <span className="font-semibold text-slate-900">
                              {evt.event}
                            </span>
                            <span className="text-[11px] font-medium text-slate-500">
                              {getWorkerDisplayName(evt.workerName)}
                            </span>
                          </div>
                          {(evt.errorCategory || evt.errorCode || detailSummary) && (
                            <p className="text-[11px] text-slate-600 break-words">
                              {evt.errorCategory ? `${evt.errorCategory} ` : ""}
                              {evt.errorCode ? `(${evt.errorCode}) ` : ""}
                              {detailSummary || ""}
                            </p>
                          )}
                        </div>
                        <div className="text-left sm:text-right shrink-0 text-[11px] text-slate-500 space-y-0.5">
                          <div>{formatOpsTimestamp(evt.timestamp)}</div>
                          <div>
                            {evt.durationMs !== null
                              ? formatNullableMs(evt.durationMs)
                              : ""}
                            {evt.claimedCount !== null
                              ? ` • claimed=${evt.claimedCount} ok=${
                                  evt.succeededCount ?? 0
                                } fail=${evt.failedCount ?? 0}`
                              : ""}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Pagination */}
                <div className="flex items-center justify-between pt-1">
                  <span className="text-[11px] text-slate-500">
                    Showing {eventPageStart + 1}–{eventPageStart + paginatedEvents.length} of{" "}
                    {allEvents.length} buffered event(s) • Page {currentEventsPage} of{" "}
                    {totalEventPages}
                  </span>
                  {totalEventPages > 1 && (
                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        disabled={currentEventsPage <= 1 || retentionLoading}
                        onClick={() =>
                          setEventsPage((p) => Math.max(1, p - 1))
                        }
                      >
                        <ChevronLeft className="w-3.5 h-3.5 mr-1" />
                        Previous
                      </Button>
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        disabled={
                          currentEventsPage >= totalEventPages ||
                          retentionLoading
                        }
                        onClick={() =>
                          setEventsPage((p) =>
                            Math.min(totalEventPages, p + 1),
                          )
                        }
                      >
                        Next
                        <ChevronRight className="w-3.5 h-3.5 ml-1" />
                      </Button>
                    </div>
                  )}
                </div>
              </>
            ) : null}
          </div>
        </div>
      )}

      {/* Modal for SUPER_ADMIN Ambiguous Delivery Acknowledgement */}
      <AcknowledgeAmbiguousModal
        delivery={ackTarget}
        onClose={() => setAckTarget(null)}
        onAcknowledged={handleAcknowledged}
        onConflict={handleAckConflict}
        onUnauthorized={onUnauthorized}
      />
    </section>
  );
}
