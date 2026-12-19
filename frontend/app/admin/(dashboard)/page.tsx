"use client";

import * as React from "react";
import Link from "next/link";
import { parseISO, format } from "date-fns";
import {
  ArrowUpRight,
  Calendar,
  RefreshCw,
  Users,
} from "lucide-react";
import { fetchApi } from "../../../lib/api-client";
import { AdminPageHeader } from "../../../components/admin/AdminPageHeader";
import {
  AdminMobileFAB,
  type MobileFabAction,
} from "../../../components/admin/AdminMobileFAB";
import {
  AppointmentDetailModal,
  type AdminAppointmentDetail,
} from "../../../components/admin/appointments/AppointmentDetailModal";
import { useOperationalRealtime } from "../../../components/admin/OperationalRealtimeContext";
import { useSalonTimezone } from "../../../components/admin/SalonTimezoneContext";
import { Alert } from "../../../components/ui/Alert";
import { Badge, type BadgeTone } from "../../../components/ui/Badge";
import { Button } from "../../../components/ui/Button";
import {
  DonutChart,
  type DonutChartDatum,
} from "../../../components/ui/DonutChart";
import { EmptyState } from "../../../components/ui/EmptyState";
import {
  LineChart,
  type LineChartDatum,
  type LineChartSeries,
} from "../../../components/ui/LineChart";
import { MetricCard } from "../../../components/ui/MetricCard";
import {
  SegmentedControl,
  type Segment,
} from "../../../components/ui/SegmentedControl";

type OverviewRange = "7d" | "30d" | "90d";

interface MetricSummary {
  value: number;
  previousValue: number;
  changePercent: number | null;
}

interface DashboardStatsResponse {
  range: OverviewRange;
  days: number;
  startDate: string;
  endDate: string;
  previousStartDate: string;
  previousEndDate: string;
  timezone: string;
  metrics: {
    revenue: MetricSummary;
    appointments: MetricSummary;
    completed: MetricSummary;
    completionRate: MetricSummary;
  };
  dailyRevenue: Array<{
    date: string;
    label: string;
    axisLabel: string;
    current: number;
    previous: number;
  }>;
  categoryBreakdown: Array<{
    key: string;
    label: string;
    count: number;
    revenue: number;
  }>;
  recentAppointments: Array<
    AdminAppointmentDetail & {
      partySize: number;
      serviceSummary: string;
      totalPrice: string;
    }
  >;
}

const RANGE_OPTIONS: Segment[] = [
  { value: "7d", label: "7 days" },
  { value: "30d", label: "30 days" },
  { value: "90d", label: "90 days" },
];

const REVENUE_SERIES: LineChartSeries[] = [
  {
    key: "current",
    label: "Current period",
    color: "var(--accent)",
    area: true,
  },
  {
    key: "previous",
    label: "Previous period",
    color: "#94A3B8",
    dashed: true,
    area: false,
  },
];

function formatDateRangeLabel(startIso: string, endIso: string): string {
  try {
    const start = format(parseISO(startIso), "MMM d, yyyy");
    const end = format(parseISO(endIso), "MMM d, yyyy");
    return `${start} – ${end}`;
  } catch {
    return `${startIso} – ${endIso}`;
  }
}

function formatMetricDelta(changePercent: number | null): string | undefined {
  if (changePercent === null) return undefined;
  if (changePercent > 0) return `+${changePercent}%`;
  if (changePercent < 0) return `-${Math.abs(changePercent)}%`;
  return "0%";
}

function getStatusBadge(status: string): { label: string; tone: BadgeTone } {
  switch (status) {
    case "PENDING":
      return { label: "Pending", tone: "warning" };
    case "CONFIRMED":
      return { label: "Confirmed", tone: "info" };
    case "CHECKED_IN":
      return { label: "Checked In", tone: "info" };
    case "COMPLETED":
      return { label: "Completed", tone: "success" };
    case "CANCELLED":
      return { label: "Cancelled", tone: "danger" };
    case "NO_SHOW":
      return { label: "No Show", tone: "neutral" };
    default:
      return { label: status, tone: "neutral" };
  }
}

