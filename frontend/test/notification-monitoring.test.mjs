import test from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { resolveMonitoringCardStates } from "../lib/monitoring-state.ts";
import { getInboxCategoryFilterOptions } from "../lib/notifications/types.ts";
import {
  canAcknowledgeDelivery,
  classifyOpsError,
  formatAlertObservedValue,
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
  getOverallHealthPresentation,
  getWorkerStatusPresentation,
  validateAcknowledgeReason,
} from "../lib/notifications/ops-state.ts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const monitoringPagePath = path.resolve(
  __dirname,
  "../app/admin/(dashboard)/monitoring/page.tsx",
);
const opsSectionPath = path.resolve(
  __dirname,
  "../components/admin/monitoring/NotificationOpsSection.tsx",
);
const ackModalPath = path.resolve(
  __dirname,
  "../components/admin/monitoring/AcknowledgeAmbiguousModal.tsx",
);
const opsApiPath = path.resolve(
  __dirname,
  "../lib/notifications/ops-api.ts",
);
const adminNavPath = path.resolve(
  __dirname,
  "../components/admin/admin-nav.ts",
);

test("Phase H5 — Null-safe operational metric formatters never coerce null to 0", () => {
  assert.strictEqual(formatNullableCount(null), "Not available");
  assert.strictEqual(formatNullableCount(undefined), "Not available");
  assert.strictEqual(formatNullableCount(Number.NaN), "Not available");
  assert.strictEqual(formatNullableCount(0), "0");
  assert.strictEqual(formatNullableCount(42), "42");

  assert.strictEqual(formatNullableSeconds(null), "Not available");
  assert.strictEqual(formatNullableSeconds(0), "0s");
  assert.strictEqual(formatNullableSeconds(125), "2m 5s");

  assert.strictEqual(formatNullableMs(null), "Not available");
  assert.strictEqual(formatNullableMs(0), "0 ms");
  assert.strictEqual(formatNullableMs(37), "37 ms");
});

test("Phase H5 — Ops timestamps display in America/New_York", () => {
  assert.strictEqual(formatOpsTimestamp(null), "Never");
  assert.strictEqual(formatOpsTimestamp(undefined, "Not available"), "Not available");
  assert.strictEqual(formatOpsTimestamp("not-a-date"), "Invalid timestamp");

  const formatted = formatOpsTimestamp("2026-11-28T15:30:00.000Z");
  assert.ok(formatted.includes("(America/New_York)"));
  assert.ok(formatted.includes("2026"));
});

