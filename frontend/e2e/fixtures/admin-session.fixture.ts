import { test as base, type Page } from '@playwright/test';
import { createValidatedE2ePrismaClient } from '../helpers/e2e-db-client';
import {
  buildE2eSessionCookie,
  cleanupE2eRun,
  createE2eAdminSession,
  createE2eAdminUser,
  createE2eAppointment,
  createE2eRunState,
  type E2eRunOwnershipState,
} from '../helpers/e2e-lifecycle';

export interface E2eAdminFixtures {
  adminPage: Page;
  e2eState: E2eRunOwnershipState;
  createTestAppointment: (options?: {
    suffix?: string;
    status?: 'CONFIRMED' | 'PENDING';
  }) => Promise<{ id: string; idempotencyKey: string; status: string }>;
}

export const test = base.extend<E2eAdminFixtures>({
  e2eState: async ({}, provide) => {
    const db = createValidatedE2ePrismaClient();
    const state = createE2eRunState();
    try {
      await createE2eAdminUser(db, state);
      await provide(state);
    } finally {
      await cleanupE2eRun(db, state);
      await db.$disconnect();
    }
  },

  adminPage: async ({ browser, e2eState }, provide) => {
    const db = createValidatedE2ePrismaClient();
    const session = await createE2eAdminSession(db, e2eState);
    const context = await browser.newContext();
    await context.addCookies([buildE2eSessionCookie(session.rawToken)]);
    const page = await context.newPage();

    try {
      await provide(page);
    } finally {
      await context.close();
      await db.$disconnect();
    }
  },

  createTestAppointment: async ({ e2eState }, provide) => {
    const db = createValidatedE2ePrismaClient();
    try {
      await provide((options) => createE2eAppointment(db, e2eState, options));
    } finally {
      await db.$disconnect();
    }
  },
});

export { expect } from '@playwright/test';
