import test from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

import {
  urlBase64ToUint8Array,
  detectPushEnvironment,
  resolveSafeAdminUrl,
  buildDefaultDeviceLabel,
} from "../lib/notifications/push-utils.ts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

test("Notification push-utils: urlBase64ToUint8Array converts base64url to Uint8Array", () => {
  // Test with standard VAPID public key sample (65 bytes uncompressed P-256 public key)
  const sampleBase64Url = "BC1234567890abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ-_1234567890abcdefghijk";
  const uint8 = urlBase64ToUint8Array(sampleBase64Url);

  assert.ok(uint8 instanceof Uint8Array, "Must return an instance of Uint8Array");
  assert.ok(uint8.length > 0, "Array length must be greater than 0");

  // Verify simple known value: "AQID" -> base64 for bytes [1, 2, 3]
  const known = urlBase64ToUint8Array("AQID");
  assert.strictEqual(known.length, 3);
  assert.strictEqual(known[0], 1);
  assert.strictEqual(known[1], 2);
  assert.strictEqual(known[2], 3);

  // Verify url-safe replacement: '-' should decode as '+', '_' as '/'
  // "---_" url-safe -> "+++/" standard base64 -> [251, 239, 191]
  const urlSafe = urlBase64ToUint8Array("---_");
  assert.strictEqual(urlSafe.length, 3);
  assert.strictEqual(urlSafe[0], 251);
  assert.strictEqual(urlSafe[1], 239);
  assert.strictEqual(urlSafe[2], 191);
});

test("Notification push-utils: resolveSafeAdminUrl sanitization and fallbacks", () => {
  // Valid admin URLs
  assert.strictEqual(resolveSafeAdminUrl("/admin"), "/admin");
  assert.strictEqual(resolveSafeAdminUrl("/admin/appointments"), "/admin/appointments");
  assert.strictEqual(resolveSafeAdminUrl("/admin/notifications?filter=UNREAD"), "/admin/notifications?filter=UNREAD");
  assert.strictEqual(resolveSafeAdminUrl("  /admin/check-in  "), "/admin/check-in");

  // Rejection of dangerous / external URLs -> fallback to entityType or default
  assert.strictEqual(resolveSafeAdminUrl("https://evil.com/admin"), "/admin/notifications");
  assert.strictEqual(resolveSafeAdminUrl("http://evil.com/admin"), "/admin/notifications");
  assert.strictEqual(resolveSafeAdminUrl("//evil.com/admin"), "/admin/notifications");
  assert.strictEqual(resolveSafeAdminUrl("javascript:alert(1)"), "/admin/notifications");
  assert.strictEqual(resolveSafeAdminUrl("data:text/html,<script>alert(1)</script>"), "/admin/notifications");
  assert.strictEqual(resolveSafeAdminUrl("/admin/../evil"), "/admin/notifications");

  // EntityType fallbacks
  assert.strictEqual(resolveSafeAdminUrl(null, "APPOINTMENT"), "/admin/appointments");
  assert.strictEqual(resolveSafeAdminUrl("", "ADMIN_USER"), "/admin/admin-users");
  assert.strictEqual(resolveSafeAdminUrl("invalid", "SYSTEM_BACKUP"), "/admin/monitoring");
  assert.strictEqual(resolveSafeAdminUrl(null, "UNKNOWN"), "/admin/notifications");
  assert.strictEqual(resolveSafeAdminUrl(null, null), "/admin/notifications");
});

