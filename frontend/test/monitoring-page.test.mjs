import test from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  formatTimestamp,
  getBackupHeaderState,
  getLatestRunExecutionBadge,
  getFreshnessBadge,
  resolveMonitoringCardStates,
} from "../lib/monitoring-state.ts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const monitoringPagePath = path.resolve(
  __dirname,
  "../app/admin/(dashboard)/monitoring/page.tsx",
);

const monitoringStatePath = path.resolve(
  __dirname,
  "../lib/monitoring-state.ts",
);

test("Monitoring Dashboard - Source Code & Component Presence", () => {
  assert.ok(fs.existsSync(monitoringPagePath), "Monitoring page.tsx must exist");
  assert.ok(fs.existsSync(monitoringStatePath), "Monitoring state helper must exist");
  const content = fs.readFileSync(monitoringPagePath, "utf-8");

  // Verify Required Imports
  assert.ok(content.includes("AdminPageHeader"), "Must import AdminPageHeader");
  assert.ok(content.includes("fetchApi"), "Must import fetchApi");
  assert.ok(content.includes("AlertTriangle"), "Must import AlertTriangle icon");
  assert.ok(content.includes("CheckCircle"), "Must import CheckCircle icon");
  assert.ok(content.includes("Clock"), "Must import Clock icon");
  assert.ok(content.includes("ShieldAlert"), "Must import ShieldAlert icon");
  assert.ok(content.includes("Info"), "Must import Info icon");
  assert.ok(content.includes("getBackupHeaderState"), "Must use getBackupHeaderState");
  assert.ok(content.includes("getLatestRunExecutionBadge"), "Must use getLatestRunExecutionBadge");
  assert.ok(content.includes("getFreshnessBadge"), "Must use getFreshnessBadge");
});

test("Monitoring Dashboard - BackupData Contract Alignment", () => {
  const content = fs.existsSync(monitoringStatePath)
    ? fs.readFileSync(monitoringStatePath, "utf-8")
    : fs.readFileSync(monitoringPagePath, "utf-8");

  // Verify Contract Interface Keys
  assert.ok(content.includes("remoteConfigured?: boolean"), "Must support remoteConfigured");
  assert.ok(content.includes("remoteUploaded?: boolean"), "Must support remoteUploaded");
  assert.ok(content.includes("remoteVerified?: boolean"), "Must support remoteVerified");
  assert.ok(content.includes("restoreTested?: boolean"), "Must support restoreTested");
  assert.ok(content.includes("latestRunStatus?: string"), "Must support latestRunStatus");
  assert.ok(content.includes("freshness?:"), "Must support freshness field");
  assert.ok(content.includes("isStale?: boolean"), "Must support isStale flag");
  assert.ok(content.includes("isFresh?: boolean"), "Must support isFresh flag");
});

test("Monitoring Dashboard - Truthful Backup State Representations", () => {
  const content = fs.readFileSync(monitoringPagePath, "utf-8");
  const stateContent = fs.readFileSync(monitoringStatePath, "utf-8");

  // 1. Unconfigured State
  assert.ok(
    stateContent.includes("Remote Storage: Not Configured"),
    "Must display 'Remote Storage: Not Configured' badge when B2 is unset",
  );
  assert.ok(
    content.includes("Remote Backup to Backblaze B2 is Not Configured"),
    "Must display warning banner when remote backup is unconfigured",
  );

  // 2. Local-Only Run State
  assert.ok(
    stateContent.includes("Local Dump Only"),
    "Must explicitly label local-only execution as 'Local Dump Only'",
  );
  assert.ok(
    content.includes("Local dumps alone do not provide off-site disaster recovery"),
    "Must clearly explain that local dumps do not provide remote disaster recovery",
  );

  // 3. Failed State
  assert.ok(
    stateContent.includes("Remote Backup: Failed"),
    "Must display 'Remote Backup: Failed' when latest run failed",
  );

  // 4. Remote Upload Success with Unverified State
  assert.ok(
    stateContent.includes("Remote Backup: Uploaded (Unverified)"),
    "Must mark successful upload as unverified until remote probe confirms it",
  );
});

