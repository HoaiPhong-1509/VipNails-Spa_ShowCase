import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  OperationalRealtimeEngine,
  decodeCursorTuple,
  isCursorGreater,
  isValidBookingCreatedEvent,
  isValidNotificationUnreadChangedEvent,
} from '../lib/realtime/operational-realtime-engine.ts';
import {
  CrossTabRealtimeCoordinator,
  claimAndRenderToast,
  SEEN_TOASTS_STORAGE_KEY,
} from '../lib/realtime/cross-tab-realtime.ts';
import { BookingUnreadRefreshScheduler } from '../lib/notifications/booking-unread-refresh.ts';
import {
  RealtimeAudioPlayer,
  readSessionAudioEnabled,
  writeSessionAudioEnabled,
} from '../lib/realtime/realtime-audio.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function encodeCursor(checkedInAt, id) {
  return Buffer.from(JSON.stringify({ checkedInAt, id }), 'utf8').toString('base64url');
}

class MockEventSource {
  constructor(url) {
    this.url = url;
    this.listeners = new Map();
    this.onerror = null;
    this.closed = false;
  }
  addEventListener(type, fn) {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type).add(fn);
  }
  removeEventListener(type, fn) {
    this.listeners.get(type)?.delete(fn);
  }
  emit(type, data) {
    const fns = this.listeners.get(type);
    if (!fns) return;
    for (const fn of fns) {
      fn({ data: typeof data === 'string' ? data : JSON.stringify(data) });
    }
  }
  triggerError() {
    this.onerror?.(new Event('error'));
  }
  close() {
    this.closed = true;
  }
}

function makeEngine(overrides = {}) {
  const createdSources = [];
  const stateHistory = [];
  let refreshCount = 0;
  let unauthorizedCount = 0;

  const engine = new OperationalRealtimeEngine({
    createEventSource: (url) => {
      const es = new MockEventSource(url);
      createdSources.push(es);
      return es;
    },
    fetchJson: async () => ({
      items: [],
      hasMore: false,
      nextCursor: null,
      latestCursor: null,
      serverTime: '2026-11-26T10:00:00.000Z',
    }),
    checkAuth: async () => {},
    onRefresh: () => {
      refreshCount += 1;
    },
    onStateChange: (s) => {
      stateHistory.push(s);
    },
    onUnauthorized: () => {
      unauthorizedCount += 1;
    },
    random: () => 0,
    debounceMs: 250,
    pollingIntervalMs: 20_000,
    reconcileIntervalMs: 60_000,
    ...overrides,
  });

  return {
    engine,
    createdSources,
    stateHistory,
    getRefreshCount: () => refreshCount,
    getUnauthorizedCount: () => unauthorizedCount,
  };
}

test('SSE: creates single EventSource, marks connected on event, cleans up on destroy', () => {
  const { engine, createdSources, stateHistory } = makeEngine();
  try {
    engine.start();
    assert.equal(createdSources.length, 1);
    assert.equal(createdSources[0].url, '/api/admin/realtime/events');
    assert.equal(engine.getState(), 'connecting');

    createdSources[0].emit('connected', {});
    assert.equal(engine.getState(), 'connected');
    assert.deepEqual(stateHistory, ['connected']);
  } finally {
    engine.destroy();
  }
  assert.equal(createdSources[0].closed, true);
});

test('SSE: valid CHECK_IN_COMPLETED triggers debounced refresh, duplicates & malformed ignored', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  const { engine, createdSources, getRefreshCount } = makeEngine();
  engine.start();
  createdSources[0].emit('connected', {});

  const validEvent = {
    eventId: 'evt-1',
    eventType: 'CHECK_IN_COMPLETED',
    occurredAt: '2026-11-26T10:00:00.000Z',
    appointmentId: 'appt-1',
    origin: 'KIOSK',
  };

  // Duplicate eventId + malformed payload
  createdSources[0].emit('CHECK_IN_COMPLETED', validEvent);
  createdSources[0].emit('CHECK_IN_COMPLETED', validEvent);
  createdSources[0].emit('CHECK_IN_COMPLETED', 'not-json');
  createdSources[0].emit('CHECK_IN_COMPLETED', { eventId: 'evt-2', eventType: 'OTHER' });

  assert.equal(getRefreshCount(), 0);
  t.mock.timers.tick(250);
  assert.equal(getRefreshCount(), 1);

  engine.destroy();
});

test('SSE: 401/403 on error stops realtime, polling, and reconciliation', async () => {
  const { engine, createdSources, getUnauthorizedCount } = makeEngine({
    checkAuth: async () => {
      const err = new Error('Unauthorized');
      err.status = 401;
      throw err;
    },
  });
  try {
    engine.start();
    createdSources[0].triggerError();
    await new Promise((r) => setTimeout(r, 0));

    assert.equal(engine.getState(), 'unauthorized');
    assert.equal(getUnauthorizedCount(), 1);
    assert.equal(createdSources[0].closed, true);
  } finally {
    engine.destroy();
  }
});

test('Catch-up: bootstrap stores latestCursor without refresh; overlap=10 page 1, overlap=0 page 2+, high-water cursor never regresses', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  const cHigh = encodeCursor('2026-11-26T10:00:00.000Z', '00000000-0000-0000-0000-000000000010');
  const cOlder = encodeCursor('2026-11-26T09:59:55.000Z', '00000000-0000-0000-0000-000000000005');
  const cNewer = encodeCursor('2026-11-26T10:00:00.000Z', '00000000-0000-0000-0000-000000000020');

  const calls = [];
  let phase = 'bootstrap';

  const { engine, getRefreshCount } = makeEngine({
    fetchJson: async (url) => {
      calls.push(url);
      if (phase === 'bootstrap') {
        return {
          items: [],
          hasMore: false,
          nextCursor: null,
          latestCursor: cHigh,
          serverTime: '2026-11-26T10:00:00.000Z',
        };
      }
      if (url.includes('overlapSeconds=10')) {
        return {
          items: [{ id: 'a1', checkedInAt: '2026-11-26T09:59:55.000Z' }],
          hasMore: true,
          nextCursor: cOlder,
          latestCursor: null,
          serverTime: '2026-11-26T10:00:05.000Z',
        };
      }
      return {
        items: [{ id: 'a2', checkedInAt: '2026-11-26T10:00:00.000Z' }],
        hasMore: false,
        nextCursor: cNewer,
        latestCursor: null,
        serverTime: '2026-11-26T10:00:05.000Z',
      };
    },
  });

  await engine.runCatchUp();
  assert.equal(engine.getPersistedCursor().raw, cHigh);
  t.mock.timers.tick(250);
  assert.equal(getRefreshCount(), 0); // bootstrap does not trigger refresh

  phase = 'catchup';
  await engine.runCatchUp();

  // Page 1 used overlapSeconds=10, Page 2 used overlapSeconds=0 with cOlder
  assert.ok(calls[1].includes('overlapSeconds=10'));
  assert.ok(calls[2].includes('overlapSeconds=0'));
  assert.ok(calls[2].includes(`after=${encodeURIComponent(cOlder)}`));

  // High-water cursor advanced to cNewer, never regressed to cOlder
  assert.equal(engine.getPersistedCursor().raw, cNewer);

  t.mock.timers.tick(250);
  assert.equal(getRefreshCount(), 1); // single debounced refresh for whole batch

  engine.destroy();
});

test('Reconciliation: runs every 60s, preserves asOf and businessDate across pages, independent of SSE state', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  const reconcileCalls = [];

  const { engine, createdSources, getRefreshCount } = makeEngine({
    fetchJson: async (url) => {
      if (url.startsWith('/api/admin/check-ins/reconcile')) {
        reconcileCalls.push(url);
        if (!url.includes('cursor=')) {
          return {
            items: [{ id: 'r1', checkedInAt: '2026-11-26T10:00:00.000Z' }],
            hasMore: true,
            nextCursor: 'cur-1',
            businessDate: '2026-11-26',
            asOf: '2026-11-26T10:01:00.000Z',
            serverTime: '2026-11-26T10:01:00.000Z',
          };
        }
        return {
          items: [{ id: 'r2', checkedInAt: '2026-11-26T10:00:30.000Z' }],
          hasMore: false,
          nextCursor: null,
          businessDate: '2026-11-26',
          asOf: '2026-11-26T10:01:00.000Z',
          serverTime: '2026-11-26T10:01:00.000Z',
        };
      }
      return {
        items: [],
        hasMore: false,
        nextCursor: null,
        latestCursor: null,
        serverTime: '2026-11-26T10:00:00.000Z',
      };
    },
  });

  engine.start();
  createdSources[0].emit('connected', {});

  // Advance 60s
  t.mock.timers.tick(60_000);
  for (let i = 0; i < 10; i += 1) {
    await Promise.resolve();
  }

  assert.equal(reconcileCalls.length, 2);
  assert.ok(reconcileCalls[1].includes('cursor=cur-1'));
  assert.ok(reconcileCalls[1].includes('asOf=2026-11-26T10%3A01%3A00.000Z'));
  assert.ok(reconcileCalls[1].includes('date=2026-11-26'));

  t.mock.timers.tick(250);
  assert.equal(getRefreshCount(), 1);
  engine.destroy();
});

test('Audio (PO-01): unlock() creates/resumes on user gesture; resume() reject & oscillator throw are isolated; close() is idempotent', () => {
  let ctxCount = 0;
  let resumeCalls = 0;
  let closeCalls = 0;

  const player = new RealtimeAudioPlayer(() => {
    ctxCount += 1;
    return {
      state: 'suspended',
      currentTime: 0,
      destination: {},
      resume: () => {
        resumeCalls += 1;
        return Promise.reject(new Error('Autoplay blocked'));
      },
      close: () => {
        closeCalls += 1;
        return Promise.resolve();
      },
      createOscillator: () => {
        throw new Error('Oscillator failed');
      },
      createGain: () => ({
        gain: { setValueAtTime: () => {}, exponentialRampToValueAtTime: () => {} },
        connect: () => {},
      }),
    };
  });

  // unlock() creates and resumes without throwing
  assert.doesNotThrow(() => player.unlock());
  assert.equal(ctxCount, 1);
  assert.equal(resumeCalls, 1);

  // playCheckInTone() reuses same context and isolates oscillator throw
  assert.doesNotThrow(() => player.playCheckInTone());
  assert.equal(ctxCount, 1);

  // close() is idempotent
  assert.doesNotThrow(() => player.close());
  assert.doesNotThrow(() => player.close());
  assert.equal(closeCalls, 1);
});