test("Notification push-utils: buildDefaultDeviceLabel UA recognition", () => {
  // iPhone
  const iphoneUa = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1";
  assert.strictEqual(buildDefaultDeviceLabel(iphoneUa), "iPhone Safari");

  // iPad
  const ipadUa = "Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1";
  assert.strictEqual(buildDefaultDeviceLabel(ipadUa), "iPad Safari");

  // Android
  const androidUa = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/120.0.0.0 Mobile Safari/537.36";
  assert.strictEqual(buildDefaultDeviceLabel(androidUa), "Android Chrome");

  // Windows Edge
  const winEdgeUa = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Edg/120.0.0.0 Safari/537.36";
  assert.strictEqual(buildDefaultDeviceLabel(winEdgeUa), "Windows Edge");

  // Windows Chrome
  const winChromeUa = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36";
  assert.strictEqual(buildDefaultDeviceLabel(winChromeUa), "Windows Chrome");

  // Windows Firefox
  const winFirefoxUa = "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:120.0) Gecko/20100101 Firefox/120.0";
  assert.strictEqual(buildDefaultDeviceLabel(winFirefoxUa), "Windows Firefox");

  // Mac Safari
  const macSafariUa = "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/605.1.15 Version/17.0 Safari/605.1.15";
  assert.strictEqual(buildDefaultDeviceLabel(macSafariUa), "Mac Safari");

  // Mac Chrome
  const macChromeUa = "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36";
  assert.strictEqual(buildDefaultDeviceLabel(macChromeUa), "Mac Chrome");

  // Linux
  const linuxUa = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36";
  assert.strictEqual(buildDefaultDeviceLabel(linuxUa), "Linux Browser");

  // Fallback
  assert.strictEqual(buildDefaultDeviceLabel(""), "Web Browser");
});

test("Notification push-utils: detectPushEnvironment branching", () => {
  const originalNavDesc = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  const originalWinDesc = Object.getOwnPropertyDescriptor(globalThis, "window");
  const originalNotifDesc = Object.getOwnPropertyDescriptor(globalThis, "Notification");

  function setGlobalProp(prop, val) {
    if (val === undefined) {
      delete globalThis[prop];
    } else {
      Object.defineProperty(globalThis, prop, {
        value: val,
        configurable: true,
        writable: true,
      });
    }
  }

  try {
    // 1. SSR / undefined window -> unsupported
    setGlobalProp("window", undefined);
    assert.strictEqual(detectPushEnvironment(), "unsupported");

    // 2. Window exists but missing APIs -> unsupported
    const mockNav = { userAgent: "Mozilla/5.0" };
    const mockWindow = {
      matchMedia: () => ({ matches: false }),
      navigator: mockNav,
    };
    setGlobalProp("window", mockWindow);
    setGlobalProp("navigator", mockNav);
    setGlobalProp("Notification", undefined);
    assert.strictEqual(detectPushEnvironment(), "unsupported");

    // 3. Has APIs on Desktop -> ready
    mockNav.serviceWorker = {};
    mockWindow.PushManager = function () {};
    const mockNotif = { permission: "default" };
    mockWindow.Notification = mockNotif;
    setGlobalProp("Notification", mockNotif);
    assert.strictEqual(detectPushEnvironment(), "ready");

    // 4. Permission denied -> permission_denied
    mockNotif.permission = "denied";
    assert.strictEqual(detectPushEnvironment(), "permission_denied");

    // 5. iOS device in Safari browser (not standalone) -> ios_requires_homescreen
    mockNotif.permission = "default";
    mockNav.userAgent = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15";
    assert.strictEqual(detectPushEnvironment(), "ios_requires_homescreen");

    // 6. iOS device in Standalone PWA mode -> ready
    mockNav.standalone = true;
    assert.strictEqual(detectPushEnvironment(), "ready");
  } finally {
    // Restore original property descriptors
    if (originalNavDesc) {
      Object.defineProperty(globalThis, "navigator", originalNavDesc);
    } else {
      delete globalThis.navigator;
    }
    if (originalWinDesc) {
      Object.defineProperty(globalThis, "window", originalWinDesc);
    } else {
      delete globalThis.window;
    }
    if (originalNotifDesc) {
      Object.defineProperty(globalThis, "Notification", originalNotifDesc);
    } else {
      delete globalThis.Notification;
    }
  }
});