test("Monitoring Dashboard - Independent Verification and Restore States", () => {
  const content = fs.readFileSync(monitoringPagePath, "utf-8");

  // Remote verification status
  assert.ok(
    content.includes("Remote Object Verification"),
    "Must have dedicated 'Remote Object Verification' metric",
  );
  assert.ok(
    content.includes('"Verified in Bucket" : "Unverified"'),
    "Must default to 'Unverified' unless explicitly verified by remote probe",
  );
  assert.ok(
    content.includes("Direct probe of B2 bucket"),
    "Must explain that remote verification requires direct probe of B2 bucket",
  );

  // Disaster restore drill status
  assert.ok(
    content.includes("Disaster Recovery Drill"),
    "Must have dedicated 'Disaster Recovery Drill' metric",
  );
  assert.ok(
    content.includes('"Tested & Verified" : "Not tested"'),
    "Must default to 'Not tested' unless restore drill was executed",
  );
  assert.ok(
    content.includes("Periodic restoration test"),
    "Must explain that restore capability requires periodic restoration test",
  );
});

test("Monitoring Dashboard - Freshness & 30-Hour Threshold Handling", () => {
  const content = fs.readFileSync(monitoringPagePath, "utf-8");
  const stateContent = fs.readFileSync(monitoringStatePath, "utf-8");

  assert.ok(
    content.includes("Freshness (30h Rule)"),
    "Must display Freshness with 30-hour threshold indicator",
  );
  assert.ok(
    content.includes("Alerts if last success &gt;30 hours old") || content.includes("Alerts if last success >30 hours old"),
    "Must document 30-hour staleness threshold",
  );
  assert.ok(
    stateContent.includes("Fresh (<30h)"),
    "Must render 'Fresh (<30h)' badge for recent backups",
  );
  assert.ok(
    stateContent.includes("Stale (>30h)"),
    "Must render 'Stale (>30h)' badge for overdue backups",
  );
  assert.ok(
    stateContent.includes("Invalid Date"),
    "Must render 'Invalid Date' badge for malformed timestamps",
  );
});

test("Monitoring Dashboard - Direct Unit Tests for formatTimestamp", () => {
  // 1. Missing timestamp
  assert.strictEqual(formatTimestamp(null), "Never");
  assert.strictEqual(formatTimestamp(undefined), "Never");
  assert.strictEqual(formatTimestamp(""), "Never");
  assert.strictEqual(formatTimestamp("   "), "Never");

  // 2. Invalid timestamp
  assert.strictEqual(formatTimestamp("invalid-date-string"), "Invalid timestamp");

  // 3. Valid timestamp with explicit timezone override
  const utcResult = formatTimestamp("2026-10-17T15:00:00.000Z", "UTC");
  assert.ok(utcResult !== "Never");
  assert.ok(utcResult !== "Invalid timestamp");
  assert.ok(utcResult.includes("(UTC)"), "Must include explicit (UTC) label");
  assert.ok(utcResult.includes("2026"), "Must format year");

  // 4. Valid timestamp with system resolved timezone
  const localResult = formatTimestamp("2026-10-17T15:00:00.000Z");
  assert.ok(localResult.includes("("), "Must include timezone opening parenthesis");
  assert.ok(localResult.includes(")"), "Must include timezone closing parenthesis");
});

test("Monitoring Dashboard - Development Environment Caveat", () => {
  const content = fs.readFileSync(monitoringPagePath, "utf-8");

  assert.ok(
    content.includes("Development Environment Notice"),
    "Must display Development Environment Notice banner",
  );
  assert.ok(
    content.includes("local Windows / Docker Desktop host"),
    "Must explain that metrics reflect local Windows/Docker Desktop host",
  );
  assert.ok(
    content.includes("4 GB RAM, 2 vCPU, 30 GB SSD"),
    "Must mention target VPS thresholds for future production comparison",
  );
  assert.ok(
    content.includes("verified upon deployment to the production Linux VPS"),
    "Must clarify thresholds are verified on production Linux VPS",
  );
});