test("Phase H5 — Overall health defaults to UNKNOWN when telemetry is missing or failed", () => {
  const loadingPres = getOverallHealthPresentation(null, null);
  assert.strictEqual(loadingPres.status, "UNKNOWN");
  assert.strictEqual(loadingPres.telemetryStatus, "UNAVAILABLE");
  assert.notStrictEqual(loadingPres.status, "HEALTHY");

  const errorPres = getOverallHealthPresentation(null, {
    kind: "unavailable",
    status: 500,
    message: "Backend error",
  });
  assert.strictEqual(errorPres.status, "UNKNOWN");
  assert.strictEqual(errorPres.telemetryStatus, "UNAVAILABLE");
  assert.strictEqual(errorPres.description, "Backend error");

  const partialSummaryPres = getOverallHealthPresentation(
    {
      overallStatus: "UNKNOWN",
      telemetryStatus: "PARTIAL_UNAVAILABLE",
      evaluatedAt: "2026-11-28T15:00:00.000Z",
      alerts: [],
      alertCounts: {
        critical: 0,
        warning: 0,
        healthy: 5,
        unknown: 3,
        disabled: 0,
        notConfigured: 0,
      },
      queues: {
        outbox: {
          counts: null,
          retryingPending: null,
          expiredClaimedLeases: null,
          oldestPendingAgeSeconds: null,
        },
        deliveries: {
          counts: null,
          failedLast1h: null,
          expiredClaimedLeases: null,
          ambiguousUnacknowledged: null,
        },
      },
      subscriptions: null,
      vapid: {
        configured: true,
        hasPublicKey: true,
        consecutiveAuthErrors: null,
        authErrors1h: null,
        recentAuthFailureActive: false,
      },
      smtp: { configured: false },
      workers: {
        outbox: {
          workerName: "outbox",
          enabled: true,
          running: true,
          status: "HEALTHY",
          disabledReason: null,
          lastPollAt: null,
          lastRunAt: null,
          lastSuccessAt: null,
          lastErrorAt: null,
          lastErrorCategory: null,
          lastErrorCode: null,
          consecutiveFailures: 0,
          lastDurationMs: null,
          currentBacklog: null,
          startedAt: null,
          stoppedAt: null,
          updatedAt: "2026-11-28T15:00:00.000Z",
          isRunning: false,
          isShuttingDown: false,
        },
        push: {
          workerName: "push",
          enabled: false,
          running: false,
          status: "NOT_CONFIGURED",
          disabledReason: "MISSING_VAPID_CONFIG",
          lastPollAt: null,
          lastRunAt: null,
          lastSuccessAt: null,
          lastErrorAt: null,
          lastErrorCategory: null,
          lastErrorCode: null,
          consecutiveFailures: 0,
          lastDurationMs: null,
          currentBacklog: null,
          startedAt: null,
          stoppedAt: null,
          updatedAt: "2026-11-28T15:00:00.000Z",
          isRunning: false,
          isShuttingDown: false,
        },
        retention: {
          workerName: "retention",
          enabled: false,
          running: false,
          status: "DISABLED",
          disabledReason: "ENV_FLAG",
          lastPollAt: null,
          lastRunAt: null,
          lastSuccessAt: null,
          lastErrorAt: null,
          lastErrorCategory: null,
          lastErrorCode: null,
          consecutiveFailures: 0,
          lastDurationMs: null,
          currentBacklog: null,
          startedAt: null,
          stoppedAt: null,
          updatedAt: "2026-11-28T15:00:00.000Z",
          isRunning: false,
          isShuttingDown: false,
        },
      },
    },
    null,
  );
  assert.strictEqual(partialSummaryPres.status, "UNKNOWN");
  assert.strictEqual(partialSummaryPres.telemetryStatus, "PARTIAL_UNAVAILABLE");
  assert.strictEqual(partialSummaryPres.telemetryLabel, "Telemetry Partial");
});

test("Phase H5 — Worker, Alert, and Retention tri-state backlog presentations", () => {
  const disabledWorker = getWorkerStatusPresentation({
    workerName: "retention",
    enabled: false,
    running: false,
    status: "DISABLED",
    disabledReason: "ENV_FLAG",
    lastPollAt: null,
    lastRunAt: null,
    lastSuccessAt: null,
    lastErrorAt: null,
    lastErrorCategory: null,
    lastErrorCode: null,
    consecutiveFailures: 0,
    lastDurationMs: null,
    currentBacklog: null,
    startedAt: null,
    stoppedAt: null,
    updatedAt: "2026-11-28T15:00:00.000Z",
    isRunning: false,
    isShuttingDown: false,
  });
  assert.strictEqual(disabledWorker.label, "DISABLED");
  assert.strictEqual(disabledWorker.tone, "disabled");
  assert.ok(disabledWorker.note?.includes("configuration flag"));

  const unconfWorker = getWorkerStatusPresentation({
    workerName: "push",
    enabled: false,
    running: false,
    status: "NOT_CONFIGURED",
    disabledReason: "MISSING_VAPID_CONFIG",
    lastPollAt: null,
    lastRunAt: null,
    lastSuccessAt: null,
    lastErrorAt: null,
    lastErrorCategory: null,
    lastErrorCode: null,
    consecutiveFailures: 0,
    lastDurationMs: null,
    currentBacklog: null,
    startedAt: null,
    stoppedAt: null,
    updatedAt: "2026-11-28T15:00:00.000Z",
    isRunning: false,
    isShuttingDown: false,
  });
  assert.strictEqual(unconfWorker.label, "NOT_CONFIGURED");
  assert.ok(unconfWorker.note?.includes("VAPID"));

  assert.strictEqual(
    getAlertStatusPresentation({
      code: "VAPID_AUTH_ERROR",
      metricName: "VAPID Auth Errors",
      status: "NOT_CONFIGURED",
      severity: "NONE",
      active: false,
      observedValue: null,
      warningThreshold: 1,
      criticalThreshold: 3,
      unit: "occurrences",
      message: "VAPID not configured",
      evaluatedAt: "2026-11-28T15:00:00.000Z",
      triggeredAt: null,
    }).label,
    "NOT_CONFIGURED",
  );
  assert.strictEqual(
    formatAlertObservedValue({
      code: "OUTBOX_OLDEST_PENDING_AGE",
      metricName: "Oldest Pending Age",
      status: "WARNING",
      severity: "WARNING",
      active: true,
      observedValue: 195,
      warningThreshold: 120,
      criticalThreshold: 300,
      unit: "seconds",
      message: "Pending age elevated",
      evaluatedAt: "2026-11-28T15:00:00.000Z",
      triggeredAt: "2026-11-28T15:00:00.000Z",
    }),
    "3m 15s",
  );

  // Tri-state retention backlog must never flatten null to false
  assert.strictEqual(formatRetentionBacklogFlag(true).label, "Backlog remaining");
  assert.strictEqual(formatRetentionBacklogFlag(false).label, "No backlog remaining");
  assert.strictEqual(formatRetentionBacklogFlag(null).label, "Unknown");
  assert.strictEqual(formatRetentionBacklogFlag(undefined).label, "Unknown");

  assert.strictEqual(
    formatRetentionExecutionStatus("BATCH_LIMIT_REACHED").label,
    "Batch Limit Reached",
  );
});

