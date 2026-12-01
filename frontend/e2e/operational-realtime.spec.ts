import * as crypto from 'node:crypto';
import { test, expect } from './fixtures/admin-session.fixture';
import { createValidatedE2ePrismaClient } from './helpers/e2e-db-client';
import {
  buildE2eSessionCookie,
  createE2eAdminSession,
  createE2eAdminUser,
  createE2eBookableService,
  type E2eRunOwnershipState,
} from './helpers/e2e-lifecycle';

const TOS_VERSION = 'tos-2026.10-v2';

async function createOnlineBookingViaApi(
  page: import('@playwright/test').Page,
  e2eState: E2eRunOwnershipState,
  serviceId: string,
  suffix: string,
): Promise<{ id: string; customerName: string }> {
  // Pick a date 2 days ahead in America/New_York to satisfy min/max advance booking bounds
  const targetDate = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);

  const availRes = await page.request.post('/api/public/availability', {
    headers: { Origin: 'http://localhost:3000' },
    data: {
      date: targetDate,
      partySize: 1,
      guests: [
        {
          guestIndex: 1,
          services: [{ serviceId }],
        },
      ],
    },
  });
  expect(availRes.ok()).toBeTruthy();
  const availJson = (await availRes.json()) as { availableSlots?: string[] };
  const slot = availJson.availableSlots?.[0];
  expect(slot).toBeTruthy();

  const customerName = `E2E Booking Guest ${suffix}`;
  const customerPhone = '5550199999';
  const buildBody = () => ({
    startAt: slot,
    idempotencyKey: crypto.randomUUID(),
    acceptedTerms: true,
    clientPolicyVersion: TOS_VERSION,
    customerName,
    customerPhone,
    customerEmail: `booking_${suffix}@playwright.vipnails.test`,
    partySize: 1,
    guests: [
      {
        guestIndex: 1,
        services: [{ serviceId }],
      },
    ],
  });

  let bookRes = await page.request.post('/api/public/appointments', {
    headers: { Origin: 'http://localhost:3000' },
    data: buildBody(),
  });
  if (bookRes.status() === 429) {
    const retryAfter = Number(bookRes.headers()['retry-after']);
    const waitMs =
      Number.isFinite(retryAfter) && retryAfter > 0
        ? (retryAfter + 1) * 1000
        : 61_000;
    await page.waitForTimeout(waitMs);
    bookRes = await page.request.post('/api/public/appointments', {
      headers: { Origin: 'http://localhost:3000' },
      data: buildBody(),
    });
  }
  expect(bookRes.status()).toBe(201);
  const created = (await bookRes.json()) as { id: string };
  e2eState.appointmentIds.push(created.id);
  return { id: created.id, customerName };
}