test("Phase 2B.2 State Precedence & Safety Edge Cases", async (t) => {
  await t.test("Case 1: LOCAL_ONLY with remoteConfigured: true and previous fresh remote success", () => {
    const payload = {
      remoteConfigured: true,
      latestRunStatus: "LOCAL_ONLY",
      status: "LOCAL_ONLY",
      remoteUploaded: false,
      lastSuccessAt: "2026-10-18T10:00:00.000Z",
      freshness: "FRESH",
      isFresh: true,
      isStale: false,
    };
    const header = getBackupHeaderState(payload);
    const latestRun = getLatestRunExecutionBadge(payload);
    const freshness = getFreshnessBadge(payload);

    assert.strictEqual(header.label, "Latest Run: Local Dump Only");
    assert.strictEqual(header.colorScheme, "amber");
    assert.strictEqual(latestRun.label, "Local Dump Only");
    assert.strictEqual(latestRun.colorScheme, "amber");
    assert.strictEqual(freshness.label, "Fresh (<30h)");
    assert.strictEqual(freshness.colorScheme, "emerald");
  });

  await t.test("Case 2: FAILED with remoteUploaded: true (conflicting failure precedence)", () => {
    const payload = {
      remoteConfigured: true,
      latestRunStatus: "FAILED",
      status: "FAILED",
      remoteUploaded: true,
      lastFailureAt: "2026-10-18T10:00:00.000Z",
      error: "Upload failed during integrity verification",
    };
    const header = getBackupHeaderState(payload);
    const latestRun = getLatestRunExecutionBadge(payload);

    assert.strictEqual(header.label, "Remote Backup: Failed");
    assert.strictEqual(header.colorScheme, "red");
    assert.strictEqual(latestRun.label, "Failed");
    assert.strictEqual(latestRun.colorScheme, "red");
    assert.notStrictEqual(latestRun.label, "Remote Upload Succeeded");
  });

  await t.test("Case 3: Missing last-success timestamp", () => {
    const payload = {
      remoteConfigured: true,
      latestRunStatus: "NONE",
      status: "UNKNOWN",
      remoteUploaded: false,
      lastSuccessAt: null,
      freshness: "MISSING",
      isFresh: false,
      isStale: true,
    };
    const header = getBackupHeaderState(payload);
    const latestRun = getLatestRunExecutionBadge(payload);
    const freshness = getFreshnessBadge(payload);

    assert.strictEqual(header.label, "Remote Backup: Not Run");
    assert.strictEqual(latestRun.label, "Not Run");
    assert.strictEqual(freshness.label, "Missing");
    assert.notStrictEqual(header.label, "Remote Backup: Stale (>30h)");
  });

  await t.test("Case 4: Invalid timestamp", () => {
    const payload = {
      remoteConfigured: true,
      latestRunStatus: "SUCCESS",
      remoteUploaded: true,
      lastSuccessAt: "not-a-valid-date",
      freshness: "INVALID",
      isFresh: false,
      isStale: true,
    };
    const header = getBackupHeaderState(payload);
    const freshness = getFreshnessBadge(payload);

    assert.strictEqual(header.label, "Remote Backup: Invalid Date");
    assert.strictEqual(header.colorScheme, "red");
    assert.strictEqual(freshness.label, "Invalid Date");
    assert.strictEqual(freshness.colorScheme, "red");
  });

  await t.test("Case 5: Stale remote success (>30h)", () => {
    const payload = {
      remoteConfigured: true,
      latestRunStatus: "SUCCESS",
      remoteUploaded: true,
      lastSuccessAt: "2026-10-15T00:00:00.000Z",
      freshness: "STALE",
      isFresh: false,
      isStale: true,
    };
    const header = getBackupHeaderState(payload);
    const freshness = getFreshnessBadge(payload);

    assert.strictEqual(header.label, "Remote Backup: Stale (>30h)");
    assert.strictEqual(header.colorScheme, "amber");
    assert.strictEqual(freshness.label, "Stale (>30h)");
    assert.strictEqual(freshness.colorScheme, "amber");
  });

  await t.test("Case 6: Successful upload but unverified and restore untested", () => {
    const payload = {
      remoteConfigured: true,
      latestRunStatus: "SUCCESS",
      remoteUploaded: true,
      remoteVerified: false,
      restoreTested: false,
      lastSuccessAt: "2026-10-18T12:00:00.000Z",
      freshness: "FRESH",
      isFresh: true,
      isStale: false,
    };
    const header = getBackupHeaderState(payload);
    const latestRun = getLatestRunExecutionBadge(payload);

    assert.strictEqual(header.label, "Remote Backup: Uploaded (Unverified)");
    assert.strictEqual(header.colorScheme, "emerald");
    assert.strictEqual(latestRun.label, "Remote Upload Succeeded");
    assert.strictEqual(latestRun.colorScheme, "emerald");
  });

  await t.test("Case 7: Unknown or legacy status without explicit remoteUploaded: true", () => {
    const payload = {
      remoteConfigured: true,
      status: "OK", // legacy status without remoteUploaded
      remoteUploaded: false,
      latestRunStatus: "UNKNOWN",
      lastSuccessAt: null,
      freshness: "MISSING",
      isFresh: false,
      isStale: true,
    };
    const header = getBackupHeaderState(payload);
    const latestRun = getLatestRunExecutionBadge(payload);

    assert.strictEqual(header.label, "Remote Backup: Not Run");
    assert.strictEqual(latestRun.label, "Not Run");
    assert.notStrictEqual(latestRun.label, "Remote Upload Succeeded");
  });
});

