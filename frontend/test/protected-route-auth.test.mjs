import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyAuthCheckError } from '../lib/auth/classify-auth-error.ts';
import { createAuthCheckRunner } from '../lib/auth/auth-check-runner.ts';

function makeApiError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

function createScheduler() {
  let nextId = 1;
  const timers = new Map();

  return {
    setTimeoutFn(callback, delayMs) {
      const id = nextId++;
      timers.set(id, { callback, delayMs });
      return id;
    },
    clearTimeoutFn(id) {
      timers.delete(id);
    },
    pendingDelays() {
      return [...timers.values()].map((timer) => timer.delayMs);
    },
    tick(delayMs) {
      for (const [id, timer] of [...timers.entries()]) {
        if (timer.delayMs === delayMs) {
          timers.delete(id);
          timer.callback();
        }
      }
    },
  };
}

async function flushMicrotasks() {
  for (let i = 0; i < 10; i += 1) {
    await Promise.resolve();
  }
}

function createHarness(check) {
  const scheduler = createScheduler();
  const states = [];
  let unauthorizedCount = 0;
  let checkCount = 0;

  const runner = createAuthCheckRunner({
    check: () => {
      checkCount += 1;
      return check(checkCount);
    },
    classify: classifyAuthCheckError,
    onState: (state) => states.push(state),
    onUnauthorized: () => {
      unauthorizedCount += 1;
    },
    setTimeoutFn: scheduler.setTimeoutFn,
    clearTimeoutFn: scheduler.clearTimeoutFn,
  });

  return {
    runner,
    scheduler,
    states,
    get unauthorizedCount() {
      return unauthorizedCount;
    },
    get checkCount() {
      return checkCount;
    },
  };
}

test('classifyAuthCheckError returns unauthorized for 401 and 403', () => {
  assert.equal(classifyAuthCheckError(makeApiError(401, 'Unauthorized')), 'unauthorized');
  assert.equal(classifyAuthCheckError(makeApiError(403, 'Forbidden')), 'unauthorized');
});

test('classifyAuthCheckError returns transient for 429, 500, and network errors', () => {
  assert.equal(classifyAuthCheckError(makeApiError(429, 'Too Many Requests')), 'transient');
  assert.equal(classifyAuthCheckError(makeApiError(500, 'Internal Server Error')), 'transient');
  assert.equal(classifyAuthCheckError(makeApiError(503, 'Service Unavailable')), 'transient');
  assert.equal(classifyAuthCheckError(new TypeError('Failed to fetch')), 'transient');
  assert.equal(classifyAuthCheckError(new Error('Network timeout')), 'transient');
});

test('auth check 200 renders the dashboard (authenticated)', async () => {
  const harness = createHarness(async () => ({ user: { id: '1' } }));

  harness.runner.start();
  await flushMicrotasks();

  assert.deepEqual(harness.states, ['checking', 'authenticated']);
  assert.equal(harness.unauthorizedCount, 0);
});

for (const status of [401, 403]) {
  test(`auth check ${status} redirects to login (unauthorized)`, async () => {
    const harness = createHarness(async () => {
      throw makeApiError(status, 'Unauthorized');
    });

    harness.runner.start();
    await flushMicrotasks();

    assert.deepEqual(harness.states, ['checking', 'unauthorized']);
    assert.equal(harness.unauthorizedCount, 1);
    assert.deepEqual(harness.scheduler.pendingDelays(), []);
  });
}

for (const failure of [
  ['429', async () => { throw makeApiError(429, 'Too Many Requests'); }],
  ['500', async () => { throw makeApiError(500, 'Internal Server Error'); }],
  ['network', async () => { throw new TypeError('Failed to fetch'); }],
]) {
  const [label, check] = failure;

  test(`auth check ${label} retries without redirecting and then reports unavailable`, async () => {
    const harness = createHarness(check);

    harness.runner.start();
    await flushMicrotasks();

    assert.deepEqual(harness.states, ['checking']);
    assert.equal(harness.unauthorizedCount, 0);
    assert.deepEqual(harness.scheduler.pendingDelays(), [2000]);

    harness.scheduler.tick(2000);
    await flushMicrotasks();

    assert.deepEqual(harness.states, ['checking', 'checking']);
    assert.equal(harness.unauthorizedCount, 0);
    assert.deepEqual(harness.scheduler.pendingDelays(), [4000]);

    harness.scheduler.tick(4000);
    await flushMicrotasks();

    assert.deepEqual(harness.states, [
      'checking',
      'checking',
      'checking',
      'unavailable',
    ]);
    assert.equal(harness.checkCount, 3);
    assert.equal(harness.unauthorizedCount, 0);
    assert.deepEqual(harness.scheduler.pendingDelays(), []);
  });
}

test('retry after exhaustion performs a new /me check and authenticates on 200', async () => {
  const harness = createHarness(async (call) => {
    if (call < 4) throw makeApiError(429, 'Too Many Requests');
    return { user: { id: '1' } };
  });

  harness.runner.start();
  await flushMicrotasks();
  harness.scheduler.tick(2000);
  await flushMicrotasks();
  harness.scheduler.tick(4000);
  await flushMicrotasks();

  assert.equal(harness.states.at(-1), 'unavailable');

  harness.runner.retry();
  await flushMicrotasks();

  assert.equal(harness.states.at(-1), 'authenticated');
  assert.equal(harness.checkCount, 4);
  assert.equal(harness.unauthorizedCount, 0);
});

test('cancel clears the pending retry timer and suppresses later state updates', async () => {
  const harness = createHarness(async () => {
    throw makeApiError(500, 'Internal Server Error');
  });

  harness.runner.start();
  await flushMicrotasks();

  assert.deepEqual(harness.scheduler.pendingDelays(), [2000]);

  harness.runner.cancel();
  assert.deepEqual(harness.scheduler.pendingDelays(), []);

  harness.scheduler.tick(2000);
  await flushMicrotasks();

  assert.equal(harness.checkCount, 1);
  assert.deepEqual(harness.states, ['checking']);
});

test('onAuthenticated receives server /api/auth/me payload before state becomes authenticated', async () => {
  const events = [];
  const runner = createAuthCheckRunner({
    check: async () => ({
      user: { id: 'admin-uuid-123', email: 'sa@vipnails.test', role: 'SUPER_ADMIN' },
    }),
    classify: classifyAuthCheckError,
    onAuthenticated: (payload) => events.push(['auth', payload.user.id]),
    onState: (state) => events.push(['state', state]),
    onUnauthorized: () => events.push(['unauth']),
  });

  runner.start();
  await flushMicrotasks();

  assert.deepEqual(events, [
    ['state', 'checking'],
    ['auth', 'admin-uuid-123'],
    ['state', 'authenticated'],
  ]);
});