test("Phase H5 — Ambiguous delivery classification, acknowledge gating, and reason validation", () => {
  const unackAmbiguous = {
    id: "del-1",
    notificationId: "notif-1",
    eventType: "APPOINTMENT_CREATED",
    category: "APPOINTMENT",
    status: "FAILED",
    isAmbiguous: true,
    isAcknowledged: false,
    failureClassification: "AMBIGUOUS_DELIVERY",
    leaseExpired: false,
    attemptCount: 1,
    maxAttempts: 3,
    responseStatusCode: null,
    errorCategory: "TIMEOUT",
    sanitizedError: "Provider request timed out after socket write",
    subscriptionStatus: "ACTIVE",
    deviceLabel: "Front Desk Chrome",
    endpointHost: "fcm.googleapis.com",
    endpointSuffix: "a1b2c3",
    recipientRole: "SUPER_ADMIN",
    createdAt: "2026-11-28T14:00:00.000Z",
    lastAttemptAt: "2026-11-28T14:00:02.000Z",
    nextAttemptAt: null,
    claimExpiresAt: null,
    finalizedAt: "2026-11-28T14:00:02.000Z",
  };

  assert.strictEqual(canAcknowledgeDelivery(unackAmbiguous), true);
  assert.strictEqual(
    getDeliveryBadgePresentation(unackAmbiguous).label,
    "AMBIGUOUS DELIVERY",
  );
  assert.strictEqual(
    formatMaskedDeliveryTarget(unackAmbiguous),
    "fcm.googleapis.com (...a1b2c3)",
  );

  const ackedAmbiguous = { ...unackAmbiguous, isAcknowledged: true };
  assert.strictEqual(canAcknowledgeDelivery(ackedAmbiguous), false);
  assert.strictEqual(
    getDeliveryBadgePresentation(ackedAmbiguous).label,
    "AMBIGUOUS (ACKNOWLEDGED)",
  );

  const standardFailed = {
    ...unackAmbiguous,
    isAmbiguous: false,
    isAcknowledged: false,
    failureClassification: "FAILED",
  };
  assert.strictEqual(canAcknowledgeDelivery(standardFailed), false);
  assert.strictEqual(getDeliveryBadgePresentation(standardFailed).label, "FAILED");

  // Reason validation (5-300 chars after trim)
  assert.strictEqual(validateAcknowledgeReason("    ").valid, false);
  assert.strictEqual(validateAcknowledgeReason(" ok ").valid, false);
  assert.strictEqual(validateAcknowledgeReason("  valid  ").valid, true);
  assert.strictEqual(validateAcknowledgeReason("x".repeat(300)).valid, true);
  assert.strictEqual(validateAcknowledgeReason("x".repeat(301)).valid, false);
});