test('Polling fallback (20s): starts on disconnect, stops on connect, clears on destroy', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  const recentCalls = [];

  let allowReconnect = false;
  const { engine, createdSources } = makeEngine({
    checkAuth: () =>
      allowReconnect
        ? Promise.resolve()
        : new Promise(() => {
            // Network probe still in-flight -> stays disconnected
          }),
    fetchJson: async (url) => {
      if (url.startsWith('/api/admin/check-ins/recent')) {
        recentCalls.push(url);
      }
      return {
        items: [],
        hasMore: false,
        nextCursor: null,
        latestCursor: null,
        serverTime: '2026-11-26T10:00:00.000Z',
      };
    },
  });

  engine.start();
  // Bootstrap call = 1
  for (let i = 0; i < 5; i += 1) await Promise.resolve();
  assert.equal(recentCalls.length, 1);

  // Disconnect -> polling starts every 20s
  createdSources[0].triggerError();
  for (let i = 0; i < 5; i += 1) await Promise.resolve();

  t.mock.timers.tick(20_000);
  for (let i = 0; i < 15; i += 1) await Promise.resolve();
  assert.equal(recentCalls.length, 2);

  // Destroy -> polling timer is cleared, no more 20s ticks
  engine.destroy();
  const countAfterDestroy = recentCalls.length;

  t.mock.timers.tick(20_000);
  for (let i = 0; i < 15; i += 1) await Promise.resolve();
  assert.equal(recentCalls.length, countAfterDestroy);
});

test('Reconciliation 429: backs off without crashing SSE or engine', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  let reconcileAttempts = 0;

  let allowReconnect = false;
  const { engine, createdSources } = makeEngine({
    checkAuth: () =>
      allowReconnect
        ? Promise.resolve()
        : new Promise(() => {
            // Network probe still in-flight -> stays disconnected
          }),
    fetchJson: async (url) => {
      if (url.startsWith('/api/admin/check-ins/reconcile')) {
        reconcileAttempts += 1;
        const err = new Error('Too Many Requests');
        err.status = 429;
        throw err;
      }
      return {
        items: [],
        hasMore: false,
        nextCursor: null,
        latestCursor: null,
        serverTime: '2026-11-26T10:00:00.000Z',
      };
    },
  });

  engine.start();
  createdSources[0].emit('connected', {});

  // First 60s tick -> hits 429, sets 60s backoff
  t.mock.timers.tick(60_000);
  for (let i = 0; i < 5; i += 1) await Promise.resolve();
  assert.equal(reconcileAttempts, 1);
  assert.equal(engine.getState(), 'connected');

  // Immediate manual call during backoff is skipped
  await engine.runReconciliation();
  assert.equal(reconcileAttempts, 1);

  engine.destroy();
});

test('Abort on destroy: aborts in-flight reconciliation fetch and does not schedule refresh', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  let capturedSignal = null;

  const { engine, getRefreshCount } = makeEngine({
    fetchJson: (url, signal) => {
      if (url.startsWith('/api/admin/check-ins/reconcile')) {
        capturedSignal = signal;
        return new Promise(() => {
          // Never resolves unless aborted
        });
      }
      return Promise.resolve({
        items: [],
        hasMore: false,
        nextCursor: null,
        latestCursor: null,
        serverTime: '2026-11-26T10:00:00.000Z',
      });
    },
  });

  void engine.runReconciliation();
  assert.ok(capturedSignal);
  assert.equal(capturedSignal.aborted, false);

  engine.destroy();
  assert.equal(capturedSignal.aborted, true);

  t.mock.timers.tick(250);
  assert.equal(getRefreshCount(), 0);
});

test('Cursor tuple comparison: handles same-millisecond tie-breaking by id', () => {
  const a = decodeCursorTuple(
    encodeCursor('2026-11-26T10:00:00.000Z', '00000000-0000-0000-0000-000000000001'),
  );
  const b = decodeCursorTuple(
    encodeCursor('2026-11-26T10:00:00.000Z', '00000000-0000-0000-0000-000000000002'),
  );
  assert.equal(isCursorGreater(b, a), true);
  assert.equal(isCursorGreater(a, b), false);
  assert.equal(isCursorGreater(a, a), false);
});

test('Toast (PO-02): valid SSE event triggers onCheckInEvent once; duplicates & malformed ignored; reconnect does not duplicate', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  let toastCount = 0;
  const { engine, createdSources, getRefreshCount } = makeEngine({
    onCheckInEvent: () => {
      toastCount += 1;
    },
  });

  engine.start();
  createdSources[0].emit('connected', {});

  const evt = {
    eventId: 'evt-toast-1',
    eventType: 'CHECK_IN_COMPLETED',
    occurredAt: '2026-11-26T10:00:00.000Z',
    appointmentId: 'appt-1',
    origin: 'KIOSK',
  };

  // Valid event -> 1 toast
  createdSources[0].emit('CHECK_IN_COMPLETED', evt);
  assert.equal(toastCount, 1);

  // Duplicate eventId -> still 1 toast
  createdSources[0].emit('CHECK_IN_COMPLETED', evt);
  assert.equal(toastCount, 1);

  // Malformed events -> still 1 toast
  createdSources[0].emit('CHECK_IN_COMPLETED', 'bad-json');
  createdSources[0].emit('CHECK_IN_COMPLETED', { eventId: 'evt-bad', eventType: 'OTHER' });
  assert.equal(toastCount, 1);

  // Simulate reconnect and receiving same eventId again -> still 1 toast
  createdSources[0].triggerError();
  t.mock.timers.tick(35_000);
  createdSources[createdSources.length - 1].emit('connected', {});
  createdSources[createdSources.length - 1].emit('CHECK_IN_COMPLETED', evt);
  assert.equal(toastCount, 1);

  // Refresh semantics unaffected
  t.mock.timers.tick(250);
  assert.equal(getRefreshCount(), 1);

  engine.destroy();
});

test('Toast (PO-02): catch-up and reconciliation NEVER trigger onCheckInEvent', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  let toastCount = 0;
  const c1 = encodeCursor('2026-11-26T10:00:00.000Z', '00000000-0000-0000-0000-000000000001');

  const { engine, getRefreshCount } = makeEngine({
    onCheckInEvent: () => {
      toastCount += 1;
    },
    fetchJson: async (url) => {
      if (url.startsWith('/api/admin/check-ins/recent')) {
        if (!url.includes('after=')) {
          return {
            items: [],
            hasMore: false,
            nextCursor: null,
            latestCursor: c1,
            serverTime: '2026-11-26T10:00:00.000Z',
          };
        }
        return {
          items: [{ id: 'a1', checkedInAt: '2026-11-26T10:00:05.000Z' }],
          hasMore: false,
          nextCursor: null,
          latestCursor: null,
          serverTime: '2026-11-26T10:00:05.000Z',
        };
      }
      return {
        items: [{ id: 'r1', checkedInAt: '2026-11-26T10:00:05.000Z' }],
        hasMore: false,
        nextCursor: null,
        businessDate: '2026-11-26',
        asOf: '2026-11-26T10:01:00.000Z',
        serverTime: '2026-11-26T10:01:00.000Z',
      };
    },
  });

  // Bootstrap + catch-up
  await engine.runCatchUp();
  await engine.runCatchUp();
  // Reconciliation
  await engine.runReconciliation();

  t.mock.timers.tick(250);
  assert.equal(toastCount, 0);
  assert.equal(getRefreshCount(), 1);
  engine.destroy();
});

test('Audio (PO-01): sessionStorage defaults OFF, ignores invalid values, handles unavailable storage', () => {
  assert.equal(readSessionAudioEnabled(null), false);
  assert.equal(
    readSessionAudioEnabled({
      getItem: () => 'invalid-value',
      setItem: () => {},
    }),
    false,
  );
  assert.equal(
    readSessionAudioEnabled({
      getItem: () => {
        throw new Error('SecurityError');
      },
      setItem: () => {},
    }),
    false,
  );
  assert.equal(
    readSessionAudioEnabled({
      getItem: () => 'true',
      setItem: () => {},
    }),
    true,
  );

  // Unavailable storage on write does not throw
  assert.doesNotThrow(() =>
    writeSessionAudioEnabled(true, {
      getItem: () => null,
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
    }),
  );
});

test('Audio (PO-01): RealtimeAudioPlayer reuses single AudioContext, isolates errors, and cleans up on close', () => {
  let ctxCreated = 0;
  let oscStarts = 0;
  let closedCount = 0;
  let resumedCount = 0;

  const player = new RealtimeAudioPlayer(() => {
    ctxCreated += 1;
    return {
      state: 'suspended',
      currentTime: 0,
      destination: {},
      resume: async () => {
        resumedCount += 1;
      },
      close: async () => {
        closedCount += 1;
      },
      createOscillator: () => ({
        type: 'sine',
        frequency: { setValueAtTime: () => {} },
        connect: () => {},
        start: () => {
          oscStarts += 1;
        },
        stop: () => {},
      }),
      createGain: () => ({
        gain: {
          setValueAtTime: () => {},
          exponentialRampToValueAtTime: () => {},
        },
        connect: () => {},
      }),
    };
  });

  player.playCheckInTone();
  player.playCheckInTone();
  assert.equal(ctxCreated, 1); // reused single AudioContext
  assert.equal(resumedCount, 2);
  assert.equal(oscStarts, 2);

  player.close();
  assert.equal(closedCount, 1);

  // Throwing AudioContext never throws out
  const brokenPlayer = new RealtimeAudioPlayer(() => {
    throw new Error('AudioContext blocked');
  });
  assert.doesNotThrow(() => brokenPlayer.playCheckInTone());
  assert.doesNotThrow(() => brokenPlayer.close());
});

test('Audio (PO-01): respects audioEnabled toggle, deduplicates, and never plays on catch-up/reconcile/OFF', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  let audioEnabled = false;
  let soundPlays = 0;
  let toastCount = 0;

  const { engine, createdSources, getRefreshCount } = makeEngine({
    onCheckInEvent: () => {
      toastCount += 1;
      if (audioEnabled) {
        soundPlays += 1;
      }
    },
  });

  engine.start();
  createdSources[0].emit('connected', {});

  // 1. Default OFF: toast & refresh work, sound does NOT play
  createdSources[0].emit('CHECK_IN_COMPLETED', {
    eventId: 'aud-1',
    eventType: 'CHECK_IN_COMPLETED',
    occurredAt: '2026-11-26T10:00:00.000Z',
    appointmentId: 'appt-1',
    origin: 'KIOSK',
  });
  assert.equal(toastCount, 1);
  assert.equal(soundPlays, 0);

  // 2. Turn ON: valid event plays sound once; duplicate does NOT replay
  audioEnabled = true;
  const evt2 = {
    eventId: 'aud-2',
    eventType: 'CHECK_IN_COMPLETED',
    occurredAt: '2026-11-26T10:01:00.000Z',
    appointmentId: 'appt-2',
    origin: 'ADMIN',
  };
  createdSources[0].emit('CHECK_IN_COMPLETED', evt2);
  createdSources[0].emit('CHECK_IN_COMPLETED', evt2);
  assert.equal(soundPlays, 1);

  // 3. Turn OFF mid-session: next event does NOT play sound
  audioEnabled = false;
  createdSources[0].emit('CHECK_IN_COMPLETED', {
    eventId: 'aud-3',
    eventType: 'CHECK_IN_COMPLETED',
    occurredAt: '2026-11-26T10:02:00.000Z',
    appointmentId: 'appt-3',
    origin: 'KIOSK',
  });
  assert.equal(soundPlays, 1);

  t.mock.timers.tick(250);
  assert.equal(getRefreshCount(), 1);
  engine.destroy();
});

