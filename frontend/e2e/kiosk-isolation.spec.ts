import { test, expect } from '@playwright/test';

test.describe('Kiosk Isolation', () => {
  test('kiosk browser context uses REST and never opens Admin SSE connection', async ({
    browser,
  }) => {
    const kioskContext = await browser.newContext();
    const kioskPage = await kioskContext.newPage();

    const adminSseRequests: string[] = [];
    kioskPage.on('request', (req) => {
      if (req.url().includes('/api/admin/realtime/events')) {
        adminSseRequests.push(req.url());
      }
    });

    try {
      await kioskPage.goto('/kiosk');
      await kioskPage.waitForTimeout(2_000);
      expect(adminSseRequests).toHaveLength(0);
    } finally {
      await kioskContext.close();
    }
  });
});