test("Phase B - Partial-Failure Resilience & resolveMonitoringCardStates", async (t) => {
  const mockHealth = { status: "up", components: { database: "up" } };
  const mockResources = {
    cpu: { loadavg: [0.5, 0.4, 0.3], cores: 2 },
    memory: { total: 2048, free: 512, available: 1536, usedPercent: 25, source: "procfs" },
    disk: { total: 1000, free: 500, usedPercent: 50 },
    processUptime: 3600,
  };
  const mockBackup = {
    configured: true,
    remoteConfigured: true,
    remoteUploaded: true,
    status: "OK",
    freshness: "FRESH",
  };

  await t.test("All three APIs succeed: all cards receive data with zero errors", () => {
    const healthResult = { status: "fulfilled", value: mockHealth };
    const resourcesResult = { status: "fulfilled", value: mockResources };
    const backupResult = { status: "fulfilled", value: mockBackup };

    const resolved = resolveMonitoringCardStates(healthResult, resourcesResult, backupResult);

    assert.strictEqual(resolved.authError, null);
    assert.deepStrictEqual(resolved.health.data, mockHealth);
    assert.strictEqual(resolved.health.error, null);
    assert.deepStrictEqual(resolved.resources.data, mockResources);
    assert.strictEqual(resolved.resources.error, null);
    assert.deepStrictEqual(resolved.backup.data, mockBackup);
    assert.strictEqual(resolved.backup.error, null);
  });

  await t.test("Health fails, resources and backup succeed: health card receives error, other cards preserve data", () => {
    const healthResult = {
      status: "rejected",
      reason: new Error("500 Internal Server Error: Database down"),
    };
    const resourcesResult = { status: "fulfilled", value: mockResources };
    const backupResult = { status: "fulfilled", value: mockBackup };

    const resolved = resolveMonitoringCardStates(healthResult, resourcesResult, backupResult);

    assert.strictEqual(resolved.authError, null);
    assert.strictEqual(resolved.health.data, null);
    assert.ok(resolved.health.error.includes("500 Internal Server Error"));
    assert.deepStrictEqual(resolved.resources.data, mockResources);
    assert.strictEqual(resolved.resources.error, null);
    assert.deepStrictEqual(resolved.backup.data, mockBackup);
    assert.strictEqual(resolved.backup.error, null);
  });

  await t.test("Resources fails, health and backup succeed: resources receives error, health and backup preserve data", () => {
    const healthResult = { status: "fulfilled", value: mockHealth };
    const resourcesResult = {
      status: "rejected",
      reason: new Error("503 Service Unavailable: /proc unmounted"),
    };
    const backupResult = { status: "fulfilled", value: mockBackup };

    const resolved = resolveMonitoringCardStates(healthResult, resourcesResult, backupResult);

    assert.strictEqual(resolved.authError, null);
    assert.deepStrictEqual(resolved.health.data, mockHealth);
    assert.strictEqual(resolved.health.error, null);
    assert.strictEqual(resolved.resources.data, null);
    assert.ok(resolved.resources.error.includes("503 Service Unavailable"));
    assert.deepStrictEqual(resolved.backup.data, mockBackup);
    assert.strictEqual(resolved.backup.error, null);
  });

  await t.test("Backup fails, health and resources succeed: backup receives error, health and resources preserve data", () => {
    const healthResult = { status: "fulfilled", value: mockHealth };
    const resourcesResult = { status: "fulfilled", value: mockResources };
    const backupResult = {
      status: "rejected",
      reason: new Error("Failed to read backup status: ENOENT"),
    };

    const resolved = resolveMonitoringCardStates(healthResult, resourcesResult, backupResult);

    assert.strictEqual(resolved.authError, null);
    assert.deepStrictEqual(resolved.health.data, mockHealth);
    assert.strictEqual(resolved.health.error, null);
    assert.deepStrictEqual(resolved.resources.data, mockResources);
    assert.strictEqual(resolved.resources.error, null);
    assert.strictEqual(resolved.backup.data, null);
    assert.ok(resolved.backup.error.includes("Failed to read backup status"));
  });

  await t.test("All three APIs fail: each card receives its own error cleanly without crashing", () => {
    const healthResult = { status: "rejected", reason: new Error("Health offline") };
    const resourcesResult = { status: "rejected", reason: new Error("Resources offline") };
    const backupResult = { status: "rejected", reason: new Error("Backup offline") };

    const resolved = resolveMonitoringCardStates(healthResult, resourcesResult, backupResult);

    assert.strictEqual(resolved.authError, null);
    assert.strictEqual(resolved.health.data, null);
    assert.strictEqual(resolved.health.error, "Health offline");
    assert.strictEqual(resolved.resources.data, null);
    assert.strictEqual(resolved.resources.error, "Resources offline");
    assert.strictEqual(resolved.backup.data, null);
    assert.strictEqual(resolved.backup.error, "Backup offline");
  });

  await t.test("403 Forbidden or 401 Unauthorized triggers page authError", () => {
    const healthResult = { status: "fulfilled", value: mockHealth };
    const resourcesResult = { status: "fulfilled", value: mockResources };
    const backupResult = {
      status: "rejected",
      reason: new Error("HTTP 403 Forbidden: Super Admin required"),
    };

    const resolved = resolveMonitoringCardStates(healthResult, resourcesResult, backupResult);

    assert.ok(resolved.authError !== null);
    assert.ok(resolved.authError.includes("Super Admin access required"));
  });
});