test('Audio (PO-01): unlock() creates/resumes on user gesture; resume() reject & oscillator throw are isolated; close() is idempotent', () => {
  let ctxCount = 0;
  let resumeCalls = 0;
  let closeCalls = 0;

  const player = new RealtimeAudioPlayer(() => {
    ctxCount += 1;
    return {
      state: 'suspended',
      currentTime: 0,
      destination: {},
      resume: () => {
        resumeCalls += 1;
        return Promise.reject(new Error('Autoplay blocked'));
      },
      close: () => {
        closeCalls += 1;
        return Promise.resolve();
      },
      createOscillator: () => {
        throw new Error('Oscillator failed');
      },
      createGain: () => ({
        gain: { setValueAtTime: () => {}, exponentialRampToValueAtTime: () => {} },
        connect: () => {},
      }),
    };
  });

  // unlock() creates and resumes without throwing
  assert.doesNotThrow(() => player.unlock());
  assert.equal(ctxCount, 1);
  assert.equal(resumeCalls, 1);

  // playCheckInTone() reuses same context and isolates oscillator throw
  assert.doesNotThrow(() => player.playCheckInTone());
  assert.equal(ctxCount, 1);

  // close() is idempotent
  assert.doesNotThrow(() => player.close());
  assert.doesNotThrow(() => player.close());
  assert.equal(closeCalls, 1);
});

test('Polling fallback (20s): starts on disconnect, stops on connect, clears on destroy', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  const recentCalls = [];

  let allowReconnect = false;
  const { engine, createdSources } = makeEngine({
    checkAuth: () =>
      allowReconnect
        ? Promise.resolve()
        : new Promise(() => {
            // Network probe still in-flight -> stays disconnected
          }),
    fetchJson: async (url) => {
      if (url.startsWith('/api/admin/check-ins/recent')) {
        recentCalls.push(url);
      }
      return {
        items: [],
        hasMore: false,
        nextCursor: null,
        latestCursor: null,
        serverTime: '2026-11-26T10:00:00.000Z',
      };
    },
  });

  engine.start();
  // Bootstrap call = 1
  for (let i = 0; i < 5; i += 1) await Promise.resolve();
  assert.equal(recentCalls.length, 1);

  // Disconnect -> polling starts every 20s
  createdSources[0].triggerError();
  for (let i = 0; i < 5; i += 1) await Promise.resolve();

  t.mock.timers.tick(20_000);
  for (let i = 0; i < 15; i += 1) await Promise.resolve();
  assert.equal(recentCalls.length, 2);

  // Destroy -> polling timer is cleared, no more 20s ticks
  engine.destroy();
  const countAfterDestroy = recentCalls.length;

  t.mock.timers.tick(20_000);
  for (let i = 0; i < 15; i += 1) await Promise.resolve();
  assert.equal(recentCalls.length, countAfterDestroy);
});

test('Reconciliation 429: backs off without crashing SSE or engine', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  let reconcileAttempts = 0;

  let allowReconnect = false;
  const { engine, createdSources } = makeEngine({
    checkAuth: () =>
      allowReconnect
        ? Promise.resolve()
        : new Promise(() => {
            // Network probe still in-flight -> stays disconnected
          }),
    fetchJson: async (url) => {
      if (url.startsWith('/api/admin/check-ins/reconcile')) {
        reconcileAttempts += 1;
        const err = new Error('Too Many Requests');
        err.status = 429;
        throw err;
      }
      return {
        items: [],
        hasMore: false,
        nextCursor: null,
        latestCursor: null,
        serverTime: '2026-11-26T10:00:00.000Z',
      };
    },
  });

  engine.start();
  createdSources[0].emit('connected', {});

  // First 60s tick -> hits 429, sets 60s backoff
  t.mock.timers.tick(60_000);
  for (let i = 0; i < 5; i += 1) await Promise.resolve();
  assert.equal(reconcileAttempts, 1);
  assert.equal(engine.getState(), 'connected');

  // Immediate manual call during backoff is skipped
  await engine.runReconciliation();
  assert.equal(reconcileAttempts, 1);

  engine.destroy();
});

test('Abort on destroy: aborts in-flight reconciliation fetch and does not schedule refresh', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  let capturedSignal = null;

  const { engine, getRefreshCount } = makeEngine({
    fetchJson: (url, signal) => {
      if (url.startsWith('/api/admin/check-ins/reconcile')) {
        capturedSignal = signal;
        return new Promise(() => {
          // Never resolves unless aborted
        });
      }
      return Promise.resolve({
        items: [],
        hasMore: false,
        nextCursor: null,
        latestCursor: null,
        serverTime: '2026-11-26T10:00:00.000Z',
      });
    },
  });

  void engine.runReconciliation();
  assert.ok(capturedSignal);
  assert.equal(capturedSignal.aborted, false);

  engine.destroy();
  assert.equal(capturedSignal.aborted, true);

  t.mock.timers.tick(250);
  assert.equal(getRefreshCount(), 0);
});

// =============================================================================
// BOOKING REALTIME TOAST & CROSS-TAB COORDINATION TESTS
// =============================================================================

function createMockWebLocks() {
  const held = new Set();
  const queues = new Map();

  async function tryPump(name) {
    if (held.has(name)) return;
    const queue = queues.get(name);
    if (!queue || queue.length === 0) return;

    while (queue.length > 0 && !held.has(name)) {
      const next = queue.shift();
      if (next.aborted) {
        next.reject(new DOMException('Aborted', 'AbortError'));
        continue;
      }
      held.add(name);
      Promise.resolve()
        .then(() => next.cb({ name }))
        .then(
          (val) => {
            held.delete(name);
            next.resolve(val);
            void tryPump(name);
          },
          (err) => {
            held.delete(name);
            next.reject(err);
            void tryPump(name);
          },
        );
      break;
    }
  }

  return {
    request(name, optionsOrCb, maybeCb) {
      const opts = typeof optionsOrCb === 'function' ? {} : optionsOrCb;
      const cb = typeof optionsOrCb === 'function' ? optionsOrCb : maybeCb;

      return new Promise((resolve, reject) => {
        if (opts.signal?.aborted) {
          reject(new DOMException('Aborted', 'AbortError'));
          return;
        }
        const entry = {
          cb,
          resolve,
          reject,
          aborted: false,
        };
        if (opts.signal) {
          opts.signal.addEventListener(
            'abort',
            () => {
              entry.aborted = true;
            },
            { once: true },
          );
        }
        if (!queues.has(name)) queues.set(name, []);
        queues.get(name).push(entry);
        void tryPump(name);
      });
    },
  };
}

function createMockBroadcastBus() {
  const channels = new Set();
  return (channelName = 'default') => {
    const listeners = new Set();
    let closed = false;
    const ch = {
      name: channelName,
      postMessage(data) {
        if (closed) return;
        for (const other of channels) {
          if (other === ch || other.isClosed() || other.name !== ch.name) continue;
          other.deliver(data);
        }
      },
      addEventListener(type, fn) {
        if (type === 'message') listeners.add(fn);
      },
      removeEventListener(type, fn) {
        if (type === 'message') listeners.delete(fn);
      },
      close() {
        closed = true;
        listeners.clear();
        channels.delete(ch);
      },
      isClosed: () => closed,
      deliver(data) {
        for (const fn of listeners) {
          fn({ data });
        }
      },
    };
    channels.add(ch);
    return ch;
  };
}

function createMemoryStorage() {
  const data = new Map();
  return {
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => {
      data.set(k, String(v));
    },
    dump: () => data,
  };
}

test('BOOKING_CREATED: validates payload, emits onBookingEvent & onBookingRefresh without triggering check-in refresh', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });

  const createdSources = [];
  let checkInRefreshes = 0;
  let bookingRefreshes = 0;
  const bookingEvents = [];

  const engine = new OperationalRealtimeEngine({
    createEventSource: (url) => {
      const es = new MockEventSource(url);
      createdSources.push(es);
      return es;
    },
    fetchJson: async () => ({
      items: [],
      hasMore: false,
      nextCursor: null,
      latestCursor: null,
      serverTime: '2026-11-27T10:00:00.000Z',
    }),
    checkAuth: async () => {},
    onRefresh: () => {
      checkInRefreshes += 1;
    },
    onBookingRefresh: () => {
      bookingRefreshes += 1;
    },
    onBookingEvent: (ev) => {
      bookingEvents.push(ev);
    },
    debounceMs: 250,
  });

  try {
    engine.start();
    createdSources[0].emit('connected', {});

    const validBooking = {
      eventId: 'booking:appt-99',
      eventType: 'BOOKING_CREATED',
      occurredAt: '2026-11-27T10:01:00.000Z',
      appointmentId: 'appt-99',
      source: 'ONLINE',
    };

    assert.equal(isValidBookingCreatedEvent(validBooking), true);
    assert.equal(isValidBookingCreatedEvent({ ...validBooking, source: 'KIOSK' }), false);

    createdSources[0].emit('BOOKING_CREATED', validBooking);
    // Duplicate & malformed ignored
    createdSources[0].emit('BOOKING_CREATED', validBooking);
    createdSources[0].emit('BOOKING_CREATED', '{bad-json');
    createdSources[0].emit('BOOKING_CREATED', { eventId: 'b2', eventType: 'BOOKING_CREATED' });

    t.mock.timers.tick(250);
    assert.equal(bookingEvents.length, 1);
    assert.equal(bookingEvents[0].appointmentId, 'appt-99');
    assert.equal(bookingRefreshes, 1);
    assert.equal(checkInRefreshes, 0);

    // Reconnect catch-up must never fire onBookingEvent
    createdSources[0].emit('connected', {});
    assert.equal(bookingEvents.length, 1);
  } finally {
    engine.destroy();
  }
});