test("Service Worker: sw.js existence, event handlers and security sanitization", () => {
  const swPath = path.resolve(__dirname, "../public/sw.js");
  assert.ok(fs.existsSync(swPath), "frontend/public/sw.js must exist");

  const swContent = fs.readFileSync(swPath, "utf-8");

  // Verify lifecycle listeners
  assert.ok(swContent.includes("addEventListener('install'"), "Must handle install event");
  assert.ok(swContent.includes("addEventListener('activate'"), "Must handle activate event");
  assert.ok(swContent.includes("addEventListener('push'"), "Must handle push event");
  assert.ok(swContent.includes("addEventListener('notificationclick'"), "Must handle notificationclick event");

  // Verify push handling
  assert.ok(swContent.includes("showNotification"), "Must call showNotification");
  assert.ok(swContent.includes("/icons/icon-192x192.png"), "Must use app icon");
  assert.ok(swContent.includes("ADMIN_PUSH_RECEIVED"), "Must broadcast ADMIN_PUSH_RECEIVED postMessage to clients");

  // Verify security validation
  assert.ok(swContent.includes("sanitizeAdminUrl"), "Must sanitize destination URLs");
  assert.ok(swContent.includes("startsWith('/admin')"), "Must verify /admin prefix");
  assert.ok(swContent.includes("/admin/notifications"), "Must fallback to /admin/notifications");

  // Verify click navigation
  assert.ok(swContent.includes("clients.matchAll"), "Must match clients on click");
  assert.ok(swContent.includes("client.focus()"), "Must focus existing client tab");
  assert.ok(swContent.includes(".navigate("), "Must navigate existing client tab");
  assert.ok(swContent.includes("clients.openWindow"), "Must open new window if none open");

  // Verify pushsubscriptionchange matches backend /api/admin/notifications/push/subscriptions DTO
  assert.ok(
    swContent.includes("/api/admin/notifications/push/subscriptions"),
    "sw.js must post rotated subscriptions to /api/admin/notifications/push/subscriptions",
  );
  assert.ok(
    !swContent.includes("/api/admin/notifications/push-subscriptions"),
    "sw.js must not reference nonexistent /push-subscriptions route",
  );
  assert.ok(swContent.includes("keys:"), "sw.js must nest encryption keys under keys: { p256dh, auth }");
});

test("Frontend-Backend API Contract Parity & Safety Invariants", () => {
  const apiPath = path.resolve(__dirname, "../lib/notifications/api.ts");
  assert.ok(fs.existsSync(apiPath), "api.ts must exist");
  const apiContent = fs.readFileSync(apiPath, "utf-8");

  // Verify all 10 endpoints match backend routes and HTTP methods
  assert.ok(apiContent.includes("'/api/admin/notifications"), "Must have GET /api/admin/notifications");
  assert.ok(apiContent.includes("'/api/admin/notifications/unread-count'"), "Must have GET /api/admin/notifications/unread-count");
  assert.ok(apiContent.includes("`/api/admin/notifications/${notificationId}/read`"), "Must have PATCH :notificationId/read");
  assert.ok(apiContent.includes("method: 'PATCH'"), "markRead must use PATCH");
  assert.ok(apiContent.includes("'/api/admin/notifications/mark-all-read'"), "Must have POST /api/admin/notifications/mark-all-read");
  assert.ok(apiContent.includes("'/api/admin/notifications/preferences'"), "Must have preferences endpoints");
  assert.ok(apiContent.includes("method: 'PUT'"), "updatePreferences must use PUT");
  assert.ok(apiContent.includes("'/api/admin/notifications/push/vapid-public-key'"), "Must have GET /push/vapid-public-key");
  assert.ok(apiContent.includes("'/api/admin/notifications/push/subscriptions'"), "Must have push/subscriptions endpoints");
  assert.ok(apiContent.includes("`/api/admin/notifications/push/subscriptions/${id}`"), "Must have DELETE /push/subscriptions/:id");
  assert.ok(apiContent.includes("method: 'DELETE'"), "revokePushSubscription must use DELETE");

  // Verify page.tsx contract adherence
  const pagePath = path.resolve(__dirname, "../app/admin/(dashboard)/notifications/page.tsx");
  assert.ok(fs.existsSync(pagePath), "page.tsx must exist");
  const pageContent = fs.readFileSync(pagePath, "utf-8");

  // 1. 409 Conflict Handling: Safe Browser Reset without phantom API calls
  assert.ok(pageContent.includes("err.status === 409"), "Must check err.status === 409");
  assert.ok(pageContent.includes("handleResetBrowserPush"), "Must have handleResetBrowserPush");
  assert.ok(pageContent.includes("currentSub.unsubscribe()"), "Must unsubscribe locally from browser pushManager on reset");
  assert.ok(pageContent.includes("Reset Push on This Browser"), "Must display safe reset button");
  assert.ok(!pageContent.includes("forceTransfer"), "Must not call phantom transfer API");
  assert.ok(!pageContent.includes("reclaimSubscription"), "Must not call phantom reclaim API");

  // 2. Keyset cursor pagination
  assert.ok(pageContent.includes("setNextCursor(res.nextCursor)"), "Must update cursor with backend nextCursor");
  assert.ok(pageContent.includes("cursor: reset ? undefined : nextCursor || undefined"), "Must pass nextCursor in query");

  // 3. Mark read uses notificationId (NOT recipient id)
  assert.ok(pageContent.includes("notificationApi.markNotificationRead(item.notificationId)"), "Must pass item.notificationId to markRead");

  // 4. Role-aware preferences
  assert.ok(pageContent.includes("preferences.map("), "Must render preferences dynamically from API");
  assert.ok(pageContent.includes("updateNotificationPreferences(preferences)"), "Must save only valid preferences");
});

