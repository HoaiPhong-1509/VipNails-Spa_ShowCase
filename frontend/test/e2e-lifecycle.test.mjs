import test from 'node:test';
import assert from 'node:assert/strict';
import * as crypto from 'node:crypto';
import {
  ADMIN_SESSION_COOKIE_NAME,
  buildE2eAdminEmail,
  buildE2eSessionCookie,
  cleanupE2eRun,
  createE2eAdminSession,
  createE2eAdminUser,
  createE2eAppointment,
  createE2eRunState,
  generateE2eRunId,
} from '../e2e/helpers/e2e-lifecycle.ts';
import { assertPlaywrightTestDatabase } from '../e2e/helpers/playwright-db-guard.ts';

function createMockDb() {
  const calls = {
    adminCreate: [],
    adminDeleteMany: [],
    sessionCreate: [],
    sessionDeleteMany: [],
    apptCreate: [],
    apptDeleteMany: [],
  };

  const db = {
    calls,
    adminUser: {
      create: async (args) => {
        calls.adminCreate.push(args);
        return {
          id: 'admin-uuid-1',
          email: args.data.email,
          role: args.data.role,
        };
      },
      deleteMany: async (args) => {
        calls.adminDeleteMany.push(args);
        return { count: 1 };
      },
    },
    session: {
      create: async (args) => {
        calls.sessionCreate.push(args);
        return {
          id: 'session-uuid-1',
          expiresAt: args.data.expiresAt,
        };
      },
      deleteMany: async (args) => {
        calls.sessionDeleteMany.push(args);
        return { count: args.where.id.in.length };
      },
    },
    appointment: {
      create: async (args) => {
        calls.apptCreate.push(args);
        return {
          id: `appt-uuid-${calls.apptCreate.length}`,
          idempotencyKey: args.data.idempotencyKey,
          status: args.data.status,
        };
      },
      deleteMany: async (args) => {
        calls.apptDeleteMany.push(args);
        return { count: args.where.id.in.length };
      },
    },
  };

  return db;
}

test('generateE2eRunId produces unique 16-char hex IDs and unique emails', () => {
  const r1 = generateE2eRunId();
  const r2 = generateE2eRunId();
  assert.match(r1, /^[0-9a-f]{16}$/);
  assert.notEqual(r1, r2);
  assert.equal(buildE2eAdminEmail(r1), `e2e_${r1}@playwright.vipnails.test`);
});

test('createE2eAdminUser uses create (never upsert) with role ADMIN (never SUPER_ADMIN)', async () => {
  const db = createMockDb();
  const state = createE2eRunState('run12345');
  const admin = await createE2eAdminUser(db, state);

  assert.equal(db.calls.adminCreate.length, 1);
  assert.equal(db.calls.adminCreate[0].data.role, 'ADMIN');
  assert.notEqual(db.calls.adminCreate[0].data.role, 'SUPER_ADMIN');
  assert.equal(admin.email, 'e2e_run12345@playwright.vipnails.test');
  assert.equal(state.adminUserId, 'admin-uuid-1');
});

test('createE2eAdminSession stores SHA-256 hash only and never persists raw token', async () => {
  const db = createMockDb();
  const state = createE2eRunState('run12345');
  await createE2eAdminUser(db, state);

  const session = await createE2eAdminSession(db, state);
  const expectedHash = crypto
    .createHash('sha256')
    .update(session.rawToken)
    .digest('hex');

  assert.equal(db.calls.sessionCreate.length, 1);
  assert.equal(db.calls.sessionCreate[0].data.tokenHash, expectedHash);
  assert.notEqual(db.calls.sessionCreate[0].data.tokenHash, session.rawToken);
  assert.deepEqual(state.sessionIds, ['session-uuid-1']);
});

test('buildE2eSessionCookie uses exact vip_admin_session cookie configuration', () => {
  const cookie = buildE2eSessionCookie('raw-token-abc');
  assert.deepEqual(cookie, {
    name: ADMIN_SESSION_COOKIE_NAME,
    value: 'raw-token-abc',
    domain: 'localhost',
    path: '/',
    httpOnly: true,
    secure: false,
    sameSite: 'Lax',
  });
});

test('createE2eAppointment includes runId in idempotencyKey, sets customerId null, and tracks ID', async () => {
  const db = createMockDb();
  const state = createE2eRunState('run999');
  const appt = await createE2eAppointment(db, state, { suffix: '01' });

  assert.equal(appt.idempotencyKey, 'e2e-pw-run999-01');
  assert.equal(db.calls.apptCreate[0].data.customerId, null);
  assert.equal(db.calls.apptCreate[0].data.status, 'CONFIRMED');
  assert.deepEqual(state.appointmentIds, ['appt-uuid-1']);
});

test('cleanupE2eRun deletes only tracked current-run records in FK-safe order', async () => {
  const db = createMockDb();
  const state = createE2eRunState('run777');
  await createE2eAdminUser(db, state);
  await createE2eAdminSession(db, state);
  await createE2eAppointment(db, state);

  await cleanupE2eRun(db, state);

  assert.deepEqual(db.calls.sessionDeleteMany[0], {
    where: { id: { in: ['session-uuid-1'] } },
  });
  assert.deepEqual(db.calls.apptDeleteMany[0], {
    where: { id: { in: ['appt-uuid-1'] } },
  });
  assert.deepEqual(db.calls.adminDeleteMany[0], {
    where: { id: 'admin-uuid-1' },
  });
});

test('cleanupE2eRun handles partial fixture creation safely without unqualified deleteMany', async () => {
  const db = createMockDb();
  const emptyState = createE2eRunState('empty');
  await cleanupE2eRun(db, emptyState);

  assert.equal(db.calls.sessionDeleteMany.length, 0);
  assert.equal(db.calls.apptDeleteMany.length, 0);
  assert.equal(db.calls.adminDeleteMany.length, 0);
});

test('assertPlaywrightTestDatabase rejects staging, production, and remote URLs', () => {
  assert.throws(() =>
    assertPlaywrightTestDatabase(
      'postgresql://postgres:postgres@localhost:5432/vipnails?schema=public',
    ),
  );
  assert.throws(() =>
    assertPlaywrightTestDatabase(
      'postgresql://postgres:postgres@localhost:5432/vipnails_staging?schema=public',
    ),
  );
  assert.throws(() =>
    assertPlaywrightTestDatabase(
      'postgresql://postgres:postgres@db.example.com:5432/vipnails_test?schema=public',
    ),
  );
  assert.doesNotThrow(() =>
    assertPlaywrightTestDatabase(
      'postgresql://postgres:postgres@localhost:5432/vipnails_test?schema=public',
    ),
  );
});