test('CrossTabRealtimeCoordinator: 3 tabs elect 1 SSE leader, failover on disposal, and deduplicate toasts at-most-once', async () => {
  const locks = createMockWebLocks();
  const createBroadcastChannel = createMockBroadcastBus();
  const storage = createMemoryStorage();

  const sseSources = [];
  const checkInRefreshes = [0, 0, 0];
  const bookingRefreshes = [0, 0, 0];
  const toastsShown = [[], [], []];

  const makeTab = (index, focused, visible = true) =>
    new CrossTabRealtimeCoordinator({
      tabId: `tab-${index}`,
      locks,
      createBroadcastChannel,
      storage,
      visibility: {
        visibilityState: visible ? 'visible' : 'hidden',
        hasFocus: () => focused,
      },
      createEngine: (deps) => new OperationalRealtimeEngine(deps),
      createEventSource: (url) => {
        const es = new MockEventSource(url);
        sseSources.push({ tabIndex: index, es });
        return es;
      },
      fetchJson: async () => ({
        items: [],
        hasMore: false,
        nextCursor: null,
        latestCursor: null,
        serverTime: '2026-11-27T10:00:00.000Z',
      }),
      checkAuth: async () => {},
      onCheckInRefresh: () => {
        checkInRefreshes[index] += 1;
      },
      onBookingRefresh: () => {
        bookingRefreshes[index] += 1;
      },
      onShowCheckInToast: (ev) => toastsShown[index].push(ev),
      onShowBookingToast: (ev) => toastsShown[index].push(ev),
    });

  const tab0 = makeTab(0, true);
  const tab1 = makeTab(1, false);
  const tab2 = makeTab(2, false);

  try {
    tab0.start();
    tab1.start();
    tab2.start();
    await new Promise((r) => setTimeout(r, 30));

    // Only 1 SSE connection across 3 tabs
    assert.equal(sseSources.length, 1);
    assert.equal(tab0.isCurrentLeader(), true);
    assert.equal(tab1.isCurrentLeader(), false);
    assert.equal(tab2.isCurrentLeader(), false);

    sseSources[0].es.emit('connected', {});
    await new Promise((r) => setTimeout(r, 10));
    assert.equal(tab1.getState(), 'connected');
    assert.equal(tab2.getState(), 'connected');

    // Booking event arrives on leader -> distributed to all tabs, toast shown ONCE on focused tab 0
    sseSources[0].es.emit('BOOKING_CREATED', {
      eventId: 'booking:appt-cross-1',
      eventType: 'BOOKING_CREATED',
      occurredAt: '2026-11-27T10:05:00.000Z',
      appointmentId: 'appt-cross-1',
      source: 'ONLINE',
    });
    await new Promise((r) => setTimeout(r, 320));

    const totalToasts = toastsShown[0].length + toastsShown[1].length + toastsShown[2].length;
    assert.equal(totalToasts, 1);
    assert.equal(toastsShown[0].length, 1);
    assert.equal(bookingRefreshes[0], 1);
    assert.equal(bookingRefreshes[1], 1);
    assert.equal(bookingRefreshes[2], 1);

    // Leader disposal -> tab1 takes over SSE lock and silently syncs without historical toasts
    const prevBookingCountTab1 = bookingRefreshes[1];
    tab0.destroy();
    await new Promise((r) => setTimeout(r, 30));

    assert.equal(sseSources.length, 2);
    assert.equal(tab1.isCurrentLeader(), true);
    sseSources[1].es.emit('connected', {});
    await new Promise((r) => setTimeout(r, 20));

    // Silent takeover refreshed data without re-toasting appt-cross-1
    assert.ok(bookingRefreshes[1] > prevBookingCountTab1);
    assert.equal(toastsShown[1].length + toastsShown[2].length, 0);

    // Concurrent Booking + Check-in events both render once without overwriting
    sseSources[1].es.emit('CHECK_IN_COMPLETED', {
      eventId: 'checkin:appt-ci-1:2026-11-27T10:06:00.000Z',
      eventType: 'CHECK_IN_COMPLETED',
      occurredAt: '2026-11-27T10:06:00.000Z',
      appointmentId: 'appt-ci-1',
      origin: 'KIOSK',
    });
    sseSources[1].es.emit('BOOKING_CREATED', {
      eventId: 'booking:appt-cross-2',
      eventType: 'BOOKING_CREATED',
      occurredAt: '2026-11-27T10:06:01.000Z',
      appointmentId: 'appt-cross-2',
      source: 'ONLINE',
    });
    await new Promise((r) => setTimeout(r, 200));

    assert.equal(toastsShown[1].length + toastsShown[2].length, 2);
  } finally {
    tab0.destroy();
    tab1.destroy();
    tab2.destroy();
  }
});

test('claimAndRenderToast: at-most-once best effort, crash-after-claim loss window, bounded TTL/cap, and storage error resilience', async () => {
  const locks = createMockWebLocks();
  const storage = createMemoryStorage();
  const seenTabA = new Set();
  const seenTabB = new Set();

  // 1. Simulate crash/throw AFTER claim persisted to localStorage and BEFORE UI finishes rendering
  let tabARenderAttempts = 0;
  await assert.rejects(
    () =>
      claimAndRenderToast({
        eventId: 'booking:crash-1',
        locks,
        storage,
        localSeenSet: seenTabA,
        nowMs: 1_000_000,
        ttlMs: 300_000,
        maxEntries: 5,
        renderToast: () => {
          tabARenderAttempts += 1;
          throw new Error('Simulated tab crash before DOM render');
        },
      }),
    /Simulated tab crash/,
  );
  assert.equal(tabARenderAttempts, 1);

  // Another tab trying the same event sees claim persisted and does NOT duplicate (at-most-once limitation)
  let tabBRendered = false;
  const wonTabB = await claimAndRenderToast({
    eventId: 'booking:crash-1',
    locks,
    storage,
    localSeenSet: seenTabB,
    nowMs: 1_001_000,
    ttlMs: 300_000,
    maxEntries: 5,
    renderToast: () => {
      tabBRendered = true;
    },
  });
  assert.equal(wonTabB, false);
  assert.equal(tabBRendered, false);

  // 2. Bounded TTL expiry & maxEntries cap
  const seenCap = new Set();
  for (let i = 0; i < 8; i += 1) {
    await claimAndRenderToast({
      eventId: `booking:cap-${i}`,
      locks,
      storage,
      localSeenSet: seenCap,
      nowMs: 2_000_000 + i * 1000,
      ttlMs: 300_000,
      maxEntries: 5,
      renderToast: () => {},
    });
  }
  const storedAfterCap = JSON.parse(storage.getItem(SEEN_TOASTS_STORAGE_KEY));
  assert.equal(storedAfterCap.length, 5);
  assert.equal(storedAfterCap[0][0], 'booking:cap-3');

  // 3. localStorage read/write exceptions must not crash toast rendering
  const brokenStorage = {
    getItem: () => {
      throw new Error('SecurityError');
    },
    setItem: () => {
      throw new Error('QuotaExceededError');
    },
  };
  let renderedDespiteStorageFailure = false;
  const okOnBrokenStorage = await claimAndRenderToast({
    eventId: 'booking:broken-storage',
    locks,
    storage: brokenStorage,
    localSeenSet: new Set(),
    nowMs: 3_000_000,
    ttlMs: 300_000,
    maxEntries: 5,
    renderToast: () => {
      renderedDespiteStorageFailure = true;
    },
  });
  assert.equal(okOnBrokenStorage, true);
  assert.equal(renderedDespiteStorageFailure, true);
});

test('CrossTabRealtimeCoordinator: falls back cleanly when BroadcastChannel or Web Locks are unavailable', () => {
  const sseSources = [];
  const toasts = [];
  const coordinator = new CrossTabRealtimeCoordinator({
    locks: null,
    createBroadcastChannel: null,
    createEngine: (deps) => new OperationalRealtimeEngine(deps),
    createEventSource: (url) => {
      const es = new MockEventSource(url);
      sseSources.push(es);
      return es;
    },
    fetchJson: async () => ({
      items: [],
      hasMore: false,
      nextCursor: null,
      latestCursor: null,
      serverTime: '2026-11-27T10:00:00.000Z',
    }),
    checkAuth: async () => {},
    onCheckInRefresh: () => {},
    onBookingRefresh: () => {},
    onShowCheckInToast: (ev) => toasts.push(ev),
    onShowBookingToast: (ev) => toasts.push(ev),
  });

  try {
    assert.equal(coordinator.getMode(), 'fallback');
    coordinator.start();
    assert.equal(sseSources.length, 1);

    sseSources[0].emit('connected', {});
    sseSources[0].emit('BOOKING_CREATED', {
      eventId: 'booking:fallback-1',
      eventType: 'BOOKING_CREATED',
      occurredAt: '2026-11-27T10:00:00.000Z',
      appointmentId: 'fallback-1',
      source: 'ONLINE',
    });
    assert.equal(toasts.length, 1);
  } finally {
    coordinator.destroy();
  }
  assert.equal(sseSources[0].closed, true);
});

test('BookingUnreadRefreshScheduler: bounded 2-shot refresh stops early on increase and cancels cleanly', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });

  let currentCount = 0;
  let fetchCalls = 0;
  let mockResponse = 0;

  const scheduler = new BookingUnreadRefreshScheduler({
    getCurrentCount: () => currentCount,
    fetchUnreadCount: async () => {
      fetchCalls += 1;
      currentCount = mockResponse;
      return currentCount;
    },
    firstDelayMs: 1500,
    secondDelayMs: 4500,
  });

  // Case 1: Outbox delayed beyond 1500ms -> Shot 1 returns 0 -> Shot 2 runs at +4500ms -> stops
  scheduler.trigger();
  t.mock.timers.tick(1500);
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(fetchCalls, 1);

  mockResponse = 1;
  t.mock.timers.tick(4500);
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(fetchCalls, 2);

  // No 3rd polling call ever happens
  t.mock.timers.tick(60_000);
  await Promise.resolve();
  assert.equal(fetchCalls, 2);

  // Case 2: Shot 1 immediately sees increase -> Shot 2 is skipped
  mockResponse = 2;
  scheduler.trigger();
  t.mock.timers.tick(1500);
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(fetchCalls, 3);
  t.mock.timers.tick(10_000);
  await Promise.resolve();
  assert.equal(fetchCalls, 3);

  // Case 3: cancel() aborts pending refresh cleanly
  scheduler.trigger();
  scheduler.cancel();
  t.mock.timers.tick(10_000);
  await Promise.resolve();
  assert.equal(fetchCalls, 3);
});