export default function AdminDashboardPage() {
  const { formatTime, formatDate } = useSalonTimezone();
  const { refreshTick, bookingRefreshTick } = useOperationalRealtime();

  const [range, setRange] = React.useState<OverviewRange>("30d");
  const [stats, setStats] = React.useState<DashboardStatsResponse | null>(null);
  const [isInitialLoading, setIsInitialLoading] = React.useState(true);
  const [isFetchingRange, setIsFetchingRange] = React.useState(false);
  const [isRefreshing, setIsRefreshing] = React.useState(false);
  const [refreshNonce, setRefreshNonce] = React.useState(0);
  const [error, setError] = React.useState<string | null>(null);
  const [selectedAppointment, setSelectedAppointment] =
    React.useState<AdminAppointmentDetail | null>(null);

  React.useEffect(() => {
    let isActive = true;
    fetchApi<DashboardStatsResponse>(
      `/api/admin/appointments/dashboard-stats?range=${range}`,
    )
      .then((data) => {
        if (!isActive) return;
        setStats(data);
        setError(null);
      })
      .catch((err: unknown) => {
        if (!isActive) return;
        setError(
          (err as Error).message || "Failed to load dashboard statistics",
        );
      })
      .finally(() => {
        if (!isActive) return;
        setIsInitialLoading(false);
        setIsFetchingRange(false);
        setIsRefreshing(false);
      });

    return () => {
      isActive = false;
    };
  }, [range, refreshNonce, refreshTick, bookingRefreshTick]);

  const handleRangeChange = (nextValue: string) => {
    if (
      (nextValue === "7d" || nextValue === "30d" || nextValue === "90d") &&
      nextValue !== range
    ) {
      setIsFetchingRange(true);
      setRange(nextValue);
    }
  };

  const handleRefresh = () => {
    setIsRefreshing(true);
    setRefreshNonce((prev) => prev + 1);
  };

  const comparisonContext = stats
    ? `vs previous ${stats.days} days`
    : range === "7d"
      ? "vs previous 7 days"
      : range === "90d"
        ? "vs previous 90 days"
        : "vs previous 30 days";

  const chartData = React.useMemo<LineChartDatum[]>(() => {
    if (!stats?.dailyRevenue) return [];
    const total = stats.dailyRevenue.length;
    const labelEvery = total <= 10 ? 1 : total <= 35 ? 6 : 18;
    return stats.dailyRevenue.map((point, index) => {
      const showAxis =
        index === 0 ||
        index === total - 1 ||
        (index % labelEvery === 0 && total - 1 - index >= Math.floor(labelEvery / 2));
      return {
        key: point.date,
        label: point.label,
        axisLabel: showAxis ? point.axisLabel : undefined,
        values: {
          current: point.current,
          previous: point.previous,
        },
      };
    });
  }, [stats]);

  const categoryDonutData = React.useMemo<DonutChartDatum[]>(() => {
    if (!stats?.categoryBreakdown) return [];
    return stats.categoryBreakdown.map((item) => ({
      key: item.key,
      label: item.label,
      value: item.count,
    }));
  }, [stats]);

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
    <div className="space-y-4 pb-10">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="space-y-1">
          <AdminPageHeader title="Business Overview" />
          <div className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500">
            <Calendar className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
            <span>
              {stats
                ? formatDateRangeLabel(stats.startDate, stats.endDate)
                : "Loading reporting window..."}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <SegmentedControl
            label="Overview time range"
            options={RANGE_OPTIONS}
            value={range}
            onValueChange={handleRangeChange}
          />

          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={handleRefresh}
            disabled={isRefreshing || isInitialLoading}
            className="hidden md:inline-flex"
            aria-label="Refresh overview"
            title="Refresh data"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 text-slate-500 ${isRefreshing ? "animate-spin" : ""}`}
            />
          </Button>
        </div>
      </div>

      {error && (
        <Alert
          type="error"
          title="Could not load overview metrics"
          message={error}
          action={
            <button
              type="button"
              onClick={handleRefresh}
              className="text-xs font-semibold underline cursor-pointer"
            >
              Try again
            </button>
          }
        />
      )}

      {/* Row 1: 4 Unified KPI MetricCards */}
      {isInitialLoading && !stats ? (
        <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-3.5">
          {Array.from({ length: 4 }).map((_, i) => (
            <div
              key={i}
              className="h-36 rounded-xl border border-slate-200/80 bg-white p-6 animate-pulse"
            />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-3.5">
          <MetricCard
            label="Revenue"
            value={stats?.metrics.revenue.value ?? 0}
            prefix="$"
            decimals={2}
            context={comparisonContext}
            change={formatMetricDelta(
              stats?.metrics.revenue.changePercent ?? null,
            )}
          />
          <MetricCard
            label="Appointments"
            value={stats?.metrics.appointments.value ?? 0}
            decimals={0}
            context={comparisonContext}
            change={formatMetricDelta(
              stats?.metrics.appointments.changePercent ?? null,
            )}
          />
          <MetricCard
            label="Completed"
            value={stats?.metrics.completed.value ?? 0}
            decimals={0}
            context={comparisonContext}
            change={formatMetricDelta(
              stats?.metrics.completed.changePercent ?? null,
            )}
          />
          <MetricCard
            label="Completion rate"
            value={stats?.metrics.completionRate.value ?? 0}
            suffix="%"
            decimals={1}
            context={comparisonContext}
            change={formatMetricDelta(
              stats?.metrics.completionRate.changePercent ?? null,
            )}
          />
        </div>
      )}

      {/* Row 2: Daily Revenue LineChart + Service Categories DonutChart */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-3.5">
        <section className="xl:col-span-7 bg-white rounded-xl border border-slate-200/80 p-5 flex flex-col min-w-0">
          <div className="flex items-center justify-between gap-2 mb-3">
            <h2 className="text-sm font-bold text-slate-900">Daily revenue</h2>
            <span className="text-xs font-medium text-slate-400">USD</span>
          </div>

          <LineChart
            label="Daily revenue comparison"
            data={chartData}
            series={REVENUE_SERIES}
            height={230}
            loading={isInitialLoading || isFetchingRange}
            emptyLabel="No revenue recorded in this period"
            formatTick={(value) => `$${value >= 1000 ? `${(value / 1000).toFixed(1)}k` : Math.round(value)}`}
            formatValue={(value) => `$${value.toFixed(2)}`}
          />
        </section>

        <section className="xl:col-span-5 bg-white rounded-xl border border-slate-200/80 p-5 flex flex-col min-w-0">
          <div className="flex items-center justify-between gap-2 mb-3">
            <h2 className="text-sm font-bold text-slate-900">
              Service categories
            </h2>
            {stats && stats.categoryBreakdown.length > 0 && (
              <span className="text-xs font-medium text-slate-400">
                Last {stats.days} days
              </span>
            )}
          </div>

          {isInitialLoading && !stats ? (
            <div className="h-[240px] flex items-center justify-center">
              <div className="w-36 h-36 rounded-full border-8 border-slate-100 animate-pulse" />
            </div>
          ) : (
            <div className="my-auto">
              <DonutChart
                label="Booked services by category"
                data={categoryDonutData}
                totalLabel="Total"
                unit="services"
                size={184}
                thickness={22}
                emptyLabel="No booked services"
              />
            </div>
          )}
        </section>
      </div>

      {/* Row 3: Recent Appointments scoped to the active reporting window */}
      <section className="bg-white rounded-xl border border-slate-200/80 overflow-hidden">
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-slate-100">
          <div className="flex items-center gap-2 min-w-0">
            <h2 className="text-sm font-bold text-slate-900">
              Recent appointments
            </h2>
            {stats && (
              <span className="text-xs font-medium text-slate-400">
                ({stats.recentAppointments.length})
              </span>
            )}
          </div>
          <Link
            href="/admin/appointments"
            className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700 transition-colors shrink-0"
          >
            <span>View all</span>
            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>

        {isInitialLoading && !stats ? (
          <div className="p-5 space-y-2.5">
            {Array.from({ length: 4 }).map((_, i) => (
              <div
                key={i}
                className="h-12 rounded-lg bg-slate-50 animate-pulse"
              />
            ))}
          </div>
        ) : !stats || stats.recentAppointments.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={<Calendar className="h-6 w-6" />}
              title={`No appointments in the last ${stats?.days ?? 30} days`}
              description="Try switching to a wider reporting window or create a new appointment."
            />
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500 border-b border-slate-100">
                    <th className="py-2.5 px-5">Customer</th>
                    <th className="py-2.5 px-4">Services</th>
                    <th className="py-2.5 px-4">Status</th>
                    <th className="py-2.5 px-4 text-right">Amount</th>
                    <th className="py-2.5 px-4">Source</th>
                    <th className="py-2.5 px-5 text-right">Scheduled</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {stats.recentAppointments.map((appt) => {
                    const statusBadge = getStatusBadge(appt.status);
                    return (
                      <tr
                        key={appt.id}
                        onClick={() => setSelectedAppointment(appt)}
                        className="hover:bg-slate-50/70 transition-colors cursor-pointer"
                      >
                        <td className="py-3 px-5 align-middle whitespace-nowrap">
                          <div className="flex items-center gap-1.5">
                            <span className="font-semibold text-slate-900">
                              {appt.customerName}
                            </span>
                            {(appt.partySize ?? 1) > 1 && (
                              <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold bg-blue-50 text-blue-700 px-1.5 py-0.5 rounded">
                                <Users className="h-2.5 w-2.5" aria-hidden="true" />
                                {appt.partySize}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-4 align-middle max-w-[280px]">
                          <span
                            className="text-slate-600 truncate block"
                            title={appt.serviceSummary}
                          >
                            {appt.serviceSummary}
                          </span>
                        </td>
                        <td className="py-3 px-4 align-middle whitespace-nowrap">
                          <Badge tone={statusBadge.tone} size="sm">
                            {statusBadge.label}
                          </Badge>
                        </td>
                        <td className="py-3 px-4 align-middle text-right font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                          ${appt.totalPrice}
                        </td>
                        <td className="py-3 px-4 align-middle whitespace-nowrap">
                          <Badge
                            tone={appt.source === "WALK_IN" ? "neutral" : "info"}
                            size="sm"
                          >
                            {appt.source === "WALK_IN" ? "Walk-in" : "Online"}
                          </Badge>
                        </td>
                        <td className="py-3 px-5 align-middle text-right text-slate-500 whitespace-nowrap tabular-nums">
                          {formatDate(appt.startAt)} • {formatTime(appt.startAt)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Card List */}
            <div className="md:hidden divide-y divide-slate-100">
              {stats.recentAppointments.map((appt) => {
                const statusBadge = getStatusBadge(appt.status);
                return (
                  <button
                    key={appt.id}
                    type="button"
                    onClick={() => setSelectedAppointment(appt)}
                    className="w-full text-left p-4 hover:bg-slate-50/70 transition-colors space-y-1.5 cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-sm text-slate-900 truncate">
                        {appt.customerName}
                      </span>
                      <Badge tone={statusBadge.tone} size="sm">
                        {statusBadge.label}
                      </Badge>
                    </div>
                    <p className="text-xs text-slate-600 truncate">
                      {appt.serviceSummary}
                    </p>
                    <div className="flex items-center justify-between gap-2 text-xs pt-0.5">
                      <span className="text-slate-500 tabular-nums">
                        {formatDate(appt.startAt)} • {formatTime(appt.startAt)}
                      </span>
                      <span className="font-bold text-slate-900 tabular-nums">
                        ${appt.totalPrice}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </>
        )}
      </section>

      <AppointmentDetailModal
        appointment={selectedAppointment}
        onClose={() => setSelectedAppointment(null)}
        onUpdated={handleRefresh}
        onAppointmentPatched={(updated) => setSelectedAppointment(updated)}
        onError={(message) => setError(message)}
      />

      <AdminMobileFAB actions={mobileActions} />
    </div>
  );
}