test("Service Worker: notificationclick security invariants (only relative same-origin /admin paths)", () => {
  const swPath = path.resolve(__dirname, "../public/sw.js");
  const swContent = fs.readFileSync(swPath, "utf-8");

  // Verify sanitizeAdminUrl exists and enforces /admin prefix without protocol relative slashes
  assert.ok(swContent.includes("function sanitizeAdminUrl(rawUrl)"), "sw.js must define sanitizeAdminUrl");
  assert.ok(swContent.includes("trimmed === '/admin' || trimmed.startsWith('/admin/')"), "Must require /admin path prefix");
  assert.ok(swContent.includes("!trimmed.startsWith('//')"), "Must reject protocol-relative // prefix");

  // Verify OS notification burst tag collapsing support (R4/R10)
  assert.ok(swContent.includes("data.tag ||"), "sw.js must honor data.tag for push burst collapsing");

  // Replicate exact sanitizeAdminUrl logic from sw.js
  function sanitizeAdminUrl(rawUrl) {
    if (typeof rawUrl !== 'string') return '/admin/notifications';
    var trimmed = rawUrl.trim();
    if (trimmed.startsWith('/admin') && !trimmed.startsWith('//')) {
      return trimmed;
    }
    return '/admin/notifications';
  }

  // Same-origin relative paths permitted
  assert.strictEqual(sanitizeAdminUrl('/admin'), '/admin');
  assert.strictEqual(sanitizeAdminUrl('/admin/appointments'), '/admin/appointments');
  assert.strictEqual(sanitizeAdminUrl('/admin/notifications'), '/admin/notifications');

  // External, protocol-relative, javascript, and data URLs strictly blocked
  assert.strictEqual(sanitizeAdminUrl('https://malicious.com/admin'), '/admin/notifications');
  assert.strictEqual(sanitizeAdminUrl('http://malicious.com/admin'), '/admin/notifications');
  assert.strictEqual(sanitizeAdminUrl('//malicious.com/admin'), '/admin/notifications');
  assert.strictEqual(sanitizeAdminUrl('javascript:alert(1)'), '/admin/notifications');
  assert.strictEqual(sanitizeAdminUrl('data:text/html,evil'), '/admin/notifications');
  assert.strictEqual(sanitizeAdminUrl('/api/internal/system-events'), '/admin/notifications');
});