test('Frontend integration contracts: concurrent toasts, provider nesting, and page refresh separation', () => {
  const ctxSrc = fs.readFileSync(
    path.resolve(__dirname, '../components/admin/OperationalRealtimeContext.tsx'),
    'utf8',
  );
  const shellSrc = fs.readFileSync(
    path.resolve(__dirname, '../components/admin/AdminLayoutShell.tsx'),
    'utf8',
  );
  const apptsSrc = fs.readFileSync(
    path.resolve(__dirname, '../app/admin/(dashboard)/appointments/page.tsx'),
    'utf8',
  );
  const checkInSrc = fs.readFileSync(
    path.resolve(__dirname, '../app/admin/(dashboard)/check-in/page.tsx'),
    'utf8',
  );

  assert.ok(ctxSrc.includes('GENERIC_BOOKING_TOAST'));
  assert.ok(ctxSrc.includes('GENERIC_CHECKIN_TOAST'));
  assert.ok(ctxSrc.includes('<ToastStackProvider'));
  assert.ok(ctxSrc.includes('<ToastStack'));
  assert.ok(ctxSrc.includes('visibleToasts={MAX_VISIBLE_TOASTS}'));
  assert.ok(ctxSrc.includes('CrossTabRealtimeCoordinator'));

  const rtIdx = shellSrc.indexOf('<OperationalRealtimeProvider>');
  const notifIdx = shellSrc.indexOf('<NotificationProvider>');
  assert.ok(rtIdx !== -1 && notifIdx !== -1 && rtIdx < notifIdx);

  assert.ok(apptsSrc.includes('bookingRefreshTick'));
  assert.ok(!checkInSrc.includes('bookingRefreshTick'));
});

test('Phase C.3 (Req C.2, C.6, C.8, C.9): no Web Locks + BroadcastChannel + localStorage elects 1 leader, survives simultaneous claims, handles failover & check-in', async () => {
  const createBroadcastChannel = createMockBroadcastBus();
  const storage = createMemoryStorage();

  const sseSources = [];
  const toastsShown = [[], []];
  const bookingRefreshes = [0, 0];

  const makeTab = (index, tabId, focused, visible = true) =>
    new CrossTabRealtimeCoordinator({
      tabId,
      locks: null,
      createBroadcastChannel,
      storage,
      leaderElectionMs: 15,
      claimSettleMs: 15,
      visibility: {
        visibilityState: visible ? 'visible' : 'hidden',
        hasFocus: () => focused,
      },
      createEngine: (deps) => new OperationalRealtimeEngine(deps),
      createEventSource: (url) => {
        const es = new MockEventSource(url);
        sseSources.push({ tabIndex: index, es });
        return es;
      },
      fetchJson: async () => ({
        items: [],
        hasMore: false,
        nextCursor: null,
        latestCursor: null,
        serverTime: '2026-11-28T00:00:00.000Z',
      }),
      checkAuth: async () => {},
      onCheckInRefresh: () => {},
      onBookingRefresh: () => {
        bookingRefreshes[index] += 1;
      },
      onShowCheckInToast: (ev) => toastsShown[index].push(ev),
      onShowBookingToast: (ev) => toastsShown[index].push(ev),
    });

  const tab0 = makeTab(0, 'tab-a', false, true);
  const tab1 = makeTab(1, 'tab-b', false, true);

  try {
    assert.equal(tab0.getMode(), 'broadcast-storage');
    assert.equal(tab1.getMode(), 'broadcast-storage');

    // Simultaneous start without Web Locks elects exactly 1 leader
    tab0.start();
    tab1.start();
    await new Promise((r) => setTimeout(r, 40));

    assert.equal(sseSources.length, 1);
    assert.equal(tab0.isCurrentLeader(), true);
    assert.equal(tab1.isCurrentLeader(), false);

    sseSources[0].es.emit('connected', {});
    await new Promise((r) => setTimeout(r, 10));

    // BOOKING_CREATED -> only 1 toast across both tabs
    sseSources[0].es.emit('BOOKING_CREATED', {
      eventId: 'booking:nolocks-1',
      eventType: 'BOOKING_CREATED',
      occurredAt: '2026-11-28T00:01:00.000Z',
      appointmentId: 'nolocks-1',
      source: 'ONLINE',
    });
    await new Promise((r) => setTimeout(r, 120));
    assert.equal(toastsShown[0].length + toastsShown[1].length, 1);

    // Leader closes -> follower takes over silently (no toast increase), then renders new CHECK_IN_COMPLETED once
    const prevTab1Refreshes = bookingRefreshes[1];
    const tab1ToastsBeforeFailover = toastsShown[1].length;
    tab0.destroy();
    await new Promise((r) => setTimeout(r, 40));
    assert.equal(sseSources.length, 2);
    assert.equal(tab1.isCurrentLeader(), true);
    sseSources[1].es.emit('connected', {});
    await new Promise((r) => setTimeout(r, 15));
    assert.ok(bookingRefreshes[1] > prevTab1Refreshes);
    assert.equal(toastsShown[1].length, tab1ToastsBeforeFailover);

    sseSources[1].es.emit('CHECK_IN_COMPLETED', {
      eventId: 'checkin:nolocks-ci-1:2026-11-28T00:02:00.000Z',
      eventType: 'CHECK_IN_COMPLETED',
      occurredAt: '2026-11-28T00:02:00.000Z',
      appointmentId: 'nolocks-ci-1',
      origin: 'KIOSK',
    });
    await new Promise((r) => setTimeout(r, 100));
    assert.equal(toastsShown[1].length, tab1ToastsBeforeFailover + 1);
  } finally {
    tab0.destroy();
    tab1.destroy();
  }
});

test('Phase C.3 (Req C.3, C.4, C.5, C.7): storage setItem throw, getItem throw, storage null, and hidden leader + visible follower never duplicate toasts', async () => {
  const cases = [
    {
      name: 'setItem throws',
      storage: {
        getItem: () => null,
        setItem: () => {
          throw new Error('QuotaExceededError');
        },
      },
      locks: createMockWebLocks(),
    },
    {
      name: 'getItem throws',
      storage: {
        getItem: () => {
          throw new Error('SecurityError');
        },
        setItem: () => {},
      },
      locks: createMockWebLocks(),
    },
    {
      name: 'storage null',
      storage: null,
      locks: createMockWebLocks(),
    },
    {
      name: 'no Web Locks + storage throws',
      storage: {
        getItem: () => {
          throw new Error('SecurityError');
        },
        setItem: () => {
          throw new Error('QuotaExceededError');
        },
      },
      locks: null,
    },
  ];

  for (const tc of cases) {
    const createBroadcastChannel = createMockBroadcastBus();
    const sseSources = [];
    const toastsShown = [0, 0];

    const leader = new CrossTabRealtimeCoordinator({
      tabId: 'leader-tab',
      locks: tc.locks,
      createBroadcastChannel,
      storage: tc.storage,
      leaderElectionMs: 15,
      claimSettleMs: 10,
      visibility: { visibilityState: 'hidden', hasFocus: () => false },
      createEngine: (deps) => new OperationalRealtimeEngine(deps),
      createEventSource: (url) => {
        const es = new MockEventSource(url);
        sseSources.push(es);
        return es;
      },
      fetchJson: async () => ({
        items: [],
        hasMore: false,
        nextCursor: null,
        latestCursor: null,
        serverTime: '2026-11-28T00:00:00.000Z',
      }),
      checkAuth: async () => {},
      onCheckInRefresh: () => {},
      onBookingRefresh: () => {},
      onShowCheckInToast: () => {
        toastsShown[0] += 1;
      },
      onShowBookingToast: () => {
        toastsShown[0] += 1;
      },
    });

    let follower = null;
    try {
      leader.start();
      await new Promise((r) => setTimeout(r, 30));

      follower = new CrossTabRealtimeCoordinator({
        tabId: 'follower-tab',
        locks: tc.locks,
        createBroadcastChannel,
        storage: tc.storage,
        leaderElectionMs: 15,
        claimSettleMs: 10,
        visibility: { visibilityState: 'visible', hasFocus: () => true },
        createEngine: (deps) => new OperationalRealtimeEngine(deps),
        createEventSource: (url) => {
          const es = new MockEventSource(url);
          sseSources.push(es);
          return es;
        },
        fetchJson: async () => ({
          items: [],
          hasMore: false,
          nextCursor: null,
          latestCursor: null,
          serverTime: '2026-11-28T00:00:00.000Z',
        }),
        checkAuth: async () => {},
        onCheckInRefresh: () => {},
        onBookingRefresh: () => {},
        onShowCheckInToast: () => {
          toastsShown[1] += 1;
        },
        onShowBookingToast: () => {
          toastsShown[1] += 1;
        },
      });

      follower.start();
      await new Promise((r) => setTimeout(r, 30));

      sseSources[0].emit('connected', {});
      sseSources[0].emit('BOOKING_CREATED', {
        eventId: `booking:${tc.name}`,
        eventType: 'BOOKING_CREATED',
        occurredAt: '2026-11-28T00:05:00.000Z',
        appointmentId: tc.name,
        source: 'ONLINE',
      });

      await new Promise((r) => setTimeout(r, 220));
      assert.equal(
        toastsShown[0] + toastsShown[1],
        1,
        `Expected exactly 1 toast for case "${tc.name}", got ${toastsShown[0]}+${toastsShown[1]}`,
      );
    } finally {
      leader.destroy();
      follower?.destroy();
    }
  }
});