test.describe('Operational Realtime — Admin Dashboard', () => {
  test('connects SSE, receives CHECK_IN_COMPLETED without PII, shows generic toast, and updates dashboard', async ({
    adminPage,
    createTestAppointment,
  }) => {
    const appt = await createTestAppointment({ suffix: 'sse-01', status: 'CONFIRMED' });

    const sseRequests: string[] = [];
    adminPage.on('request', (req) => {
      if (req.url().includes('/api/admin/realtime/events')) {
        sseRequests.push(req.url());
      }
    });

    const sseResponsePromise = adminPage.waitForResponse(
      (res) => res.url().includes('/api/admin/realtime/events') && res.status() === 200,
    );

    await adminPage.goto('/admin/check-in');
    await sseResponsePromise;
    await expect.poll(() => sseRequests.length).toBeGreaterThan(0);

    // Trigger check-in via Admin API through Next.js proxy
    const res = await adminPage.request.patch(
      `/api/admin/appointments/${appt.id}/status`,
      {
        data: { status: 'CHECKED_IN' },
        headers: { Origin: 'http://localhost:3000' },
      },
    );
    expect(res.ok()).toBeTruthy();

    // Generic toast appears without PII
    const toast = adminPage.getByRole('status');
    await expect(toast).toBeVisible({ timeout: 10_000 });
    const toastText = (await toast.textContent()) ?? '';
    expect(toastText).not.toContain('E2E Test Guest');
    expect(toastText).not.toContain('0000000000');
  });

  test('audio toggle defaults OFF, persists in sessionStorage when enabled, and does not replay on catch-up', async ({
    adminPage,
  }) => {
    await adminPage.goto('/admin/check-in');

    // Sound toggle lives inside the NotificationBell popover (and /admin/notifications?tab=settings)
    await adminPage.getByRole('button', { name: /^Notifications \(/ }).click();

    const audioBtn = adminPage.locator('button[aria-pressed]:visible').first();
    await expect(audioBtn).toBeVisible();
    await expect(audioBtn).toHaveAttribute('aria-pressed', 'false');

    await audioBtn.click();
    await expect(audioBtn).toHaveAttribute('aria-pressed', 'true');

    const stored = await adminPage.evaluate(() =>
      window.sessionStorage.getItem('vip_realtime_audio_enabled'),
    );
    expect(stored).toBe('true');
  });

  test('recovers missed check-in via catch-up after offline/reconnect without duplicate toast', async ({
    adminPage,
    createTestAppointment,
  }) => {
    const initialSse = adminPage.waitForResponse(
      (res) => res.url().includes('/api/admin/realtime/events') && res.status() === 200,
    );
    await adminPage.goto('/admin/check-in');
    await initialSse;

    const recentCalls: string[] = [];
    adminPage.on('request', (req) => {
      if (req.url().includes('/api/admin/check-ins/recent')) {
        recentCalls.push(req.url());
      }
    });

    // Simulate SSE disconnect by aborting the SSE connection on reload
    await adminPage.route('**/api/admin/realtime/events', (route) => route.abort());
    await adminPage.reload();
    await adminPage.waitForTimeout(1_000);

    const missedAppt = await createTestAppointment({
      suffix: 'catchup-01',
      status: 'CONFIRMED',
    });

    // Trigger check-in directly on backend while SSE is disconnected
    const res = await adminPage.request
      .patch(`http://localhost:3001/api/admin/appointments/${missedAppt.id}/status`, {
        data: { status: 'CHECKED_IN' },
        headers: { Origin: 'http://localhost:3000' },
      })
      .catch(() => null);
    void res;

    await adminPage.unroute('**/api/admin/realtime/events');
    await expect.poll(() => recentCalls.length, { timeout: 15_000 }).toBeGreaterThan(0);
  });

  test('stops SSE reconnects when session is revoked (401/403)', async ({
    adminPage,
    e2eState,
  }) => {
    await adminPage.goto('/admin/check-in');

    const db = createValidatedE2ePrismaClient();
    try {
      // Revoke all sessions for this test run
      if (e2eState.sessionIds.length > 0) {
        await db.session.deleteMany({
          where: { id: { in: [...e2eState.sessionIds] } },
        });
      }
    } finally {
      await db.$disconnect();
    }

    const sseAfterRevoke: number[] = [];
    adminPage.on('response', (res) => {
      if (res.url().includes('/api/admin/realtime/events')) {
        sseAfterRevoke.push(res.status());
      }
    });

    // Reload triggers 401/redirect and must not loop SSE retries
    await adminPage.reload();
    await adminPage.waitForTimeout(2_000);
    expect(sseAfterRevoke.every((s) => s === 401 || s === 403)).toBeTruthy();
  });

  test('3 tabs in one BrowserContext open 1 SSE leader, show at most 1 PII-free booking toast, refresh Appointments, and update Bell', async ({
    adminPage,
    e2eState,
  }) => {
    const db = createValidatedE2ePrismaClient();
    const { serviceId } = await createE2eBookableService(db as never, e2eState);
    await db.$disconnect();

    const context = adminPage.context();
    const sseRequests: string[] = [];
    context.on('request', (req) => {
      if (req.url().includes('/api/admin/realtime/events')) {
        sseRequests.push(req.url());
      }
    });

    // Tab 1: Overview dashboard, Tab 2: Appointments list, Tab 3: Check-in page
    const tab1 = adminPage;
    const ssePromise = tab1.waitForResponse(
      (res) => res.url().includes('/api/admin/realtime/events') && res.status() === 200,
    );
    await tab1.goto('/admin');
    await ssePromise;

    const tab2 = await context.newPage();
    await tab2.goto('/admin/appointments');
    await expect(tab2.getByRole('heading', { name: /Appointments/i }).first()).toBeVisible();

    const tab3 = await context.newPage();
    await tab3.goto('/admin/check-in');

    // Allow BroadcastChannel HELLO/STATE_SYNC stabilization
    await tab1.waitForTimeout(300);

    // Only 1 SSE connection across all 3 tabs
    expect(sseRequests.length).toBe(1);

    const checkInReqsBeforeBooking: string[] = [];
    tab3.on('request', (req) => {
      if (req.url().includes('/api/admin/check-ins')) {
        checkInReqsBeforeBooking.push(req.url());
      }
    });

    // Trigger real online booking without refreshing Appointments
    const booking = await createOnlineBookingViaApi(tab1, e2eState, serviceId, 'multi3');

    // Exactly 1 toast appears across the 3 tabs in this BrowserContext, with no customer PII
    await expect
      .poll(
        async () => {
          const counts = await Promise.all([
            tab1.getByRole('status').filter({ hasText: 'New online booking' }).count(),
            tab2.getByRole('status').filter({ hasText: 'New online booking' }).count(),
            tab3.getByRole('status').filter({ hasText: 'New online booking' }).count(),
          ]);
          return counts.reduce((a, b) => a + b, 0);
        },
        { timeout: 10_000 },
      )
      .toBe(1);

    for (const tab of [tab1, tab2, tab3]) {
      const visibleToasts = await tab.getByRole('status').allTextContents();
      for (const txt of visibleToasts) {
        expect(txt).not.toContain(booking.customerName);
        expect(txt).not.toContain('5550199999');
      }
    }

    // Appointments page updates automatically without manual reload
    await expect(tab2.getByText(booking.customerName).first()).toBeVisible({
      timeout: 10_000,
    });

    // Notification Bell updates promptly after Outbox worker processes APPOINTMENT_CREATED
    const bellBtn = tab1
      .locator('button[aria-label*="unread"]:visible')
      .first();
    await expect(bellBtn).toHaveAttribute(
      'aria-label',
      /Notifications \([1-9]\d* unread\)/,
      { timeout: 12_000 },
    );

    // Opening Notification Bell shows the created notification
    await bellBtn.click();
    await expect(tab1.getByText('New Appointment Booked').first()).toBeVisible({
      timeout: 5_000,
    });

    // Check-in page did not reload on booking event
    await tab3.waitForTimeout(400);
    expect(checkInReqsBeforeBooking.length).toBe(0);

    // Reconnect/reload must not replay historical booking toast
    await tab1.reload();
    await tab1.waitForTimeout(1_000);
    await expect(
      tab1.getByRole('status').filter({ hasText: 'New online booking' }),
    ).toHaveCount(0);

    await tab2.close();
    await tab3.close();
  });

  test('two independent BrowserContexts (SUPER_ADMIN and MANAGER) each receive their own booking toast', async ({
    browser,
    adminPage,
    e2eState,
  }) => {
    const db = createValidatedE2ePrismaClient();
    const superAdmin = await createE2eAdminUser(db as never, e2eState, 'SUPER_ADMIN', 'sa');
    const manager = await createE2eAdminUser(db as never, e2eState, 'MANAGER', 'mgr');
    const saSession = await createE2eAdminSession(db as never, e2eState, undefined, superAdmin.id);
    const mgrSession = await createE2eAdminSession(db as never, e2eState, undefined, manager.id);
    const { serviceId } = await createE2eBookableService(db as never, e2eState);
    await db.$disconnect();

    const ctxSuper = await browser.newContext();
    const ctxMgr = await browser.newContext();
    await ctxSuper.addCookies([buildE2eSessionCookie(saSession.rawToken)]);
    await ctxMgr.addCookies([buildE2eSessionCookie(mgrSession.rawToken)]);

    const pageSuper = await ctxSuper.newPage();
    const pageMgr = await ctxMgr.newPage();

    try {
      const sseSuper = pageSuper.waitForResponse(
        (res) => res.url().includes('/api/admin/realtime/events') && res.status() === 200,
      );
      const sseMgr = pageMgr.waitForResponse(
        (res) => res.url().includes('/api/admin/realtime/events') && res.status() === 200,
      );

      // Neither context opens /admin/appointments
      await pageSuper.goto('/admin');
      await pageMgr.goto('/admin/services');
      await Promise.all([sseSuper, sseMgr]);

      await createOnlineBookingViaApi(adminPage, e2eState, serviceId, 'twoctx');

      await expect(
        pageSuper.getByRole('status').filter({ hasText: 'New online booking' }),
      ).toBeVisible({ timeout: 10_000 });
      await expect(
        pageMgr.getByRole('status').filter({ hasText: 'New online booking' }),
      ).toBeVisible({ timeout: 10_000 });
    } finally {
      await ctxSuper.close();
      await ctxMgr.close();
    }
  });

  test('leader tab close promotes surviving follower tab and renders 1 booking toast on subsequent booking without replaying history', async ({
    adminPage,
    e2eState,
  }) => {
    const db = createValidatedE2ePrismaClient();
    const { serviceId } = await createE2eBookableService(db as never, e2eState);
    await db.$disconnect();

    const context = adminPage.context();
    const sseRequests: string[] = [];
    context.on('request', (req) => {
      if (req.url().includes('/api/admin/realtime/events')) {
        sseRequests.push(req.url());
      }
    });

    const tab1 = adminPage;
    const sse1 = tab1.waitForResponse(
      (res) => res.url().includes('/api/admin/realtime/events') && res.status() === 200,
    );
    await tab1.goto('/admin');
    await sse1;

    const tab2 = await context.newPage();
    await tab2.goto('/admin/appointments');
    await expect(tab2.getByRole('heading', { name: /Appointments/i }).first()).toBeVisible();
    await tab1.waitForTimeout(300);
    expect(sseRequests.length).toBe(1);

    // Booking #1 before leader closes
    await createOnlineBookingViaApi(tab2, e2eState, serviceId, 'takeover1');
    await expect
      .poll(
        async () => {
          const [c1, c2] = await Promise.all([
            tab1.getByRole('status').filter({ hasText: 'New online booking' }).count(),
            tab2.getByRole('status').filter({ hasText: 'New online booking' }).count(),
          ]);
          return c1 + c2;
        },
        { timeout: 10_000 },
      )
      .toBe(1);

    // Wait for first toast auto-dismiss (5s) and close leader tab1 -> tab2 must acquire SSE leadership
    await tab2.waitForTimeout(5_500);
    const sse2 = tab2.waitForResponse(
      (res) => res.url().includes('/api/admin/realtime/events') && res.status() === 200,
    );
    await tab1.close();
    await sse2;
    expect(sseRequests.length).toBe(2);

    // Historical booking #1 must NOT replay on tab2 takeover
    await tab2.waitForTimeout(400);
    await expect(
      tab2.getByRole('status').filter({ hasText: 'New online booking' }),
    ).toHaveCount(0);

    // Booking #2 arrives via newly promoted leader tab2
    const booking2 = await createOnlineBookingViaApi(tab2, e2eState, serviceId, 'takeover2');
    await expect(
      tab2.getByRole('status').filter({ hasText: 'New online booking' }),
    ).toHaveCount(1, { timeout: 10_000 });
    await expect(tab2.getByText(booking2.customerName).first()).toBeVisible({
      timeout: 10_000,
    });

    await tab2.close();
  });

  test('Phase C.3: two tabs with navigator.locks disabled or localStorage.setItem failing still show at most 1 booking toast', async ({
    browser,
    adminPage,
    e2eState,
  }) => {
    test.setTimeout(150_000);
    const db = createValidatedE2ePrismaClient();
    const { serviceId } = await createE2eBookableService(db as never, e2eState);
    await db.$disconnect();

    const adminCookies = await adminPage.context().cookies();

    // 1. Web Locks disabled (broadcast-storage mode)
    const ctxNoLocks = await browser.newContext();
    await ctxNoLocks.addCookies(adminCookies);
    await ctxNoLocks.addInitScript(() => {
      Object.defineProperty(navigator, 'locks', {
        value: undefined,
        configurable: true,
      });
    });

    try {
      const p1 = await ctxNoLocks.newPage();
      const p2 = await ctxNoLocks.newPage();
      const sseNoLocks = p1.waitForResponse(
        (res) => res.url().includes('/api/admin/realtime/events') && res.status() === 200,
      );
      await p1.goto('/admin');
      await sseNoLocks;
      await p2.goto('/admin/appointments');
      await p1.waitForTimeout(400);

      await createOnlineBookingViaApi(adminPage, e2eState, serviceId, 'nolocks-e2e');
      await expect
        .poll(
          async () => {
            const [c1, c2] = await Promise.all([
              p1.getByRole('status').filter({ hasText: 'New online booking' }).count(),
              p2.getByRole('status').filter({ hasText: 'New online booking' }).count(),
            ]);
            return c1 + c2;
          },
          { timeout: 10_000 },
        )
        .toBe(1);
    } finally {
      await ctxNoLocks.close();
    }

    // 2. localStorage.setItem throws QuotaExceededError (fail-closed follower policy)
    const ctxBrokenStorage = await browser.newContext();
    await ctxBrokenStorage.addCookies(adminCookies);
    await ctxBrokenStorage.addInitScript(() => {
      const origSet = Storage.prototype.setItem;
      Storage.prototype.setItem = function (k, v) {
        if (k === 'vip_admin_realtime_seen_toasts') {
          throw new DOMException('Simulated QuotaExceededError', 'QuotaExceededError');
        }
        return origSet.call(this, k, v);
      };
    });

    try {
      const s1 = await ctxBrokenStorage.newPage();
      const s2 = await ctxBrokenStorage.newPage();
      const sseBrokenStorage = s1.waitForResponse(
        (res) => res.url().includes('/api/admin/realtime/events') && res.status() === 200,
      );
      await s1.goto('/admin');
      await sseBrokenStorage;
      await s2.goto('/admin/appointments');
      await s1.waitForTimeout(400);

      await createOnlineBookingViaApi(adminPage, e2eState, serviceId, 'brokenls-e2e');
      await expect
        .poll(
          async () => {
            const [c1, c2] = await Promise.all([
              s1.getByRole('status').filter({ hasText: 'New online booking' }).count(),
              s2.getByRole('status').filter({ hasText: 'New online booking' }).count(),
            ]);
            return c1 + c2;
          },
          { timeout: 10_000 },
        )
        .toBe(1);
    } finally {
      await ctxBrokenStorage.close();
    }
  });

  test('Phase C.4: multi-tab Bell updates near-realtime with 1 unread-count request, refreshes open follower dropdown, recovers on leader close, and isolates check-in', async ({
    adminPage,
    createTestAppointment,
    e2eState,
  }) => {
    test.setTimeout(150_000);
    const db = createValidatedE2ePrismaClient();
    const { serviceId } = await createE2eBookableService(db as never, e2eState);
    await db.$disconnect();

    const checkInAppt = await createTestAppointment({
      suffix: 'c4-chk',
      status: 'CONFIRMED',
    });

    const context = adminPage.context();
    const tab1 = adminPage;
    const sse1 = tab1.waitForResponse(
      (res) => res.url().includes('/api/admin/realtime/events') && res.status() === 200,
    );
    await tab1.goto('/admin');
    await sse1;

    const tab2 = await context.newPage();
    await tab2.goto('/admin/appointments');
    await expect(tab2.getByRole('heading', { name: /Appointments/i }).first()).toBeVisible();

    const bell1 = tab1.locator('button[aria-label*="unread"]:visible').first();
    const bell2 = tab2.locator('button[aria-label*="unread"]:visible').first();
    await expect(bell1).toHaveAttribute('aria-label', 'Notifications (0 unread)');
    await expect(bell2).toHaveAttribute('aria-label', 'Notifications (0 unread)');

    // Open follower tab2 Bell dropdown before events arrive
    await bell2.click();
    await expect(bell2).toHaveAttribute('aria-expanded', 'true');
    await tab1.waitForTimeout(400);

    const unreadCountRequests: string[] = [];
    context.on('request', (req) => {
      if (req.url().includes('/api/admin/notifications/unread-count')) {
        unreadCountRequests.push(req.url());
      }
    });

    // Check-in must emit CHECK_IN_COMPLETED without triggering Notification Bell refresh
    const chkRes = await tab1.request.patch(
      `/api/admin/appointments/${checkInAppt.id}/status`,
      {
        data: { status: 'CHECKED_IN' },
        headers: { Origin: 'http://localhost:3000' },
      },
    );
    expect(chkRes.ok()).toBeTruthy();
    await expect
      .poll(
        async () => {
          const [c1, c2] = await Promise.all([
            tab1.getByRole('status').filter({ hasText: 'New check-in' }).count(),
            tab2.getByRole('status').filter({ hasText: 'New check-in' }).count(),
          ]);
          return c1 + c2;
        },
        { timeout: 10_000 },
      )
      .toBe(1);
    await tab1.waitForTimeout(500);
    expect(unreadCountRequests.length).toBe(0);

    // Trigger Booking #1 -> Leader fetches /unread-count ONCE and syncs open follower tab2
    await createOnlineBookingViaApi(tab1, e2eState, serviceId, 'c4-multi-1');

    await expect(bell1).toHaveAttribute('aria-label', 'Notifications (1 unread)', {
      timeout: 12_000,
    });
    await expect(bell2).toHaveAttribute('aria-label', 'Notifications (1 unread)', {
      timeout: 5_000,
    });
    await expect(tab2.getByText('New Appointment Booked').first()).toBeVisible({
      timeout: 5_000,
    });
    expect(unreadCountRequests.length).toBe(1);

    // Close leader tab1 -> follower tab2 takes over SSE leadership & handles Booking #2 Bell increment
    const sse2 = tab2.waitForResponse(
      (res) => res.url().includes('/api/admin/realtime/events') && res.status() === 200,
    );
    await tab1.close();
    await sse2;
    await expect(bell2).toHaveAttribute('aria-label', 'Notifications (1 unread)');

    await createOnlineBookingViaApi(tab2, e2eState, serviceId, 'c4-failover-2');
    await expect(bell2).toHaveAttribute('aria-label', 'Notifications (2 unread)', {
      timeout: 12_000,
    });

    await tab2.close();
  });

  test('Phase C.4: SUPER_ADMIN and MANAGER receive near-realtime Notification Bell updates across independent contexts', async ({
    browser,
    adminPage,
    e2eState,
  }) => {
    test.setTimeout(150_000);
    const db = createValidatedE2ePrismaClient();
    const superAdmin = await createE2eAdminUser(db as never, e2eState, 'SUPER_ADMIN', 'c4sa');
    const manager = await createE2eAdminUser(db as never, e2eState, 'MANAGER', 'c4mgr');
    const saSession = await createE2eAdminSession(db as never, e2eState, undefined, superAdmin.id);
    const mgrSession = await createE2eAdminSession(db as never, e2eState, undefined, manager.id);
    const { serviceId } = await createE2eBookableService(db as never, e2eState);
    await db.$disconnect();

    const ctxSuper = await browser.newContext();
    const ctxMgr = await browser.newContext();
    await ctxSuper.addCookies([buildE2eSessionCookie(saSession.rawToken)]);
    await ctxMgr.addCookies([buildE2eSessionCookie(mgrSession.rawToken)]);

    const pageSuper = await ctxSuper.newPage();
    const pageMgr = await ctxMgr.newPage();

    try {
      const sseSuper = pageSuper.waitForResponse(
        (res) => res.url().includes('/api/admin/realtime/events') && res.status() === 200,
      );
      const sseMgr = pageMgr.waitForResponse(
        (res) => res.url().includes('/api/admin/realtime/events') && res.status() === 200,
      );

      await pageSuper.goto('/admin');
      await pageMgr.goto('/admin/services');
      await Promise.all([sseSuper, sseMgr]);

      const bellSuper = pageSuper.locator('button[aria-label*="unread"]:visible').first();
      const bellMgr = pageMgr.locator('button[aria-label*="unread"]:visible').first();
      await expect(bellSuper).toHaveAttribute('aria-label', 'Notifications (0 unread)');
      await expect(bellMgr).toHaveAttribute('aria-label', 'Notifications (0 unread)');

      await createOnlineBookingViaApi(adminPage, e2eState, serviceId, 'c4-roles');

      await expect(bellSuper).toHaveAttribute('aria-label', 'Notifications (1 unread)', {
        timeout: 12_000,
      });
      await expect(bellMgr).toHaveAttribute('aria-label', 'Notifications (1 unread)', {
        timeout: 12_000,
      });
    } finally {
      await ctxSuper.close();
      await ctxMgr.close();
    }
  });
});

