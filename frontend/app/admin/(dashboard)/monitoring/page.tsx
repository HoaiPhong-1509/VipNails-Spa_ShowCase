"use client";
import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { fetchApi } from "../../../../lib/api-client";
import { NotificationOpsSection } from "../../../../components/admin/monitoring/NotificationOpsSection";
import { classifyOpsError } from "../../../../lib/notifications/ops-state";
import {
  Activity,
  HardDrive,
  Cpu,
  Archive,
  AlertTriangle,
  CheckCircle,
  Clock,
  ShieldAlert,
  Info,
  RefreshCw,
  X,
} from "lucide-react";
import { Alert } from "../../../../components/ui/Alert";
import { AdminPageHeader } from "../../../../components/admin/AdminPageHeader";
import {
  type BackupData,
  formatTimestamp,
  getBackupHeaderState,
  getLatestRunExecutionBadge,
  getFreshnessBadge,
  resolveMonitoringCardStates,
} from "../../../../lib/monitoring-state";

export type { BackupData };

interface HealthData {
  status?: string;
  components?: { database?: string };
}

interface ResourcesData {
  cpu?: { loadavg?: number[]; cores?: number };
  memory?: {
    processUsed?: number;
    free?: number;
    total?: number;
    available?: number;
    usedPercent?: number;
    source?: "procfs" | "os_fallback";
  };
  disk?: { usedPercent?: number; free?: number; total?: number };
  processUptime?: number;
}