test("Phase B - Monitoring Page Error Isolation, Memory Scopes, and Polling Lifecycle", () => {
  const content = fs.readFileSync(monitoringPagePath, "utf-8");

  // 1. Error isolation via Promise.allSettled and card states
  assert.ok(
    content.includes("Promise.allSettled"),
    "Must fetch telemetry with Promise.allSettled to isolate card failures",
  );
  assert.ok(
    content.includes("resolveMonitoringCardStates"),
    "Must resolve settled results through pure state helper",
  );
  assert.ok(
    content.includes("healthError") && content.includes("Health Check Unavailable"),
    "Must render card-level error alert for health check failure",
  );
  assert.ok(
    content.includes("resourcesError") && content.includes("Resource Telemetry Unavailable"),
    "Must render card-level error alert for server resource failure",
  );
  assert.ok(
    content.includes("resourcesError") && content.includes("Disk Telemetry Unavailable"),
    "Must render card-level error alert for disk storage failure",
  );
  assert.ok(
    content.includes("backupError") && content.includes("Backup Status Telemetry Unavailable"),
    "Must render card-level error alert for backup failure",
  );

  // 2. Truthful RAM scope distinction
  assert.ok(
    content.includes("Host VPS Mem Used") || content.includes("Host Mem Used"),
    "Must distinguish host/VPS memory from container memory",
  );
  assert.ok(
    content.includes("Node Process (RSS)"),
    "Must explicitly label process RSS memory",
  );

  // 3. Polling lifecycle and cleanup
  assert.ok(
    content.includes("setInterval") && content.includes("60000"),
    "Must maintain 60-second polling interval",
  );
  assert.ok(
    content.includes("visibilitychange"),
    "Must monitor tab visibility change",
  );
  assert.ok(
    content.includes("clearInterval(interval)"),
    "Must clean up interval on unmount",
  );
  assert.ok(
    content.includes("removeEventListener"),
    "Must remove visibilitychange listener on unmount",
  );
});