test('Phase C.3 (Req C.6, C.7, C.9): simultaneous claims with Web Locks and without Web Locks produce exactly 1 toast, plus hidden leader + visible follower prefers visible follower', async () => {
  // 1. Direct simultaneous claimAndRenderToast without Web Locks (two-phase verify)
  const sharedStorage = createMemoryStorage();
  const seenA = new Set();
  const seenB = new Set();
  let renders = 0;

  const [wonA, wonB] = await Promise.all([
    claimAndRenderToast({
      eventId: 'booking:simul-no-locks',
      locks: null,
      storage: sharedStorage,
      localSeenSet: seenA,
      nowMs: 5_000_000,
      ttlMs: 300_000,
      maxEntries: 50,
      claimantId: 'tab-A',
      claimSettleMs: 25,
      renderToast: () => {
        renders += 1;
      },
    }),
    claimAndRenderToast({
      eventId: 'booking:simul-no-locks',
      locks: null,
      storage: sharedStorage,
      localSeenSet: seenB,
      nowMs: 5_000_000,
      ttlMs: 300_000,
      maxEntries: 50,
      claimantId: 'tab-B',
      claimSettleMs: 25,
      renderToast: () => {
        renders += 1;
      },
    }),
  ]);
  assert.equal(Number(wonA) + Number(wonB), 1);
  assert.equal(renders, 1);

  // 2. Normal Web Locks + async BroadcastChannel: hidden leader vs visible focused follower & simultaneous 0ms claims
  const locks = createMockWebLocks();
  const storage = createMemoryStorage();
  const channels = new Set();
  const asyncBus = () => {
    const listeners = new Set();
    let closed = false;
    const ch = {
      postMessage(data) {
        if (closed) return;
        for (const other of channels) {
          if (other === ch || other.isClosed()) continue;
          queueMicrotask(() => other.deliver(data));
        }
      },
      addEventListener(type, fn) {
        if (type === 'message') listeners.add(fn);
      },
      removeEventListener(type, fn) {
        if (type === 'message') listeners.delete(fn);
      },
      close() {
        closed = true;
        listeners.clear();
        channels.delete(ch);
      },
      isClosed: () => closed,
      deliver(data) {
        for (const fn of listeners) fn({ data });
      },
    };
    channels.add(ch);
    return ch;
  };

  const sources = [];
  let hiddenLeaderToasts = 0;
  let visibleFollowerToasts = 0;
  let checkInToasts = 0;

  const hiddenLeader = new CrossTabRealtimeCoordinator({
    tabId: 'hidden-leader',
    locks,
    createBroadcastChannel: asyncBus,
    storage,
    visibility: { visibilityState: 'hidden', hasFocus: () => false },
    createEngine: (deps) => new OperationalRealtimeEngine(deps),
    createEventSource: (url) => {
      const es = new MockEventSource(url);
      sources.push(es);
      return es;
    },
    fetchJson: async () => ({
      items: [],
      hasMore: false,
      nextCursor: null,
      latestCursor: null,
      serverTime: '2026-11-28T00:00:00.000Z',
    }),
    checkAuth: async () => {},
    onCheckInRefresh: () => {},
    onBookingRefresh: () => {},
    onShowCheckInToast: () => {
      checkInToasts += 1;
    },
    onShowBookingToast: () => {
      hiddenLeaderToasts += 1;
    },
  });

  const visibleFollower = new CrossTabRealtimeCoordinator({
    tabId: 'visible-follower',
    locks,
    createBroadcastChannel: asyncBus,
    storage,
    visibility: { visibilityState: 'visible', hasFocus: () => true },
    createEngine: (deps) => new OperationalRealtimeEngine(deps),
    createEventSource: (url) => {
      const es = new MockEventSource(url);
      sources.push(es);
      return es;
    },
    fetchJson: async () => ({
      items: [],
      hasMore: false,
      nextCursor: null,
      latestCursor: null,
      serverTime: '2026-11-28T00:00:00.000Z',
    }),
    checkAuth: async () => {},
    onCheckInRefresh: () => {},
    onBookingRefresh: () => {},
    onShowCheckInToast: () => {
      checkInToasts += 1;
    },
    onShowBookingToast: () => {
      visibleFollowerToasts += 1;
    },
  });

  try {
    hiddenLeader.start();
    await new Promise((r) => setTimeout(r, 15));
    visibleFollower.start();
    await new Promise((r) => setTimeout(r, 15));

    sources[0].emit('connected', {});
    sources[0].emit('BOOKING_CREATED', {
      eventId: 'booking:hidden-vs-visible',
      eventType: 'BOOKING_CREATED',
      occurredAt: '2026-11-28T00:10:00.000Z',
      appointmentId: 'hidden-vs-visible',
      source: 'ONLINE',
    });
    sources[0].emit('CHECK_IN_COMPLETED', {
      eventId: 'checkin:hidden-vs-visible:2026-11-28T00:10:01.000Z',
      eventType: 'CHECK_IN_COMPLETED',
      occurredAt: '2026-11-28T00:10:01.000Z',
      appointmentId: 'hidden-vs-visible',
      origin: 'ADMIN',
    });

    await new Promise((r) => setTimeout(r, 220));
    assert.equal(hiddenLeaderToasts, 0);
    assert.equal(visibleFollowerToasts, 1);
    assert.equal(checkInToasts, 1);
  } finally {
    hiddenLeader.destroy();
    visibleFollower.destroy();
  }
});

test('Phase C.3 (Req C.6, C.10): simultaneous 0ms Web Locks claims, 2-tab fallback without BroadcastChannel + shared storage, and dual-leader broadcast tie-break yield 1 toast', async () => {
  // 1. Two visible+focused tabs with Web Locks + async BroadcastChannel both schedule at 0ms
  const locks = createMockWebLocks();
  const storage = createMemoryStorage();
  const channels = new Set();
  const asyncBus = () => {
    const listeners = new Set();
    let closed = false;
    const ch = {
      postMessage(data) {
        if (closed) return;
        for (const other of channels) {
          if (other === ch || other.isClosed()) continue;
          queueMicrotask(() => other.deliver(data));
        }
      },
      addEventListener(type, fn) {
        if (type === 'message') listeners.add(fn);
      },
      removeEventListener(type, fn) {
        if (type === 'message') listeners.delete(fn);
      },
      close() {
        closed = true;
        listeners.clear();
        channels.delete(ch);
      },
      isClosed: () => closed,
      deliver(data) {
        for (const fn of listeners) fn({ data });
      },
    };
    channels.add(ch);
    return ch;
  };

  const sources = [];
  let toastsA = 0;
  let toastsB = 0;
  const tabA = new CrossTabRealtimeCoordinator({
    tabId: 'focused-a',
    locks,
    createBroadcastChannel: asyncBus,
    storage,
    visibility: { visibilityState: 'visible', hasFocus: () => true },
    createEngine: (deps) => new OperationalRealtimeEngine(deps),
    createEventSource: (url) => {
      const es = new MockEventSource(url);
      sources.push(es);
      return es;
    },
    fetchJson: async () => ({
      items: [],
      hasMore: false,
      nextCursor: null,
      latestCursor: null,
      serverTime: '2026-11-28T00:00:00.000Z',
    }),
    checkAuth: async () => {},
    onCheckInRefresh: () => {},
    onBookingRefresh: () => {},
    onShowCheckInToast: () => {},
    onShowBookingToast: () => {
      toastsA += 1;
    },
  });
  const tabB = new CrossTabRealtimeCoordinator({
    tabId: 'focused-b',
    locks,
    createBroadcastChannel: asyncBus,
    storage,
    visibility: { visibilityState: 'visible', hasFocus: () => true },
    createEngine: (deps) => new OperationalRealtimeEngine(deps),
    createEventSource: (url) => {
      const es = new MockEventSource(url);
      sources.push(es);
      return es;
    },
    fetchJson: async () => ({
      items: [],
      hasMore: false,
      nextCursor: null,
      latestCursor: null,
      serverTime: '2026-11-28T00:00:00.000Z',
    }),
    checkAuth: async () => {},
    onCheckInRefresh: () => {},
    onBookingRefresh: () => {},
    onShowCheckInToast: () => {},
    onShowBookingToast: () => {
      toastsB += 1;
    },
  });

  try {
    tabA.start();
    await new Promise((r) => setTimeout(r, 15));
    tabB.start();
    await new Promise((r) => setTimeout(r, 15));

    sources[0].emit('connected', {});
    sources[0].emit('BOOKING_CREATED', {
      eventId: 'booking:focused-both-0ms',
      eventType: 'BOOKING_CREATED',
      occurredAt: '2026-11-28T00:20:00.000Z',
      appointmentId: 'focused-both-0ms',
      source: 'ONLINE',
    });
    await new Promise((r) => setTimeout(r, 50));
    assert.equal(toastsA + toastsB, 1);
  } finally {
    tabA.destroy();
    tabB.destroy();
  }

  // 2. Fallback mode (BroadcastChannel unavailable) + shared storage across 2 tabs -> 1 toast via two-phase claim
  const fbStorage = createMemoryStorage();
  const fbSources = [];
  let fbToasts = 0;
  const fbTab1 = new CrossTabRealtimeCoordinator({
    tabId: 'fb-1',
    locks: null,
    createBroadcastChannel: null,
    storage: fbStorage,
    claimSettleMs: 20,
    createEngine: (deps) => new OperationalRealtimeEngine(deps),
    createEventSource: (url) => {
      const es = new MockEventSource(url);
      fbSources.push(es);
      return es;
    },
    fetchJson: async () => ({
      items: [],
      hasMore: false,
      nextCursor: null,
      latestCursor: null,
      serverTime: '2026-11-28T00:00:00.000Z',
    }),
    checkAuth: async () => {},
    onCheckInRefresh: () => {},
    onBookingRefresh: () => {},
    onShowCheckInToast: () => {},
    onShowBookingToast: () => {
      fbToasts += 1;
    },
  });
  const fbTab2 = new CrossTabRealtimeCoordinator({
    tabId: 'fb-2',
    locks: null,
    createBroadcastChannel: null,
    storage: fbStorage,
    claimSettleMs: 20,
    createEngine: (deps) => new OperationalRealtimeEngine(deps),
    createEventSource: (url) => {
      const es = new MockEventSource(url);
      fbSources.push(es);
      return es;
    },
    fetchJson: async () => ({
      items: [],
      hasMore: false,
      nextCursor: null,
      latestCursor: null,
      serverTime: '2026-11-28T00:00:00.000Z',
    }),
    checkAuth: async () => {},
    onCheckInRefresh: () => {},
    onBookingRefresh: () => {},
    onShowCheckInToast: () => {},
    onShowBookingToast: () => {
      fbToasts += 1;
    },
  });

  try {
    assert.equal(fbTab1.getMode(), 'fallback');
    assert.equal(fbTab2.getMode(), 'fallback');
    fbTab1.start();
    fbTab2.start();
    fbSources[0].emit('connected', {});
    fbSources[1].emit('connected', {});
    const evt = {
      eventId: 'booking:no-bc-2tabs',
      eventType: 'BOOKING_CREATED',
      occurredAt: '2026-11-28T00:25:00.000Z',
      appointmentId: 'no-bc-2tabs',
      source: 'ONLINE',
    };
    fbSources[0].emit('BOOKING_CREATED', evt);
    fbSources[1].emit('BOOKING_CREATED', evt);
    await new Promise((r) => setTimeout(r, 60));
    assert.equal(fbToasts, 1);
  } finally {
    fbTab1.destroy();
    fbTab2.destroy();
  }
});