export default function MonitoringPage() {
  const router = useRouter();
  const [health, setHealth] = useState<HealthData | null>(null);
  const [healthError, setHealthError] = useState<string | null>(null);
  const [resources, setResources] = useState<ResourcesData | null>(null);
  const [resourcesError, setResourcesError] = useState<string | null>(null);
  const [backup, setBackup] = useState<BackupData | null>(null);
  const [backupError, setBackupError] = useState<string | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [opsRefreshSignal, setOpsRefreshSignal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [lastRefreshedAt, setLastRefreshedAt] = useState<Date | null>(null);
  const [showDevNotice, setShowDevNotice] = useState(true);

  const executeLoad = React.useCallback(async (isManual = false) => {
    if (isManual) setRefreshing(true);
    try {
      try {
        const me = await fetchApi<{ user?: { role?: string } }>("/api/auth/me");
        if (me?.user?.role !== "SUPER_ADMIN") {
          setIsSuperAdmin(false);
          setAuthError(
            "You do not have permission to view this page. Super Admin access required.",
          );
          return;
        }
        setIsSuperAdmin(true);
      } catch (meErr: unknown) {
        const classifiedMe = classifyOpsError(meErr);
        if (classifiedMe.kind === "unauthorized") {
          router.replace("/admin/login");
          return;
        }
        if (classifiedMe.kind === "forbidden") {
          setIsSuperAdmin(false);
          setAuthError(
            "You do not have permission to view this page. Super Admin access required.",
          );
          return;
        }
      }

      const [hResult, rResult, bResult] = await Promise.allSettled([
        fetchApi<HealthData>("/api/admin/monitoring/health"),
        fetchApi<ResourcesData>("/api/admin/monitoring/resources"),
        fetchApi<BackupData>("/api/admin/monitoring/backup"),
      ]);

      const resolved = resolveMonitoringCardStates(hResult, rResult, bResult);

      if (resolved.authError) {
        setAuthError(resolved.authError);
        return;
      }

      setAuthError(null);
      setHealth(resolved.health.data);
      setHealthError(resolved.health.error);
      setResources(resolved.resources.data);
      setResourcesError(resolved.resources.error);
      setBackup(resolved.backup.data);
      setBackupError(resolved.backup.error);
      setOpsRefreshSignal((prev) => prev + 1);
      setLastRefreshedAt(new Date());
    } catch (err: unknown) {
      const classified = classifyOpsError(err);
      if (classified.kind === "unauthorized") {
        router.replace("/admin/login");
        return;
      }
      if (classified.kind === "forbidden") {
        setAuthError(
          "You do not have permission to view this page. Super Admin access required.",
        );
      } else {
        const genericMsg = classified.message || "Failed to load telemetry";
        setHealthError(genericMsg);
        setResourcesError(genericMsg);
        setBackupError(genericMsg);
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [router]);

  useEffect(() => {
    let mounted = true;

    async function loadData() {
      if (!mounted) return;
      await executeLoad(false);
    }

    void loadData();

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        void loadData();
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    // Refresh every 60 seconds conservatively
    const interval = setInterval(() => {
      if (document.visibilityState === "visible") void loadData();
    }, 60000);

    return () => {
      mounted = false;
      clearInterval(interval);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [executeLoad]);

  if (loading) {
    return (
      <div className="p-12 text-center text-sm font-semibold text-muted">
        Loading system metrics...
      </div>
    );
  }

  if (authError) {
    return (
      <div className="space-y-3.5 pb-8">
        <AdminPageHeader
          badge="Infrastructure"
          title="System Monitoring"
        />
        <Alert type="error" message={authError} />
      </div>
    );
  }

  const formatBytes = (bytes: number) => {
    if (!bytes || bytes <= 0) return "0 B";
    const k = 1024;
    const sizes = ["B", "KB", "MB", "GB", "TB"];
    const i = Math.min(Math.floor(Math.log(bytes) / Math.log(k)), sizes.length - 1);
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + " " + sizes[i];
  };

  const formatUptime = (seconds: number) => {
    if (seconds < 60) return `${Math.floor(seconds)}s`;
    const d = Math.floor(seconds / (3600 * 24));
    const h = Math.floor((seconds % (3600 * 24)) / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    if (d > 0) return `${d}d ${h}h ${m}m`;
    if (h > 0) return `${h}h ${m}m`;
    return `${m}m`;
  };

  const memTotal = resources?.memory?.total || 0;
  const memFree = resources?.memory?.free || 0;
  const memAvailable = resources?.memory?.available;
  const memSource = resources?.memory?.source;

  // Use backend calculated usedPercent if provided, otherwise compute safely
  const memUsedPercent =
    typeof resources?.memory?.usedPercent === "number" &&
    !Number.isNaN(resources.memory.usedPercent)
      ? Math.min(100, Math.max(0, resources.memory.usedPercent))
      : memTotal > 0
        ? Math.min(
            100,
            Math.max(
              0,
              Math.round(
                ((memTotal - (memAvailable ?? memFree)) / memTotal) * 100,
              ),
            ),
          )
        : 0;

  // Determine unambiguous backup state flags via pure helpers
  const headerBadge = getBackupHeaderState(backup);
  const latestRunBadge = getLatestRunExecutionBadge(backup);
  const freshnessBadge = getFreshnessBadge(backup);

  const isRemoteConfigured = Boolean(backup?.remoteConfigured);
  const isLocalOnly =
    backup?.status === "LOCAL_ONLY" || backup?.latestRunStatus === "LOCAL_ONLY";
  const isVerified = Boolean(backup?.remoteVerified);
  const isRestoreTested = Boolean(backup?.restoreTested);

  const isAllSystemsUp =
    health?.status === "up" &&
    health?.components?.database === "up" &&
    !healthError &&
    !resourcesError &&
    !backupError;

  return (
    <div className="space-y-4 pb-8">
      <AdminPageHeader
        badge="Infrastructure"
        title="System Monitoring"
      >
        <div className="flex items-center gap-2.5">
          {lastRefreshedAt && (
            <span className="hidden sm:inline-block text-[11px] text-slate-400 font-medium">
              Updated {lastRefreshedAt.toLocaleTimeString()}
            </span>
          )}
          <button
            type="button"
            onClick={() => { void executeLoad(true); }}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold shadow-2xs transition-colors cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 stroke-[1.8] ${refreshing ? "animate-spin text-blue-600" : ""}`} />
            <span>{refreshing ? "Refreshing..." : "Refresh"}</span>
          </button>
        </div>
      </AdminPageHeader>

      {/* Quick Status Bar */}
      <div className="bg-white rounded-xl p-3 sm:p-3.5 border border-slate-200/80 shadow-2xs flex flex-wrap items-center justify-between gap-3">
        <div>
          <span className="text-xs font-semibold text-slate-900 block">
            {isAllSystemsUp ? "All Systems Operational" : "System Running with Alerts"}
          </span>
          <span className="text-[11px] text-slate-400 block">
            Single-VPS Monolith • Automated 60s Telemetry Cycle
          </span>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200/70 text-slate-600 font-medium">
            <span className="text-slate-400">DB:</span>
            <strong className={`font-semibold ${health?.components?.database === "up" ? "text-emerald-700" : "text-rose-700"}`}>
              {health?.components?.database === "up" ? "Connected" : "Offline"}
            </strong>
          </span>
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200/70 text-slate-600 font-medium">
            <span className="text-slate-400">RAM:</span>
            <strong className="font-semibold text-slate-800">{memUsedPercent}%</strong>
          </span>
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200/70 text-slate-600 font-medium">
            <span className="text-slate-400">Disk Free:</span>
            <strong className="font-semibold text-slate-800">{formatBytes(resources?.disk?.free || 0)}</strong>
          </span>
        </div>
      </div>

      {/* Local Environment Notice */}
      {process.env.NODE_ENV !== "production" && showDevNotice && (
        <div className="bg-amber-50/70 border border-amber-200/80 rounded-xl p-3.5 sm:p-4 flex items-start justify-between gap-3 animate-in fade-in duration-200">
          <div className="flex items-start gap-3">
            <Info className="h-4 w-4 text-amber-600 shrink-0 mt-0.5 stroke-[1.8]" />
            <div className="text-xs text-amber-900 leading-relaxed">
              <strong className="font-semibold text-amber-950">Development Environment Notice:</strong> System telemetry currently reflects the local Windows / Docker Desktop host (WSL2 virtual disk, shared memory, and host cores).
              {/* Target VPS thresholds (4 GB RAM, 2 vCPU, 30 GB SSD) verified upon deployment to the production Linux VPS. */}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowDevNotice(false)}
            aria-label="Dismiss notice"
            className="p-1 rounded-lg text-amber-700 hover:text-amber-900 hover:bg-amber-100/60 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4 stroke-[1.8]" />
          </button>
        </div>
      )}

      {/* Primary KPI Metrics Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
        {/* Application Health Card */}
        <div className="bg-white rounded-xl p-4 sm:p-5 border border-slate-200/80 shadow-2xs flex flex-col justify-between">
          <div>
            {/* Card Header */}
            <div className="flex items-center justify-between gap-3 mb-4">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                  <Activity className="h-4 w-4 stroke-[1.8]" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">App Health</h2>
                  <span className="text-[11px] text-slate-400 block">Core runtime & database</span>
                </div>
              </div>
              <span
                className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[11px] font-semibold border ${
                  health?.status === "up"
                    ? "bg-emerald-50 text-emerald-700 border-emerald-200/80"
                    : "bg-rose-50 text-rose-700 border-rose-200/80"
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    health?.status === "up" ? "bg-emerald-500" : "bg-rose-500"
                  }`}
                />
                {health?.status?.toUpperCase() || "UNKNOWN"}
              </span>
            </div>

            {healthError ? (
              <div className="rounded-lg bg-rose-50 border border-rose-200 p-3 text-xs text-rose-800 space-y-1">
                <div className="flex items-center gap-1.5 font-semibold text-rose-900">
                  <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0 stroke-[1.8]" />
                  <span>Health Check Unavailable</span>
                </div>
                <p className="font-mono text-2xs leading-relaxed break-all">{healthError}</p>
              </div>
            ) : (
              <div className="space-y-3">
                {/* 2 Micro KPI Tiles */}
                <div className="grid grid-cols-2 gap-2">
                  <div className="bg-slate-50/80 border border-slate-100 rounded-lg p-2.5">
                    <span className="text-[11px] text-slate-500 font-medium block mb-0.5">Database</span>
                    <span
                      className={`text-xs font-semibold inline-flex items-center gap-1.5 ${
                        health?.components?.database === "up" ? "text-emerald-700" : "text-rose-700"
                      }`}
                    >
                      <span className={`w-1.5 h-1.5 rounded-full ${health?.components?.database === "up" ? "bg-emerald-500" : "bg-rose-500"}`} />
                      {health?.components?.database === "up" ? "Connected" : "Disconnected"}
                    </span>
                  </div>
                  <div className="bg-slate-50/80 border border-slate-100 rounded-lg p-2.5">
                    <span className="text-[11px] text-slate-500 font-medium block mb-0.5">API Uptime</span>
                    <span className="text-xs font-semibold text-slate-900 block truncate">
                      {typeof resources?.processUptime === "number"
                        ? formatUptime(resources.processUptime)
                        : "Unavailable"}
                    </span>
                  </div>
                </div>

                {/* Structured Key-Value List */}
                <div className="space-y-2 pt-1 text-xs">
                  <div className="flex justify-between items-center py-1 border-b border-slate-100">
                    <span className="text-slate-500 font-medium">Overall Status</span>
                    <span className="font-semibold text-slate-900">
                      {health?.status === "up" ? "Normal Operations" : "Service Issue"}
                    </span>
                  </div>
                  <div className="flex justify-between items-center py-1">
                    <span className="text-slate-500 font-medium">API Gateway</span>
                    <span className="font-semibold text-slate-900">NestJS Runtime</span>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Server Resources Card */}
        <div className="bg-white rounded-xl p-4 sm:p-5 border border-slate-200/80 shadow-2xs flex flex-col justify-between">
          <div>
            {/* Card Header */}
            <div className="flex items-center justify-between gap-3 mb-4">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                  <Cpu className="h-4 w-4 stroke-[1.8]" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">Server Resources</h2>
                  <span className="text-[11px] text-slate-400 block">CPU & host memory</span>
                </div>
              </div>
              {resources?.cpu?.cores && (
                <span className="text-2xs font-semibold text-slate-600 bg-slate-100 border border-slate-200 px-2 py-0.5 rounded">
                  {resources.cpu.cores} vCPU
                </span>
              )}
            </div>

            {resourcesError ? (
              <div className="rounded-lg bg-rose-50 border border-rose-200 p-3 text-xs text-rose-800 space-y-1">
                <div className="flex items-center gap-1.5 font-semibold text-rose-900">
                  <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0 stroke-[1.8]" />
                  <span>Resource Telemetry Unavailable</span>
                </div>
                <p className="font-mono text-2xs leading-relaxed break-all">{resourcesError}</p>
              </div>
            ) : (
              <div className="space-y-3">
                {/* Visual RAM Gauge */}
                <div className="bg-slate-50/80 border border-slate-100 rounded-lg p-3">
                  <div className="flex justify-between items-baseline mb-1.5">
                    <span className="text-slate-500 text-xs font-medium">
                      {memSource === "procfs" ? "Host VPS Mem Used" : "Host Mem Used"}
                    </span>
                    <span className="text-sm font-bold text-slate-900">
                      {memUsedPercent}%
                    </span>
                  </div>
                  <div className="w-full bg-slate-200/70 rounded-full h-2 overflow-hidden">
                    <div
                      className={`h-2 rounded-full transition-all duration-500 ${
                        memUsedPercent > 85 ? "bg-rose-500" : memUsedPercent > 70 ? "bg-amber-500" : "bg-blue-600"
                      }`}
                      style={{
                        width: `${Math.min(memUsedPercent, 100)}%`,
                      }}
                    />
                  </div>
                </div>

                {/* Structured Key-Value List */}
                <div className="space-y-2 pt-1 text-xs">
                  <div className="flex justify-between items-center py-1 border-b border-slate-100">
                    <span className="text-slate-500 font-medium">Load Avg (1m)</span>
                    <span className="font-semibold text-slate-900">
                      {resources?.cpu?.loadavg?.[0]?.toFixed(2) || "0.00"}
                    </span>
                  </div>
                  <div className="flex justify-between items-center py-1 border-b border-slate-100">
                    <div>
                      <span className="text-slate-500 font-medium block">
                        {memSource === "procfs" ? "VPS Available / Total" : "Host Free / Total"}
                      </span>
                      {memSource === "os_fallback" && (
                        <span className="text-2xs text-slate-400 block">
                          os.freemem() fallback
                        </span>
                      )}
                    </div>
                    <span className="font-semibold text-slate-900">
                      {memSource === "procfs" && typeof memAvailable === "number"
                        ? `${formatBytes(memAvailable)} / ${formatBytes(memTotal)}`
                        : `${formatBytes(memFree)} / ${formatBytes(memTotal)}`}
                    </span>
                  </div>
                  <div className="flex justify-between items-center py-1">
                    <div>
                      <span className="text-slate-500 font-medium block">
                        Node Process (RSS)
                      </span>
                      <span className="text-2xs text-slate-400 block">
                        Backend process memory
                      </span>
                    </div>
                    <span className="font-semibold text-slate-900">
                      {formatBytes(resources?.memory?.processUsed || 0)}
                    </span>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Disk & Storage Card */}
        <div className="bg-white rounded-xl p-4 sm:p-5 border border-slate-200/80 shadow-2xs flex flex-col justify-between">
          <div>
            {/* Card Header */}
            <div className="flex items-center justify-between gap-3 mb-4">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-purple-50 text-purple-600 flex items-center justify-center shrink-0">
                  <HardDrive className="h-4 w-4 stroke-[1.8]" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">Disk Storage</h2>
                  <span className="text-[11px] text-slate-400 block">Postgres volume & state</span>
                </div>
              </div>
              <span className="text-2xs font-semibold text-slate-600 bg-slate-100 border border-slate-200 px-2 py-0.5 rounded">
                {formatBytes(resources?.disk?.free || 0)} Free
              </span>
            </div>

            {resourcesError ? (
              <div className="rounded-lg bg-rose-50 border border-rose-200 p-3 text-xs text-rose-800 space-y-1">
                <div className="flex items-center gap-1.5 font-semibold text-rose-900">
                  <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0 stroke-[1.8]" />
                  <span>Disk Telemetry Unavailable</span>
                </div>
                <p className="font-mono text-2xs leading-relaxed break-all">{resourcesError}</p>
              </div>
            ) : (
              <div className="space-y-3">
                {/* Visual Disk Gauge */}
                <div className="bg-slate-50/80 border border-slate-100 rounded-lg p-3">
                  <div className="flex justify-between items-baseline mb-1.5">
                    <span className="text-slate-500 text-xs font-medium">Disk Used</span>
                    <span className="text-sm font-bold text-slate-900">
                      {resources?.disk?.usedPercent || 0}%
                    </span>
                  </div>
                  <div className="w-full bg-slate-200/70 rounded-full h-2 overflow-hidden">
                    <div
                      className={`h-2 rounded-full transition-all duration-500 ${
                        (resources?.disk?.usedPercent || 0) > 85 ? "bg-rose-500" : "bg-purple-600"
                      }`}
                      style={{
                        width: `${Math.min(resources?.disk?.usedPercent || 0, 100)}%`,
                      }}
                    />
                  </div>
                </div>

                {/* Structured Key-Value List */}
                <div className="space-y-2 pt-1 text-xs">
                  <div className="flex justify-between items-center py-1 border-b border-slate-100">
                    <span className="text-slate-500 font-medium">Free Space</span>
                    <span className="font-semibold text-slate-900">
                      {formatBytes(resources?.disk?.free || 0)}
                    </span>
                  </div>
                  <div className="flex justify-between items-center py-1 border-b border-slate-100">
                    <span className="text-slate-500 font-medium">Total Space</span>
                    <span className="font-semibold text-slate-900">
                      {formatBytes(resources?.disk?.total || 0)}
                    </span>
                  </div>
                  <div className="flex justify-between items-center py-1">
                    <span className="text-slate-500 font-medium">Storage Engine</span>
                    <span className="font-semibold text-slate-900">Docker Persistent Volume</span>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Automated Backups Status Card */}
      <div className="bg-white rounded-xl p-5 sm:p-6 border border-slate-200/80 shadow-2xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5 pb-4 border-b border-slate-100">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-slate-100 flex items-center justify-center text-slate-700 shrink-0">
              <Archive className="h-5 w-5 stroke-[1.8]" />
            </div>
            <div>
              <span className="text-[11px] font-medium text-slate-500 block">Recovery System</span>
              <h2 className="text-base font-semibold text-slate-900">
                Automated Backups
              </h2>
            </div>
          </div>
          {/* Header State Badge */}
          <div>
            {backupError ? (
              <span className="flex items-center text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 px-2.5 py-1 rounded-md">
                <AlertTriangle className="h-3.5 w-3.5 mr-1 text-rose-600 stroke-[1.8]" />
                Remote Backup: Telemetry Unavailable
              </span>
            ) : (
              <>
                {headerBadge.colorScheme === "amber" && (
                  <span className="flex items-center text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-md">
                    {headerBadge.icon === "Clock" ? (
                      <Clock className="h-3.5 w-3.5 mr-1 text-amber-600 stroke-[1.8]" />
                    ) : (
                      <AlertTriangle className="h-3.5 w-3.5 mr-1 text-amber-600 stroke-[1.8]" />
                    )}
                    {headerBadge.label}
                  </span>
                )}
                {headerBadge.colorScheme === "red" && (
                  <span className="flex items-center text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 px-2.5 py-1 rounded-md">
                    <AlertTriangle className="h-3.5 w-3.5 mr-1 text-rose-600 stroke-[1.8]" />
                    {headerBadge.label}
                  </span>
                )}
                {headerBadge.colorScheme === "emerald" && (
                  <span className="flex items-center text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-md">
                    <CheckCircle className="h-3.5 w-3.5 mr-1 text-emerald-600 stroke-[1.8]" />
                    {headerBadge.label}
                  </span>
                )}
                {headerBadge.colorScheme === "zinc" && (
                  <span className="flex items-center text-xs font-semibold text-slate-700 bg-slate-100 border border-slate-200 px-2.5 py-1 rounded-md">
                    <Info className="h-3.5 w-3.5 mr-1 text-slate-500 stroke-[1.8]" />
                    {headerBadge.label}
                  </span>
                )}
              </>
            )}
          </div>
        </div>

        {backupError ? (
          <div className="p-4 bg-rose-50 rounded-xl border border-rose-200 flex items-start gap-3">
            <AlertTriangle className="h-5 w-5 text-rose-600 shrink-0 mt-0.5 stroke-[1.8]" />
            <div className="space-y-1">
              <p className="text-xs font-semibold text-rose-900">
                Backup Status Telemetry Unavailable
              </p>
              <p className="text-xs text-rose-800 leading-relaxed font-mono break-all">
                {backupError}
              </p>
            </div>
          </div>
        ) : (
          <>
            {/* Unconfigured Alert Banner */}
            {!isRemoteConfigured && (
              <div className="p-3.5 bg-amber-50 rounded-xl border border-amber-200 mb-5 flex items-start gap-3">
                <ShieldAlert className="h-5 w-5 text-amber-700 shrink-0 mt-0.5 stroke-[1.8]" />
                <div className="space-y-1">
                  <p className="text-xs font-semibold text-amber-900">
                    Remote Backup to Backblaze B2 is Not Configured
                  </p>
                  <p className="text-xs text-amber-800 leading-relaxed">
                    {isLocalOnly
                      ? "A local database dump was created on disk, but remote upload was skipped because B2 credentials are not configured. Local dumps alone do not provide off-site disaster recovery."
                      : backup?.message || "No automated backup status found. Off-site cloud replication is not active."}
                  </p>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6">
              {/* Column 1: Run & Schedule Status */}
              <div className="bg-slate-50/70 rounded-xl p-4 border border-slate-100 space-y-3">
                <h3 className="text-xs font-semibold text-slate-900 flex items-center gap-1.5 pb-2 border-b border-slate-200/80">
                  <Clock className="w-3.5 h-3.5 text-slate-500" />
                  <span>Execution & Schedule Lifecycle</span>
                </h3>

                <div className="flex justify-between items-center py-1 border-b border-slate-100">
                  <span className="text-slate-500 text-xs font-medium">Latest Run Execution</span>
                  {latestRunBadge.colorScheme === "emerald" ? (
                    <span className="flex items-center text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">
                      <CheckCircle className="h-3.5 w-3.5 mr-1 text-emerald-600 stroke-[1.8]" /> {latestRunBadge.label}
                    </span>
                  ) : latestRunBadge.colorScheme === "amber" ? (
                    <span className="flex items-center text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded">
                      <AlertTriangle className="h-3.5 w-3.5 mr-1 text-amber-600 stroke-[1.8]" /> {latestRunBadge.label}
                    </span>
                  ) : latestRunBadge.colorScheme === "red" ? (
                    <span className="flex items-center text-[11px] font-semibold text-rose-700 bg-rose-50 border border-rose-200 px-2 py-0.5 rounded">
                      <AlertTriangle className="h-3.5 w-3.5 mr-1 text-rose-600 stroke-[1.8]" /> {latestRunBadge.label}
                    </span>
                  ) : (
                    <span className="text-[11px] font-semibold text-slate-700 bg-slate-100 border border-slate-200 px-2 py-0.5 rounded">
                      {latestRunBadge.label}
                    </span>
                  )}
                </div>

                <div className="flex justify-between items-center py-1 border-b border-slate-100">
                  <span className="text-slate-500 text-xs font-medium">Latest Run Time</span>
                  <span className="text-xs font-semibold text-slate-900 font-mono">
                    {formatTimestamp(backup?.latestRunAt || backup?.lastFailureAt || backup?.lastSuccessAt)}
                  </span>
                </div>

                <div className="flex justify-between items-center py-1 border-b border-slate-100">
                  <span className="text-slate-500 text-xs font-medium">Last Confirmed Remote Success</span>
                  <span className="text-xs font-semibold text-slate-900 font-mono">
                    {formatTimestamp(backup?.lastSuccessAt)}
                  </span>
                </div>

                <div className="flex justify-between items-center py-1">
                  <span className="text-slate-500 text-xs font-medium">Last Recorded Failure</span>
                  <span className="text-xs font-semibold text-slate-900 font-mono">
                    {formatTimestamp(backup?.lastFailureAt)}
                  </span>
                </div>
              </div>

              {/* Column 2: Trust, Freshness & Verification Status */}
              <div className="bg-slate-50/70 rounded-xl p-4 border border-slate-100 space-y-3">
                <h3 className="text-xs font-semibold text-slate-900 flex items-center gap-1.5 pb-2 border-b border-slate-200/80">
                  <CheckCircle className="w-3.5 h-3.5 text-slate-500" />
                  <span>Trust, Verification & Disaster Drills</span>
                </h3>

                <div className="flex justify-between items-center py-1 border-b border-slate-100">
                  <div>
                    <span className="text-slate-500 text-xs font-medium block">Freshness (30h Rule)</span>
                    <span className="text-[10px] text-slate-400 block">Alerts if last success &gt;30 hours old</span>
                  </div>
                  {freshnessBadge.colorScheme === "emerald" ? (
                    <span className="flex items-center text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">
                      <CheckCircle className="h-3.5 w-3.5 mr-1 text-emerald-600 stroke-[1.8]" /> {freshnessBadge.label}
                    </span>
                  ) : freshnessBadge.colorScheme === "amber" ? (
                    <span className="flex items-center text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded">
                      <Clock className="h-3.5 w-3.5 mr-1 text-amber-600 stroke-[1.8]" /> {freshnessBadge.label}
                    </span>
                  ) : freshnessBadge.colorScheme === "red" ? (
                    <span className="flex items-center text-[11px] font-semibold text-rose-700 bg-rose-50 border border-rose-200 px-2 py-0.5 rounded">
                      <AlertTriangle className="h-3.5 w-3.5 mr-1 text-rose-600 stroke-[1.8]" /> {freshnessBadge.label}
                    </span>
                  ) : (
                    <span className="text-[11px] font-semibold text-slate-700 bg-slate-100 border border-slate-200 px-2 py-0.5 rounded">
                      {freshnessBadge.label}
                    </span>
                  )}
                </div>

                <div className="flex justify-between items-center py-1 border-b border-slate-100">
                  <div>
                    <span className="text-slate-500 text-xs font-medium block">Remote Object Verification</span>
                    <span className="text-[10px] text-slate-400 block">Direct probe of B2 bucket</span>
                  </div>
                  <span className={`text-xs font-semibold ${isVerified ? "text-emerald-700" : "text-slate-700"}`}>
                    {isVerified ? "Verified in Bucket" : "Unverified"}
                  </span>
                </div>

                <div className="flex justify-between items-center py-1 border-b border-slate-100">
                  <div>
                    <span className="text-slate-500 text-xs font-medium block">Disaster Recovery Drill</span>
                    <span className="text-[10px] text-slate-400 block">Periodic restoration test</span>
                  </div>
                  <span className={`text-xs font-semibold ${isRestoreTested ? "text-emerald-700" : "text-slate-700"}`}>
                    {isRestoreTested ? "Tested & Verified" : "Not tested"}
                  </span>
                </div>

                <div className="flex justify-between items-center py-1">
                  <span className="text-slate-500 text-xs font-medium">Last Archive Size / Type</span>
                  <span className="text-xs font-semibold text-slate-900">
                    {formatBytes(backup?.lastBackupSize || 0)} ({backup?.lastBackupType || "N/A"})
                  </span>
                </div>
              </div>
            </div>

            {/* Error Detail Box if present */}
            {backup?.error && (
              <div className="mt-5 p-3.5 bg-rose-50 text-rose-900 text-xs rounded-xl border border-rose-200">
                <span className="font-semibold block mb-1">Latest Error Detail:</span>
                <p className="font-mono text-2xs break-all leading-relaxed">{backup.error}</p>
              </div>
            )}
          </>
        )}
      </div>

      {/* Phase H5: Notification Domain Operational Monitoring (SUPER_ADMIN only) */}
      {isSuperAdmin && (
        <NotificationOpsSection
          refreshSignal={opsRefreshSignal}
          onUnauthorized={() => router.replace("/admin/login")}
          onForbidden={(msg) => {
            setIsSuperAdmin(false);
            setAuthError(msg);
          }}
        />
      )}
    </div>
  );
}