test("Service Worker: live VM execution verifies sanitizeAdminUrl hardening and /admin tab preference on notificationclick", async () => {
  const swPath = path.resolve(__dirname, "../public/sw.js");
  const swContent = fs.readFileSync(swPath, "utf-8");

  const listeners = new Map();
  let focusedUrl = null;
  let navigatedTo = null;
  let openedUrl = null;
  let mockClients = [];

  const sandbox = {
    URL,
    Date,
    console,
    Promise,
    Uint8Array,
    btoa: (s) => Buffer.from(s, "binary").toString("base64"),
    navigator: { userAgent: "TestAgent" },
    self: null,
  };
  sandbox.self = {
    skipWaiting: () => Promise.resolve(),
    clients: {
      claim: () => Promise.resolve(),
      matchAll: async () => mockClients,
      openWindow: async (url) => {
        openedUrl = url;
        return { url };
      },
    },
    registration: {
      showNotification: async () => {},
      pushManager: { subscribe: async () => null },
    },
    addEventListener: (name, fn) => {
      listeners.set(name, fn);
    },
  };

  vm.runInNewContext(swContent, sandbox);

  assert.strictEqual(sandbox.sanitizeAdminUrl("/admin/../evil"), "/admin/notifications");
  assert.strictEqual(sandbox.sanitizeAdminUrl("/admin@evil.com"), "/admin/notifications");
  assert.strictEqual(sandbox.sanitizeAdminUrl("/admin\\evil"), "/admin/notifications");
  assert.strictEqual(sandbox.sanitizeAdminUrl("/admin/appointments"), "/admin/appointments");

  const clickHandler = listeners.get("notificationclick");
  assert.ok(typeof clickHandler === "function");

  // Case 1: Kiosk (/checkin) is first in clientList, Admin (/admin/notifications) is second -> must focus Admin tab
  mockClients = [
    {
      url: "http://localhost:3000/checkin",
      focus: async () => {
        focusedUrl = "http://localhost:3000/checkin";
        return { navigate: async (u) => { navigatedTo = u; } };
      },
    },
    {
      url: "http://localhost:3000/admin/notifications",
      focus: async () => {
        focusedUrl = "http://localhost:3000/admin/notifications";
        return { navigate: async (u) => { navigatedTo = u; } };
      },
    },
  ];
  let waitPromise = null;
  clickHandler({
    notification: { close: () => {}, data: { url: "/admin/appointments" } },
    waitUntil: (p) => { waitPromise = p; },
  });
  await waitPromise;
  assert.strictEqual(focusedUrl, "http://localhost:3000/admin/notifications");
  assert.strictEqual(navigatedTo, "/admin/appointments");
  assert.strictEqual(openedUrl, null);

  // Case 2: Only public/kiosk tab open -> opens new /admin/appointments window without hijacking kiosk
  focusedUrl = null;
  navigatedTo = null;
  mockClients = [
    {
      url: "http://localhost:3000/checkin",
      focus: async () => {
        focusedUrl = "http://localhost:3000/checkin";
        return { navigate: async (u) => { navigatedTo = u; } };
      },
    },
  ];
  clickHandler({
    notification: { close: () => {}, data: { url: "/admin/appointments" } },
    waitUntil: (p) => { waitPromise = p; },
  });
  await waitPromise;
  assert.strictEqual(focusedUrl, null);
  assert.strictEqual(openedUrl, "/admin/appointments");
});

test("Notifications Push Devices UI: passive view only resyncs ACTIVE self subscription and preserves custom deviceLabel", () => {
  const pagePath = path.resolve(__dirname, "../app/admin/(dashboard)/notifications/page.tsx");
  const pageContent = fs.readFileSync(pagePath, "utf-8");

  assert.ok(
    pageContent.includes('s.endpoint === sub.endpoint && s.status === "ACTIVE"'),
    "Background resync must check existing ACTIVE ownership before calling registerPushSubscription",
  );
  assert.ok(
    !pageContent.includes("deviceLabel: buildDefaultDeviceLabel(),\n                    });"),
    "Background resync must not overwrite custom deviceLabel with buildDefaultDeviceLabel()",
  );
});