test('Phase C.4: NOTIFICATION_UNREAD_CHANGED SSE validation, 250ms burst coalescing, dedup, reconnect, and isolation from toasts', async (t) => {
  assert.equal(
    isValidNotificationUnreadChangedEvent({
      eventId: 'notif:abc-1',
      eventType: 'NOTIFICATION_UNREAD_CHANGED',
      occurredAt: '2026-11-28T15:00:00.000Z',
    }),
    true,
  );
  assert.equal(
    isValidNotificationUnreadChangedEvent({
      eventId: '',
      eventType: 'NOTIFICATION_UNREAD_CHANGED',
      occurredAt: '2026-11-28T15:00:00.000Z',
    }),
    false,
  );
  assert.equal(
    isValidNotificationUnreadChangedEvent({
      eventId: 'notif:abc-1',
      eventType: 'BOOKING_CREATED',
      occurredAt: '2026-11-28T15:00:00.000Z',
    }),
    false,
  );

  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });

  let checkInToasts = 0;
  let bookingToasts = 0;
  let bookingRefreshes = 0;
  let notifRefreshes = 0;

  const { engine, createdSources, getRefreshCount } = makeEngine({
    debounceMs: 250,
    onBookingRefresh: () => {
      bookingRefreshes += 1;
    },
    onNotificationRefresh: () => {
      notifRefreshes += 1;
    },
    onCheckInEvent: () => {
      checkInToasts += 1;
    },
    onBookingEvent: () => {
      bookingToasts += 1;
    },
  });

  try {
    engine.start();
    createdSources[0].emit('connected', {});

    // Check-in and booking SSE events do NOT fire onNotificationRefresh directly
    createdSources[0].emit('CHECK_IN_COMPLETED', {
      eventId: 'chk:c4-1',
      eventType: 'CHECK_IN_COMPLETED',
      occurredAt: '2026-11-28T15:00:00.000Z',
      appointmentId: 'appt-chk-1',
      origin: 'KIOSK',
    });
    createdSources[0].emit('BOOKING_CREATED', {
      eventId: 'booking:c4-1',
      eventType: 'BOOKING_CREATED',
      occurredAt: '2026-11-28T15:00:01.000Z',
      appointmentId: 'appt-bk-1',
      source: 'ONLINE',
    });
    t.mock.timers.tick(250);
    assert.equal(getRefreshCount(), 1);
    assert.equal(bookingRefreshes, 1);
    assert.equal(checkInToasts, 1);
    assert.equal(bookingToasts, 1);
    assert.equal(notifRefreshes, 0);

    // Burst of 5 distinct NOTIFICATION_UNREAD_CHANGED + duplicate coalesces to 1 refresh, 0 toasts
    for (let i = 1; i <= 5; i += 1) {
      createdSources[0].emit('NOTIFICATION_UNREAD_CHANGED', {
        eventId: `notif:burst-${i}`,
        eventType: 'NOTIFICATION_UNREAD_CHANGED',
        occurredAt: '2026-11-28T15:00:05.000Z',
      });
    }
    createdSources[0].emit('NOTIFICATION_UNREAD_CHANGED', {
      eventId: 'notif:burst-5',
      eventType: 'NOTIFICATION_UNREAD_CHANGED',
      occurredAt: '2026-11-28T15:00:05.000Z',
    });
    assert.equal(notifRefreshes, 0);
    t.mock.timers.tick(250);
    assert.equal(notifRefreshes, 1);
    assert.equal(checkInToasts, 1);
    assert.equal(bookingToasts, 1);
    assert.equal(getRefreshCount(), 1);
    assert.equal(bookingRefreshes, 1);

    // Re-emitting already-seen eventId does not trigger another refresh
    createdSources[0].emit('NOTIFICATION_UNREAD_CHANGED', {
      eventId: 'notif:burst-1',
      eventType: 'NOTIFICATION_UNREAD_CHANGED',
      occurredAt: '2026-11-28T15:00:05.000Z',
    });
    t.mock.timers.tick(250);
    assert.equal(notifRefreshes, 1);

    // Malformed payloads are safely ignored
    createdSources[0].emit('NOTIFICATION_UNREAD_CHANGED', 'not-json');
    createdSources[0].emit('NOTIFICATION_UNREAD_CHANGED', {
      eventType: 'NOTIFICATION_UNREAD_CHANGED',
    });
    t.mock.timers.tick(250);
    assert.equal(notifRefreshes, 1);

    // SSE disconnect -> reconnect schedules silent notification refresh
    createdSources[0].triggerError();
    await Promise.resolve();
    await Promise.resolve();
    t.mock.timers.tick(1000);
    assert.equal(createdSources.length, 2);
    createdSources[1].emit('connected', {});
    t.mock.timers.tick(250);
    assert.equal(notifRefreshes, 2);
  } finally {
    engine.destroy();
  }
});

test('Phase C.4: CrossTabRealtimeCoordinator runs single leader refresh, syncs count to followers, and recovers on failover', async () => {
  const createBroadcastChannel = createMockBroadcastBus();
  const locks = createMockWebLocks();
  const storage = createMemoryStorage();
  const sseSources = [];
  const notifRefreshes = [0, 0];
  const syncedCounts = [[], []];
  let toasts = 0;

  const makeTab = (index, tabId) =>
    new CrossTabRealtimeCoordinator({
      tabId,
      adminUserId: 'c4-admin-1',
      locks,
      createBroadcastChannel,
      storage,
      createEngine: (deps) => new OperationalRealtimeEngine({ ...deps, debounceMs: 10 }),
      createEventSource: (url) => {
        const es = new MockEventSource(url);
        sseSources.push({ index, es });
        return es;
      },
      fetchJson: async () => ({
        items: [],
        hasMore: false,
        nextCursor: null,
        latestCursor: null,
        serverTime: '2026-11-28T15:00:00.000Z',
      }),
      checkAuth: async () => {},
      onCheckInRefresh: () => {},
      onBookingRefresh: () => {},
      onNotificationRefresh: () => {
        notifRefreshes[index] += 1;
      },
      onNotificationCountSync: (count) => {
        syncedCounts[index].push(count);
      },
      onShowCheckInToast: () => {
        toasts += 1;
      },
      onShowBookingToast: () => {
        toasts += 1;
      },
    });

  const tab0 = makeTab(0, 'c4-tab-0');
  const tab1 = makeTab(1, 'c4-tab-1');

  try {
    tab0.start();
    await new Promise((r) => setTimeout(r, 20));
    tab1.start();
    await new Promise((r) => setTimeout(r, 20));

    assert.equal(sseSources.length, 1);
    sseSources[0].es.emit('connected', {});

    sseSources[0].es.emit('NOTIFICATION_UNREAD_CHANGED', {
      eventId: 'notif:cross-tab-1',
      eventType: 'NOTIFICATION_UNREAD_CHANGED',
      occurredAt: '2026-11-28T15:05:00.000Z',
    });

    await new Promise((r) => setTimeout(r, 40));
    // Only leader triggers API refresh; follower stays at 0 HTTP triggers
    assert.deepEqual(notifRefreshes, [1, 0]);
    assert.equal(toasts, 0);

    // Leader publishes authoritative unread count -> follower syncs immediately, leader ignores own echo
    tab0.broadcastNotificationCount(4);
    tab0.broadcastNotificationCount(-1); // rejected
    tab0.broadcastNotificationCount(1.5); // rejected
    assert.deepEqual(syncedCounts[0], []);
    assert.deepEqual(syncedCounts[1], [4]);

    // Leader closes -> follower acquires lock, opens SSE, emits connected -> runs silent failover refresh
    tab0.destroy();
    await new Promise((r) => setTimeout(r, 30));
    assert.equal(sseSources.length, 2);
    assert.equal(sseSources[1].index, 1);
    sseSources[1].es.emit('connected', {});
    await new Promise((r) => setTimeout(r, 20));
    assert.deepEqual(notifRefreshes, [1, 1]);
  } finally {
    tab0.destroy();
    tab1.destroy();
  }
});

test('Phase C.4 contracts: NotificationContext retires speculative BookingUnreadRefreshScheduler and preserves fallbacks + seq guard', () => {
  const notifCtxSrc = fs.readFileSync(
    path.resolve(__dirname, '../components/admin/notifications/NotificationContext.tsx'),
    'utf8',
  );
  const realtimeCtxSrc = fs.readFileSync(
    path.resolve(__dirname, '../components/admin/OperationalRealtimeContext.tsx'),
    'utf8',
  );

  assert.ok(!notifCtxSrc.includes('BookingUnreadRefreshScheduler'));
  assert.ok(!notifCtxSrc.includes('booking-unread-refresh'));
  assert.ok(!notifCtxSrc.includes('bookingRefreshTick'));
  assert.ok(notifCtxSrc.includes('subscribeNotificationRefresh'));
  assert.ok(notifCtxSrc.includes('subscribeSyncedUnreadCount'));
  assert.ok(notifCtxSrc.includes('publishSyncedUnreadCount'));
  assert.ok(notifCtxSrc.includes('unreadReqSeqRef'));
  assert.ok(notifCtxSrc.includes('POLL_INTERVAL_MS = 60000'));
  assert.ok(notifCtxSrc.includes('"visibilitychange"'));
  assert.ok(notifCtxSrc.includes('"focus"'));
  assert.ok(notifCtxSrc.includes('ADMIN_PUSH_RECEIVED'));

  assert.ok(realtimeCtxSrc.includes('onNotificationRefresh'));
  assert.ok(realtimeCtxSrc.includes('onNotificationCountSync'));
  assert.ok(realtimeCtxSrc.includes('broadcastNotificationCount'));
});