test("Phase H5 — Error classification & resolveMonitoringCardStates handle ApiError 401/403/409/429 cleanly", () => {
  const err401 = { status: 401, message: "You do not have permission to perform this action. Please log in again." };
  const err403 = { status: 403, message: "You do not have permission to perform this action. Please log in again." };
  const err409 = { status: 409, message: "Already acknowledged" };
  const err429 = { status: 429, message: "Too many requests" };
  const err500 = { status: 500, message: "Internal Server Error" };

  assert.strictEqual(classifyOpsError(err401).kind, "unauthorized");
  assert.strictEqual(classifyOpsError(err403).kind, "forbidden");
  assert.strictEqual(classifyOpsError(err409).kind, "conflict");
  assert.strictEqual(classifyOpsError(err429).kind, "rate_limited");
  assert.strictEqual(classifyOpsError(err500).kind, "unavailable");

  const resolved = resolveMonitoringCardStates(
    { status: "rejected", reason: err403 },
    { status: "fulfilled", value: {} },
    { status: "fulfilled", value: {} },
  );
  assert.ok(resolved.authError?.includes("Super Admin access required"));
});

test("Phase H5 — UI/Security invariants (Select standard, ConfirmModal, SUPER_ADMIN gate, no manual retention/resend)", () => {
  const opsSection = fs.readFileSync(opsSectionPath, "utf-8");
  const ackModal = fs.readFileSync(ackModalPath, "utf-8");
  const monitoringPage = fs.readFileSync(monitoringPagePath, "utf-8");
  const opsApi = fs.readFileSync(opsApiPath, "utf-8");
  const adminNav = fs.readFileSync(adminNavPath, "utf-8");

  // 1. Strict AGENTS.md Rule 18: use centralized Select, never raw <select>
  assert.ok(opsSection.includes('from "../../ui/Select"'));
  assert.ok(/<Select[\s>]/.test(opsSection), "Must render centralized <Select> component");
  assert.ok(!/<select[\s>]/.test(opsSection), "Must not use raw HTML <select> elements");

  // 2. Strict ConfirmModal usage & duplicate-delivery / non-resend warnings
  assert.ok(ackModal.includes('from "../../ui/ConfirmModal"'));
  assert.ok(ackModal.includes("does NOT resend"));
  assert.ok(ackModal.includes("provider may have already received"));

  // 3. No manual retention trigger & no push retry/resend action anywhere
  assert.ok(!opsApi.includes("/resend") && !opsApi.includes("/retry"));
  assert.ok(!opsApi.includes("retention/run") && !opsApi.includes("cleanup"));
  assert.ok(!/Resend|Retry Push|Run Cleanup|Trigger Retention/i.test(opsSection));
  assert.ok(!/!important/.test(opsSection) && !/!important/.test(ackModal));

  // 4. Role enforcement in admin-nav & monitoring page
  assert.ok(
    adminNav.includes('/admin/monitoring') && adminNav.includes('SUPER_ADMIN'),
    "Sidebar navigation must restrict /admin/monitoring to SUPER_ADMIN",
  );
  assert.ok(
    monitoringPage.includes('/api/auth/me') &&
      monitoringPage.includes('SUPER_ADMIN') &&
      monitoringPage.includes('NotificationOpsSection'),
    "Monitoring page must verify SUPER_ADMIN role before loading notification ops",
  );

  // 5. SYSTEM inbox filter hidden for non-SUPER_ADMIN roles
  const superAdminOpts = getInboxCategoryFilterOptions("SUPER_ADMIN").map((o) => o.value);
  const adminOpts = getInboxCategoryFilterOptions("ADMIN").map((o) => o.value);
  const managerOpts = getInboxCategoryFilterOptions("MANAGER").map((o) => o.value);
  assert.ok(superAdminOpts.includes("SYSTEM"));
  assert.ok(!adminOpts.includes("SYSTEM"));
  assert.ok(!managerOpts.includes("SYSTEM"));

  const notificationsPage = fs.readFileSync(
    path.resolve(__dirname, "../app/admin/(dashboard)/notifications/page.tsx"),
    "utf-8",
  );
  assert.ok(notificationsPage.includes("getInboxCategoryFilterOptions"));

  // 6. Operational event severity parity with backend DTO (WARN/DEBUG/INFO/ERROR) & event pagination
  assert.strictEqual(getEventSeverityTone("WARN"), "warning");
  assert.strictEqual(getEventSeverityTone("ERROR"), "critical");
  assert.strictEqual(getEventSeverityTone("INFO"), "neutral");
  assert.strictEqual(getEventSeverityTone("DEBUG"), "neutral");
  assert.ok(opsSection.includes('{ value: "WARN", label: "WARN" }'));
  assert.ok(!opsSection.includes('{ value: "WARNING", label: "WARNING" }'));
  assert.ok(opsSection.includes("EVENTS_PAGE_SIZE"));
});