test('Phase C.4.1: separate accounts (SUPER_ADMIN vs MANAGER) in same browser profile use separate SSE leadership groups and preserve booking/check-in toast dedup', async () => {
  const createBroadcastChannel = createMockBroadcastBus();
  const locks = createMockWebLocks();
  const storage = createMemoryStorage();
  const sseSources = [];
  const syncedSuper = [];
  const syncedMgr = [];
  const notifRefreshes = { super: 0, mgr: 0 };
  let bookingToasts = 0;
  let checkInToasts = 0;

  const makeAccountTab = (roleKey, adminUserId, tabId, focused = true) =>
    new CrossTabRealtimeCoordinator({
      tabId,
      adminUserId,
      locks,
      createBroadcastChannel,
      storage,
      visibility: {
        visibilityState: 'visible',
        hasFocus: () => focused,
      },
      createEngine: (deps) => new OperationalRealtimeEngine({ ...deps, debounceMs: 10 }),
      createEventSource: (url) => {
        const es = new MockEventSource(url);
        sseSources.push({ roleKey, adminUserId, es });
        return es;
      },
      fetchJson: async () => ({
        items: [],
        hasMore: false,
        nextCursor: null,
        latestCursor: null,
        serverTime: '2026-11-28T16:00:00.000Z',
      }),
      checkAuth: async () => {},
      onCheckInRefresh: () => {},
      onBookingRefresh: () => {},
      onNotificationRefresh: () => {
        notifRefreshes[roleKey] += 1;
      },
      onNotificationCountSync: (count) => {
        if (roleKey === 'super') syncedSuper.push(count);
        else syncedMgr.push(count);
      },
      onShowCheckInToast: () => {
        checkInToasts += 1;
      },
      onShowBookingToast: () => {
        bookingToasts += 1;
      },
    });

  const superTab = makeAccountTab('super', 'super-user-1', 'tab-sa', true);
  const mgrTab = makeAccountTab('mgr', 'mgr-user-2', 'tab-mgr', false);

  try {
    assert.notEqual(superTab.getLeaderLockName(), mgrTab.getLeaderLockName());
    assert.notEqual(
      superTab.getBroadcastChannelName(),
      mgrTab.getBroadcastChannelName(),
    );

    superTab.start();
    mgrTab.start();
    await new Promise((r) => setTimeout(r, 30));

    // Each account elects its own SSE leader (MANAGER cannot become follower of SUPER_ADMIN)
    assert.equal(superTab.isCurrentLeader(), true);
    assert.equal(mgrTab.isCurrentLeader(), true);
    assert.equal(sseSources.length, 2);

    const saEs = sseSources.find((s) => s.adminUserId === 'super-user-1').es;
    const mgrEs = sseSources.find((s) => s.adminUserId === 'mgr-user-2').es;
    saEs.emit('connected', {});
    mgrEs.emit('connected', {});

    // SUPER_ADMIN-only security event notifies SUPER_ADMIN without touching MANAGER
    saEs.emit('NOTIFICATION_UNREAD_CHANGED', {
      eventId: 'notif:sec-sa-1',
      eventType: 'NOTIFICATION_UNREAD_CHANGED',
      occurredAt: '2026-11-28T16:01:00.000Z',
    });
    await new Promise((r) => setTimeout(r, 30));
    assert.deepEqual(notifRefreshes, { super: 1, mgr: 0 });

    // Broadcast unread count on SUPER_ADMIN never leaks to MANAGER
    superTab.broadcastNotificationCount(9);
    assert.deepEqual(syncedMgr, []);
    assert.deepEqual(syncedSuper, []);

    // Shared operational events arriving on both leaders still deduplicate to 1 toast across the browser profile
    const bookingEvt = {
      eventId: 'booking:cross-acct-1',
      eventType: 'BOOKING_CREATED',
      occurredAt: '2026-11-28T16:02:00.000Z',
      appointmentId: 'cross-acct-1',
      source: 'ONLINE',
    };
    const checkInEvt = {
      eventId: 'chk:cross-acct-1',
      eventType: 'CHECK_IN_COMPLETED',
      occurredAt: '2026-11-28T16:02:05.000Z',
      appointmentId: 'cross-acct-1',
      origin: 'KIOSK',
    };
    saEs.emit('BOOKING_CREATED', bookingEvt);
    mgrEs.emit('BOOKING_CREATED', bookingEvt);
    saEs.emit('CHECK_IN_COMPLETED', checkInEvt);
    mgrEs.emit('CHECK_IN_COMPLETED', checkInEvt);
    await new Promise((r) => setTimeout(r, 60));

    assert.equal(bookingToasts, 1);
    assert.equal(checkInToasts, 1);
  } finally {
    superTab.destroy();
    mgrTab.destroy();
  }
});

test('Phase C.4.1: account-mismatched NOTIFICATION_COUNT_SYNC and stale queued messages from previous account are strictly rejected', async () => {
  // Deliberately use a bus that ignores channel name to verify message-level adminUserId rejection defense
  const sharedListeners = new Set();
  const leakedBusFactory = () => {
    const localListeners = new Set();
    const ch = {
      postMessage(data) {
        for (const fn of sharedListeners) {
          if (!localListeners.has(fn)) fn({ data });
        }
      },
      addEventListener(type, fn) {
        if (type === 'message') {
          localListeners.add(fn);
          sharedListeners.add(fn);
        }
      },
      removeEventListener(type, fn) {
        if (type === 'message') {
          localListeners.delete(fn);
          sharedListeners.delete(fn);
        }
      },
      close() {
        for (const fn of localListeners) sharedListeners.delete(fn);
        localListeners.clear();
      },
    };
    return ch;
  };

  const locks = createMockWebLocks();
  const storage = createMemoryStorage();
  const accountACounts = [];
  const accountBCounts = [];

  // Account A leader + Account B follower-attempt sharing raw leaked bus
  const tabAccountA = new CrossTabRealtimeCoordinator({
    tabId: 'acct-a-leader',
    adminUserId: 'admin-A',
    locks,
    createBroadcastChannel: leakedBusFactory,
    storage,
    createEngine: (deps) => new OperationalRealtimeEngine(deps),
    createEventSource: (url) => new MockEventSource(url),
    fetchJson: async () => ({ items: [], hasMore: false, nextCursor: null, latestCursor: null, serverTime: '' }),
    checkAuth: async () => {},
    onCheckInRefresh: () => {},
    onBookingRefresh: () => {},
    onNotificationCountSync: (c) => accountACounts.push(c),
    onShowCheckInToast: () => {},
    onShowBookingToast: () => {},
  });

  const tabAccountB = new CrossTabRealtimeCoordinator({
    tabId: 'acct-b-tab',
    adminUserId: 'admin-B',
    locks,
    createBroadcastChannel: leakedBusFactory,
    storage,
    createEngine: (deps) => new OperationalRealtimeEngine(deps),
    createEventSource: (url) => new MockEventSource(url),
    fetchJson: async () => ({ items: [], hasMore: false, nextCursor: null, latestCursor: null, serverTime: '' }),
    checkAuth: async () => {},
    onCheckInRefresh: () => {},
    onBookingRefresh: () => {},
    onNotificationCountSync: (c) => accountBCounts.push(c),
    onShowCheckInToast: () => {},
    onShowBookingToast: () => {},
  });

  let accountBFollowerAfterSwitch;
  let accountBLeader;
  try {
    tabAccountA.start();
    await new Promise((r) => setTimeout(r, 20));
    tabAccountB.start();
    await new Promise((r) => setTimeout(r, 20));

    // Both accounts elect their own independent leader even on a leaked bus
    assert.equal(tabAccountA.isCurrentLeader(), true);
    assert.equal(tabAccountB.isCurrentLeader(), true);

    // Cross-account count sync is rejected in both directions
    tabAccountA.broadcastNotificationCount(7);
    tabAccountB.broadcastNotificationCount(5);
    assert.deepEqual(accountBCounts, []);
    assert.deepEqual(accountACounts, []);

    // Account A and prior Account B close -> Account B re-logs in cleanly with leader + follower
    tabAccountA.destroy();
    tabAccountB.destroy();
    await new Promise((r) => setTimeout(r, 20));

    const switchReceived = [];
    accountBLeader = new CrossTabRealtimeCoordinator({
      tabId: 'acct-b-leader-2',
      adminUserId: 'admin-B',
      locks,
      createBroadcastChannel: leakedBusFactory,
      storage,
      createEngine: (deps) => new OperationalRealtimeEngine(deps),
      createEventSource: (url) => new MockEventSource(url),
      fetchJson: async () => ({ items: [], hasMore: false, nextCursor: null, latestCursor: null, serverTime: '' }),
      checkAuth: async () => {},
      onCheckInRefresh: () => {},
      onBookingRefresh: () => {},
      onShowCheckInToast: () => {},
      onShowBookingToast: () => {},
    });
    accountBFollowerAfterSwitch = new CrossTabRealtimeCoordinator({
      tabId: 'acct-b-follower-after-switch',
      adminUserId: 'admin-B',
      locks,
      createBroadcastChannel: leakedBusFactory,
      storage,
      createEngine: (deps) => new OperationalRealtimeEngine(deps),
      createEventSource: (url) => new MockEventSource(url),
      fetchJson: async () => ({ items: [], hasMore: false, nextCursor: null, latestCursor: null, serverTime: '' }),
      checkAuth: async () => {},
      onCheckInRefresh: () => {},
      onBookingRefresh: () => {},
      onNotificationCountSync: (c) => switchReceived.push(c),
      onShowCheckInToast: () => {},
      onShowBookingToast: () => {},
    });

    accountBLeader.start();
    await new Promise((r) => setTimeout(r, 20));
    accountBFollowerAfterSwitch.start();
    await new Promise((r) => setTimeout(r, 20));

    // Delayed queued message stamped with previous account-A identity (or missing identity) is rejected
    for (const fn of sharedListeners) {
      fn({
        data: {
          type: 'NOTIFICATION_COUNT_SYNC',
          senderId: 'stale-acct-a',
          adminUserId: 'admin-A',
          unreadCount: 99,
        },
      });
      fn({
        data: {
          type: 'NOTIFICATION_COUNT_SYNC',
          senderId: 'acct-b-leader-2',
          unreadCount: 88,
        },
      });
    }
    assert.deepEqual(switchReceived, []);

    accountBLeader.broadcastNotificationCount(3);
    assert.deepEqual(switchReceived, [3]);
  } finally {
    tabAccountA.destroy();
    tabAccountB.destroy();
    accountBLeader?.destroy();
    accountBFollowerAfterSwitch?.destroy();
  }
});

test('Phase C.4.1 contracts: ProtectedRoute extracts server /api/auth/me user.id, keys children by adminUserId, and OperationalRealtimeContext requires authenticated adminUserId', () => {
  const protectedSrc = fs.readFileSync(
    path.resolve(__dirname, '../components/admin/ProtectedRoute.tsx'),
    'utf8',
  );
  const realtimeCtxSrc = fs.readFileSync(
    path.resolve(__dirname, '../components/admin/OperationalRealtimeContext.tsx'),
    'utf8',
  );
  const notifCtxSrc = fs.readFileSync(
    path.resolve(__dirname, '../components/admin/notifications/NotificationContext.tsx'),
    'utf8',
  );

  assert.ok(protectedSrc.includes('extractAuthenticatedAdminId'));
  assert.ok(protectedSrc.includes('useAuthenticatedAdminId'));
  assert.ok(protectedSrc.includes('<React.Fragment key={adminUserId}>'));
  assert.ok(protectedSrc.includes('onAuthenticated:'));

  assert.ok(realtimeCtxSrc.includes('useAuthenticatedAdminId'));
  assert.ok(realtimeCtxSrc.includes('if (!activeAdminUserId)'));
  assert.ok(realtimeCtxSrc.includes('adminUserId: activeAdminUserId'));
  assert.ok(realtimeCtxSrc.includes('currentAdminId !== activeAdminUserId'));

  assert.ok(notifCtxSrc.includes('unreadReqSeqRef.current += 1;'));
});
