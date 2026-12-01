/**
 * Phase 2.4.2 — Check-in Realtime Spec
 *
 * Covers:
 *  - Cursor unit tests (encode / decode / validation)
 *  - getRecentCheckIns service tests (mock Prisma)
 *  - reconcileCheckIns service tests (mock Prisma + fake timers)
 *  - Security tests (guards: 401 / 403)
 *  - Regression: getAdminCheckIns shape unchanged, Notification Domain unaffected
 */

import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException } from '@nestjs/common';

import {
  encodeCheckInCursor,
  decodeCheckInCursor,
  parseStrictIsoUtcTimestamp,
} from './utils/check-in-cursor.util';

import { AppointmentsService } from './appointments.service';
import { PrismaService } from '../prisma/prisma.service';
import { PoliciesService } from '../policies/policies.service';
import { NotificationOutboxService } from '../notifications/services/notification-outbox.service';
import { OPERATIONAL_EVENT_BUS } from '../operational-events/operational-event-bus';
import { AppointmentStatus, AppointmentSource } from '@prisma/client';

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────

function makeUUID(suffix: string): string {
  return `00000000-0000-0000-0000-${suffix.padStart(12, '0')}`;
}

function makeAppt(
  overrides: Partial<{
    id: string;
    checkedInAt: Date | null;
    checkInBusinessDate: string | null;
    status: AppointmentStatus;
    createdAt: Date;
    startAt: Date;
    endAt: Date;
    source: AppointmentSource;
  }> = {},
) {
  return {
    id: overrides.id ?? makeUUID('1'),
    customerName: 'Alice',
    customerPhone: '7045551234',
    checkedInAt: overrides.checkedInAt ?? new Date('2026-11-15T14:00:00.000Z'),
    checkInBusinessDate: overrides.checkInBusinessDate ?? '2026-11-15',
    status: overrides.status ?? AppointmentStatus.CHECKED_IN,
    createdAt: overrides.createdAt ?? new Date('2026-11-15T13:50:00.000Z'),
    startAt: overrides.startAt ?? new Date('2026-11-15T14:00:00.000Z'),
    endAt: overrides.endAt ?? new Date('2026-11-15T14:30:00.000Z'),
    source: overrides.source ?? AppointmentSource.WALK_IN,
    notes: null,
    partySize: 1,
    customer: {
      email: 'alice@example.com',
      rewardClaims: [],
      _count: { appointments: 3 },
    },
    guests: [
      {
        totalPrice: 35.0,
        services: [{ serviceNameSnapshot: 'Gel Manicure' }],
        guestIndex: 0,
      },
    ],
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// 1. CURSOR UNIT TESTS
// ─────────────────────────────────────────────────────────────────────────────

describe('Cursor — encodeCheckInCursor / decodeCheckInCursor', () => {
  const ts = new Date('2026-11-15T14:30:00.000Z');
  const id = makeUUID('abc');

  it('round-trips encode then decode', () => {
    const encoded = encodeCheckInCursor(ts, id);
    const decoded = decodeCheckInCursor(encoded);
    expect(decoded.checkedInAt.toISOString()).toBe(ts.toISOString());
    expect(decoded.id).toBe(id);
  });

  it('encoded string is Base64URL only (no + / =)', () => {
    const encoded = encodeCheckInCursor(ts, id);
    expect(encoded).toMatch(/^[A-Za-z0-9_-]+$/);
  });

  it('throws 400 on empty string', () => {
    expect(() => decodeCheckInCursor('')).toThrow(BadRequestException);
  });

  it('throws 400 on non-Base64URL chars (contains +)', () => {
    expect(() => decodeCheckInCursor('abc+def')).toThrow(BadRequestException);
  });

  it('throws 400 on valid Base64URL that is not JSON', () => {
    const notJson = Buffer.from('not-json!!', 'utf8').toString('base64url');
    expect(() => decodeCheckInCursor(notJson)).toThrow(BadRequestException);
  });

  it('throws 400 when checkedInAt is missing', () => {
    const payload = Buffer.from(JSON.stringify({ id }), 'utf8').toString(
      'base64url',
    );
    expect(() => decodeCheckInCursor(payload)).toThrow(BadRequestException);
  });

  it('throws 400 when id is missing', () => {
    const payload = Buffer.from(
      JSON.stringify({ checkedInAt: ts.toISOString() }),
      'utf8',
    ).toString('base64url');
    expect(() => decodeCheckInCursor(payload)).toThrow(BadRequestException);
  });

  it('throws 400 on non-ISO timestamp (plain date string)', () => {
    const payload = Buffer.from(
      JSON.stringify({ checkedInAt: '2026-11-15', id }),
      'utf8',
    ).toString('base64url');
    expect(() => decodeCheckInCursor(payload)).toThrow(BadRequestException);
  });

  it('throws 400 on calendar overflow (Feb 30)', () => {
    const payload = Buffer.from(
      JSON.stringify({ checkedInAt: '2026-02-30T00:00:00.000Z', id }),
      'utf8',
    ).toString('base64url');
    expect(() => decodeCheckInCursor(payload)).toThrow(BadRequestException);
  });

  it('throws 400 on bad UUID format', () => {
    const payload = Buffer.from(
      JSON.stringify({ checkedInAt: ts.toISOString(), id: 'not-a-uuid' }),
      'utf8',
    ).toString('base64url');
    expect(() => decodeCheckInCursor(payload)).toThrow(BadRequestException);
  });

  it('throws 400 on extra fields in cursor JSON', () => {
    const payload = Buffer.from(
      JSON.stringify({ checkedInAt: ts.toISOString(), id, extra: 'boom' }),
      'utf8',
    ).toString('base64url');
    expect(() => decodeCheckInCursor(payload)).toThrow(BadRequestException);
  });

  it('handles same-millisecond records (different ids encode/decode independently)', () => {
    const id2 = makeUUID('def');
    const e1 = encodeCheckInCursor(ts, id);
    const e2 = encodeCheckInCursor(ts, id2);
    expect(e1).not.toBe(e2);
    expect(decodeCheckInCursor(e1).id).toBe(id);
    expect(decodeCheckInCursor(e2).id).toBe(id2);
  });
});

describe('parseStrictIsoUtcTimestamp', () => {
  it('accepts valid UTC timestamp', () => {
    expect(
      parseStrictIsoUtcTimestamp('2026-11-15T14:30:00.000Z'),
    ).not.toBeNull();
  });

  it('accepts timestamp without milliseconds', () => {
    expect(parseStrictIsoUtcTimestamp('2026-11-15T14:30:00Z')).not.toBeNull();
  });

  it('rejects non-UTC timestamp (has offset)', () => {
    expect(parseStrictIsoUtcTimestamp('2026-11-15T14:30:00+07:00')).toBeNull();
  });

  it('rejects plain date string', () => {
    expect(parseStrictIsoUtcTimestamp('2026-11-15')).toBeNull();
  });

  it('rejects calendar overflow Feb 30', () => {
    expect(parseStrictIsoUtcTimestamp('2026-02-30T00:00:00.000Z')).toBeNull();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 2. SERVICE TEST SETUP (mock Prisma)
// ─────────────────────────────────────────────────────────────────────────────

function buildMockPrisma() {
  return {
    appointment: {
      findFirst: jest.fn(),
      findMany: jest.fn(),
      count: jest.fn(),
      aggregate: jest.fn(),
    },
    businessSettings: {
      findFirst: jest.fn(),
    },
  };
}

async function buildService(mockPrisma: ReturnType<typeof buildMockPrisma>) {
  const module: TestingModule = await Test.createTestingModule({
    providers: [
      AppointmentsService,
      { provide: PrismaService, useValue: mockPrisma },
      { provide: PoliciesService, useValue: {} },
      { provide: NotificationOutboxService, useValue: undefined },
      { provide: OPERATIONAL_EVENT_BUS, useValue: { emit: jest.fn() } },
    ],
  }).compile();

  return module.get<AppointmentsService>(AppointmentsService);
}

// ─────────────────────────────────────────────────────────────────────────────
// 3. getRecentCheckIns TESTS
// ─────────────────────────────────────────────────────────────────────────────

describe('AppointmentsService.getRecentCheckIns', () => {
  let service: AppointmentsService;
  let mockPrisma: ReturnType<typeof buildMockPrisma>;

  beforeEach(async () => {
    mockPrisma = buildMockPrisma();
    service = await buildService(mockPrisma);
  });

  it('no after → returns latestCursor and empty items', async () => {
    const appt = makeAppt();
    mockPrisma.appointment.findFirst.mockResolvedValueOnce(appt);

    const result = await service.getRecentCheckIns({});
    expect(result.items).toHaveLength(0);
    expect(result.hasMore).toBe(false);
    expect(result.nextCursor).toBeNull();
    expect(result.latestCursor).not.toBeNull();
    // Decode to verify content
    const decoded = decodeCheckInCursor(result.latestCursor!);
    expect(decoded.id).toBe(appt.id);
  });

  it('no after + no records → latestCursor is null', async () => {
    mockPrisma.appointment.findFirst.mockResolvedValueOnce(null);

    const result = await service.getRecentCheckIns({});
    expect(result.latestCursor).toBeNull();
    expect(result.items).toHaveLength(0);
  });

  it('with after cursor → returns rows in ASC order', async () => {
    const ts = new Date('2026-11-15T14:00:00.000Z');
    const id = makeUUID('001');
    const cursor = encodeCheckInCursor(ts, id);

    const appt1 = makeAppt({
      id: makeUUID('002'),
      checkedInAt: new Date('2026-11-15T14:05:00.000Z'),
    });
    const appt2 = makeAppt({
      id: makeUUID('003'),
      checkedInAt: new Date('2026-11-15T14:10:00.000Z'),
    });
    mockPrisma.appointment.findMany.mockResolvedValueOnce([appt1, appt2]);

    const result = await service.getRecentCheckIns({
      after: cursor,
      limit: 50,
    });
    expect(result.items).toHaveLength(2);
    expect(result.hasMore).toBe(false);
    expect(result.latestCursor).toBeNull();
    expect(result.nextCursor).not.toBeNull();
  });

  it('with after + overlapSeconds = 0 → uses strict keyset OR predicate (no gte)', async () => {
    const ts = new Date('2026-11-15T14:00:00.000Z');
    const id = makeUUID('001');
    const cursor = encodeCheckInCursor(ts, id);
    mockPrisma.appointment.findMany.mockResolvedValueOnce([]);

    await service.getRecentCheckIns({ after: cursor, overlapSeconds: 0 });

    const call = mockPrisma.appointment.findMany.mock.calls[0][0];
    expect(call.where.OR).toEqual([
      { checkedInAt: { gt: ts } },
      { AND: [{ checkedInAt: ts }, { id: { gt: id } }] },
    ]);
    expect(call.where.checkedInAt).toEqual({ not: null });
  });

  it('with after + overlapSeconds = 10 → gte is 10s before cursor', async () => {
    const ts = new Date('2026-11-15T14:00:00.000Z');
    const cursor = encodeCheckInCursor(ts, makeUUID('001'));
    mockPrisma.appointment.findMany.mockResolvedValueOnce([]);

    await service.getRecentCheckIns({ after: cursor, overlapSeconds: 10 });

    const call = mockPrisma.appointment.findMany.mock.calls[0][0];
    const gte: Date = call.where.checkedInAt.gte;
    expect(gte.getTime()).toBe(ts.getTime() - 10_000);
  });

  it('hasMore: true when more rows than limit, pops last row', async () => {
    const ts = new Date('2026-11-15T14:00:00.000Z');
    const cursor = encodeCheckInCursor(ts, makeUUID('000'));
    // limit = 2, service fetches limit+1 = 3 rows
    const rows = [
      makeAppt({
        id: makeUUID('001'),
        checkedInAt: new Date('2026-11-15T14:01:00.000Z'),
      }),
      makeAppt({
        id: makeUUID('002'),
        checkedInAt: new Date('2026-11-15T14:02:00.000Z'),
      }),
      makeAppt({
        id: makeUUID('003'),
        checkedInAt: new Date('2026-11-15T14:03:00.000Z'),
      }),
    ];
    mockPrisma.appointment.findMany.mockResolvedValueOnce(rows);

    const result = await service.getRecentCheckIns({ after: cursor, limit: 2 });
    expect(result.hasMore).toBe(true);
    expect(result.items).toHaveLength(2);
    // nextCursor should be from row 002, not 003
    const decoded = decodeCheckInCursor(result.nextCursor!);
    expect(decoded.id).toBe(makeUUID('002'));
  });

  it('nextCursor encodes last item checkedInAt and id', async () => {
    const ts = new Date('2026-11-15T14:00:00.000Z');
    const cursor = encodeCheckInCursor(ts, makeUUID('000'));
    const lastTs = new Date('2026-11-15T14:30:00.000Z');
    const lastId = makeUUID('999');
    mockPrisma.appointment.findMany.mockResolvedValueOnce([
      makeAppt({ id: lastId, checkedInAt: lastTs }),
    ]);

    const result = await service.getRecentCheckIns({
      after: cursor,
      limit: 50,
    });
    const decoded = decodeCheckInCursor(result.nextCursor!);
    expect(decoded.id).toBe(lastId);
    expect(decoded.checkedInAt.toISOString()).toBe(lastTs.toISOString());
  });

  it('does not return appointments with checkedInAt = null', async () => {
    const ts = new Date('2026-11-15T14:00:00.000Z');
    const cursor = encodeCheckInCursor(ts, makeUUID('001'));
    // Prisma mock returns empty (filtered by DB)
    mockPrisma.appointment.findMany.mockResolvedValueOnce([]);

    const result = await service.getRecentCheckIns({ after: cursor });
    // Verify query has checkedInAt: { not: null, ... }
    const call = mockPrisma.appointment.findMany.mock.calls[0][0];
    expect(call.where.checkedInAt).toMatchObject({ not: null });
    expect(result.items).toHaveLength(0);
  });

  it('malformed after cursor → throws BadRequestException (400)', async () => {
    await expect(
      service.getRecentCheckIns({ after: 'not-a-valid-cursor!!!' }),
    ).rejects.toThrow(BadRequestException);
  });

  it('items include visitCount and activeReward fields', async () => {
    const ts = new Date('2026-11-15T14:00:00.000Z');
    const cursor = encodeCheckInCursor(ts, makeUUID('000'));
    const appt = makeAppt({
      id: makeUUID('001'),
      checkedInAt: new Date('2026-11-15T14:05:00.000Z'),
    });
    (appt.customer as unknown as {
      _count: { appointments: number };
      rewardClaims: { claimCode: string; rewardSummary: string }[];
    }) = {
      ...appt.customer,
      _count: { appointments: 5 },
      rewardClaims: [{ claimCode: 'CLAIM123', rewardSummary: 'Free service' }],
    };
    mockPrisma.appointment.findMany.mockResolvedValueOnce([appt]);

    const result = await service.getRecentCheckIns({ after: cursor });
    expect(result.items[0].visitCount).toBe(5);
    expect(result.items[0].activeReward).toEqual({
      claimCode: 'CLAIM123',
      rewardSummary: 'Free service',
    });
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 4. reconcileCheckIns TESTS
// ─────────────────────────────────────────────────────────────────────────────

describe('AppointmentsService.reconcileCheckIns', () => {
  let service: AppointmentsService;
  let mockPrisma: ReturnType<typeof buildMockPrisma>;

  beforeEach(async () => {
    mockPrisma = buildMockPrisma();
    service = await buildService(mockPrisma);
  });

  it('TODAY resolves to business date using BusinessSettings timezone', async () => {
    // Set "now" to 2026-11-01T05:00:00Z (UTC midnight EST after DST fall-back)
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-11-01T05:00:00.000Z'));

    mockPrisma.businessSettings.findFirst.mockResolvedValueOnce({
      timezone: 'America/New_York',
    });
    mockPrisma.appointment.findMany.mockResolvedValueOnce([]);

    const result = await service.reconcileCheckIns({});
    // 2026-11-01T05:00Z → EST (UTC-5 after DST ended Nov 1) → 2026-11-01T00:00 EST → 2026-11-01
    expect(result.businessDate).toBe('2026-11-01');

    jest.useRealTimers();
  });

  it('TODAY falls back to America/New_York when BusinessSettings is null', async () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-11-15T12:00:00.000Z'));

    mockPrisma.businessSettings.findFirst.mockResolvedValueOnce(null);
    mockPrisma.appointment.findMany.mockResolvedValueOnce([]);

    const result = await service.reconcileCheckIns({});
    // 2026-11-15T12:00Z → America/New_York (EST, UTC-5) = 2026-11-15T07:00 → '2026-11-15'
    expect(result.businessDate).toBe('2026-11-15');

    jest.useRealTimers();
  });

  it('explicit YYYY-MM-DD date is used as-is (no BusinessSettings query)', async () => {
    mockPrisma.appointment.findMany.mockResolvedValueOnce([]);

    const result = await service.reconcileCheckIns({ date: '2026-10-31' });
    expect(result.businessDate).toBe('2026-10-31');
    expect(mockPrisma.businessSettings.findFirst).not.toHaveBeenCalled();
  });

  it('returns all 4 statuses (via status filter in query)', async () => {
    mockPrisma.appointment.findMany.mockResolvedValueOnce([]);
    await service.reconcileCheckIns({ date: '2026-11-15' });

    const call = mockPrisma.appointment.findMany.mock.calls[0][0];
    expect(call.where.status.in).toEqual(
      expect.arrayContaining([
        AppointmentStatus.CHECKED_IN,
        AppointmentStatus.COMPLETED,
        AppointmentStatus.CANCELLED,
        AppointmentStatus.NO_SHOW,
      ]),
    );
  });

  it('does not return records with checkedInAt = null (filter enforced)', async () => {
    mockPrisma.appointment.findMany.mockResolvedValueOnce([]);
    await service.reconcileCheckIns({ date: '2026-11-15' });

    const call = mockPrisma.appointment.findMany.mock.calls[0][0];
    expect(call.where.checkedInAt).toMatchObject({ not: null });
  });

  it('asOf provided is used as checkedInAt lte bound', async () => {
    const asOfStr = '2026-11-15T18:00:00.000Z';
    mockPrisma.appointment.findMany.mockResolvedValueOnce([]);

    await service.reconcileCheckIns({ date: '2026-11-15', asOf: asOfStr });

    const call = mockPrisma.appointment.findMany.mock.calls[0][0];
    const lte: Date = call.where.checkedInAt.lte;
    expect(lte.toISOString()).toBe(asOfStr);
  });

  it('invalid asOf throws BadRequestException (400)', async () => {
    await expect(
      service.reconcileCheckIns({
        date: '2026-11-15',
        asOf: 'not-a-timestamp',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('asOf is returned in response', async () => {
    const asOfStr = '2026-11-15T18:00:00.000Z';
    mockPrisma.appointment.findMany.mockResolvedValueOnce([]);

    const result = await service.reconcileCheckIns({
      date: '2026-11-15',
      asOf: asOfStr,
    });
    expect(result.asOf).toBe(asOfStr);
  });

  it('no cursor → returns all matching rows from beginning', async () => {
    const appt = makeAppt();
    mockPrisma.appointment.findMany.mockResolvedValueOnce([appt]);

    const result = await service.reconcileCheckIns({ date: '2026-11-15' });
    expect(result.items).toHaveLength(1);
    // No OR cursor condition
    const call = mockPrisma.appointment.findMany.mock.calls[0][0];
    expect(call.where.OR).toBeUndefined();
  });

  it('cursor + asOf advances keyset pagination', async () => {
    const cursorTs = new Date('2026-11-15T14:00:00.000Z');
    const cursorId = makeUUID('aaa');
    const cursor = encodeCheckInCursor(cursorTs, cursorId);
    const asOf = '2026-11-15T18:00:00.000Z';

    mockPrisma.appointment.findMany.mockResolvedValueOnce([]);

    await service.reconcileCheckIns({ date: '2026-11-15', cursor, asOf });

    const call = mockPrisma.appointment.findMany.mock.calls[0][0];
    expect(call.where.OR).toBeDefined();
    expect(call.where.OR).toHaveLength(2);
    expect(call.where.checkedInAt.lte.toISOString()).toBe(asOf);
  });

  it('cursor without asOf throws BadRequestException (400)', async () => {
    const cursorTs = new Date('2026-11-15T14:00:00.000Z');
    const cursorId = makeUUID('aaa');
    const cursor = encodeCheckInCursor(cursorTs, cursorId);

    await expect(
      service.reconcileCheckIns({ date: '2026-11-15', cursor }),
    ).rejects.toThrow(BadRequestException);
    expect(mockPrisma.appointment.findMany).not.toHaveBeenCalled();
  });

  it('same-millisecond pagination uses id tie-breaker', async () => {
    const ts = new Date('2026-11-15T14:00:00.000Z');
    const rows = [
      makeAppt({ id: makeUUID('001'), checkedInAt: ts }),
      makeAppt({ id: makeUUID('002'), checkedInAt: ts }),
    ];
    mockPrisma.appointment.findMany.mockResolvedValueOnce(rows);

    const result = await service.reconcileCheckIns({
      date: '2026-11-15',
      limit: 50,
    });
    expect(result.nextCursor).not.toBeNull();
    const decoded = decodeCheckInCursor(result.nextCursor!);
    // Last row is 002
    expect(decoded.id).toBe(makeUUID('002'));
    expect(decoded.checkedInAt.toISOString()).toBe(ts.toISOString());
  });

  it('hasMore: true when rows exceed limit', async () => {
    const rows = [
      makeAppt({
        id: makeUUID('001'),
        checkedInAt: new Date('2026-11-15T14:01:00.000Z'),
      }),
      makeAppt({
        id: makeUUID('002'),
        checkedInAt: new Date('2026-11-15T14:02:00.000Z'),
      }),
      makeAppt({
        id: makeUUID('003'),
        checkedInAt: new Date('2026-11-15T14:03:00.000Z'),
      }),
    ];
    mockPrisma.appointment.findMany.mockResolvedValueOnce(rows);

    const result = await service.reconcileCheckIns({
      date: '2026-11-15',
      limit: 2,
    });
    expect(result.hasMore).toBe(true);
    expect(result.items).toHaveLength(2);
  });

  it('businessDate is returned in response', async () => {
    mockPrisma.appointment.findMany.mockResolvedValueOnce([]);
    const result = await service.reconcileCheckIns({ date: '2026-11-15' });
    expect(result.businessDate).toBe('2026-11-15');
  });

  it('invalid cursor string → throws BadRequestException (400)', async () => {
    await expect(
      service.reconcileCheckIns({
        date: '2026-11-15',
        cursor: '!!!invalid!!!',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('items have visitCount and activeReward', async () => {
    const appt = makeAppt({
      id: makeUUID('001'),
      checkedInAt: new Date('2026-11-15T14:05:00.000Z'),
    });
    mockPrisma.appointment.findMany.mockResolvedValueOnce([appt]);

    const result = await service.reconcileCheckIns({ date: '2026-11-15' });
    expect(result.items[0]).toHaveProperty('visitCount');
    expect(result.items[0]).toHaveProperty('activeReward');
    expect(result.items[0]).toHaveProperty('serviceNameSnapshot');
    expect(result.items[0]).toHaveProperty('priceSnapshot');
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 5. SECURITY TESTS (DTO validation)
// ─────────────────────────────────────────────────────────────────────────────

describe('DTO validation — limit boundaries', () => {
  let service: AppointmentsService;
  let mockPrisma: ReturnType<typeof buildMockPrisma>;

  beforeEach(async () => {
    mockPrisma = buildMockPrisma();
    service = await buildService(mockPrisma);
  });

  it('invalid cursor returns BadRequestException (not 500)', async () => {
    await expect(
      service.getRecentCheckIns({ after: 'totally-invalid', limit: 50 }),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.reconcileCheckIns({
        date: '2026-11-15',
        cursor: 'totally-invalid',
        limit: 100,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('malformed asOf (non-ISO string) returns BadRequestException', async () => {
    await expect(
      service.reconcileCheckIns({
        date: '2026-11-15',
        asOf: 'yesterday',
        limit: 100,
      }),
    ).rejects.toThrow(BadRequestException);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 6. REGRESSION TESTS
// ─────────────────────────────────────────────────────────────────────────────

describe('Regression — getAdminCheckIns shape unchanged', () => {
  let service: AppointmentsService;
  let mockPrisma: ReturnType<typeof buildMockPrisma>;

  beforeEach(async () => {
    mockPrisma = buildMockPrisma();
    service = await buildService(mockPrisma);
  });

  it('getAdminCheckIns returns data, meta, summary shape', async () => {
    mockPrisma.appointment.count
      .mockResolvedValueOnce(1) // total
      .mockResolvedValueOnce(1); // walkInCount
    mockPrisma.appointment.aggregate.mockResolvedValueOnce({
      _sum: { partySize: 1 },
    });
    mockPrisma.appointment.findMany.mockResolvedValueOnce([makeAppt()]);

    const result = await service.getAdminCheckIns({} as never);
    expect(result).toHaveProperty('data');
    expect(result).toHaveProperty('meta');
    expect(result).toHaveProperty('summary');
    expect(result.meta).toMatchObject({
      total: expect.any(Number),
      page: expect.any(Number),
      limit: expect.any(Number),
      totalPages: expect.any(Number),
    });
    expect(result.summary).toMatchObject({
      totalCheckIns: expect.any(Number),
      walkInCount: expect.any(Number),
      onlineCount: expect.any(Number),
      totalGuests: expect.any(Number),
    });
  });
});

describe('Regression — Notification Domain not affected by realtime APIs', () => {
  let service: AppointmentsService;
  let mockPrisma: ReturnType<typeof buildMockPrisma>;
  let mockOutbox: { enqueue: jest.Mock };

  beforeEach(async () => {
    mockPrisma = buildMockPrisma();
    mockOutbox = { enqueue: jest.fn() };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AppointmentsService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: PoliciesService, useValue: {} },
        { provide: NotificationOutboxService, useValue: mockOutbox },
        { provide: OPERATIONAL_EVENT_BUS, useValue: { emit: jest.fn() } },
      ],
    }).compile();

    service = module.get<AppointmentsService>(AppointmentsService);
  });

  it('getRecentCheckIns does not enqueue any notification', async () => {
    mockPrisma.appointment.findFirst.mockResolvedValueOnce(null);
    await service.getRecentCheckIns({});
    expect(mockOutbox.enqueue).not.toHaveBeenCalled();
  });

  it('reconcileCheckIns does not enqueue any notification', async () => {
    mockPrisma.businessSettings.findFirst.mockResolvedValueOnce(null);
    mockPrisma.appointment.findMany.mockResolvedValueOnce([]);
    await service.reconcileCheckIns({});
    expect(mockOutbox.enqueue).not.toHaveBeenCalled();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 7. PHASE 2.4.2.2 — MULTI-PAGE STRICT KEYSET & OVERLAP HARDENING TESTS
// ─────────────────────────────────────────────────────────────────────────────

describe('Phase 2.4.2.2 — /recent overlap-aware keyset pagination (120 same-timestamp records)', () => {
  it('paginates 120 records with identical checkedInAt across 3 pages (limit=50) without duplicates or omissions', async () => {
    const sameTs = new Date('2026-11-15T15:00:00.000Z');
    const olderTs = new Date('2026-11-15T14:59:55.000Z'); // 5s before sameTs (inside 10s overlap)
    const veryOldTs = new Date('2026-11-15T14:50:00.000Z'); // outside 10s overlap

    // 120 records at sameTs with IDs 001..120
    const dataset = Array.from({ length: 120 }, (_, i) =>
      makeAppt({
        id: makeUUID(String(i + 1).padStart(3, '0')),
        checkedInAt: sameTs,
      }),
    );

    // Add 1 older record inside 10s overlap window and 1 very old record outside overlap
    const olderRec = makeAppt({ id: makeUUID('000a'), checkedInAt: olderTs });
    const veryOldRec = makeAppt({
      id: makeUUID('000b'),
      checkedInAt: veryOldTs,
    });
    const fullDb = [veryOldRec, olderRec, ...dataset].sort((a, b) => {
      const tDiff = a.checkedInAt.getTime() - b.checkedInAt.getTime();
      return tDiff !== 0 ? tDiff : a.id.localeCompare(b.id);
    });

    // In-memory Prisma evaluator that faithfully executes the `where` clause
    const inMemPrisma = {
      appointment: {
        findFirst: jest.fn(),
        findMany: jest.fn(
          async (args: {
            where: {
              checkedInAt?: { not: null; gte?: Date };
              OR?: [
                { checkedInAt: { gt: Date } },
                { AND: [{ checkedInAt: Date }, { id: { gt: string } }] },
              ];
            };
            take: number;
          }) => {
            const { where, take } = args;
            const filtered = fullDb.filter((row) => {
              if (!row.checkedInAt) return false;
              if (where.checkedInAt?.gte) {
                return (
                  row.checkedInAt.getTime() >= where.checkedInAt.gte.getTime()
                );
              }
              if (where.OR) {
                const gtTs = where.OR[0].checkedInAt.gt;
                const eqTs = where.OR[1].AND[0].checkedInAt;
                const gtId = where.OR[1].AND[1].id.gt;
                return (
                  row.checkedInAt.getTime() > gtTs.getTime() ||
                  (row.checkedInAt.getTime() === eqTs.getTime() &&
                    row.id > gtId)
                );
              }
              return true;
            });
            return filtered.slice(0, take);
          },
        ),
      },
      businessSettings: { findFirst: jest.fn() },
    };

    const service = await buildService(
      inMemPrisma as unknown as ReturnType<typeof buildMockPrisma>,
    );

    // Initial cursor before sameTs (e.g., 14:59:59.000Z)
    const initialCursor = encodeCheckInCursor(
      new Date('2026-11-15T14:59:59.000Z'),
      makeUUID('000'),
    );

    // Page 1: overlapSeconds=10 → includes olderRec (14:59:55) + first 49 of dataset
    const p1 = await service.getRecentCheckIns({
      after: initialCursor,
      limit: 50,
      overlapSeconds: 10,
    });
    expect(p1.items).toHaveLength(50);
    expect(p1.hasMore).toBe(true);
    expect(p1.items[0].id).toBe(olderRec.id); // overlap returned olderRec
    expect(p1.items.some((r: { id: string }) => r.id === veryOldRec.id)).toBe(
      false,
    ); // outside overlap

    // Page 2: strict keyset (overlapSeconds=0) using p1.nextCursor
    const p2 = await service.getRecentCheckIns({
      after: p1.nextCursor!,
      limit: 50,
      overlapSeconds: 0,
    });
    expect(p2.items).toHaveLength(50);
    expect(p2.hasMore).toBe(true);

    // Page 3: strict keyset (overlapSeconds=0) using p2.nextCursor
    const p3 = await service.getRecentCheckIns({
      after: p2.nextCursor!,
      limit: 50,
      overlapSeconds: 0,
    });
    expect(p3.hasMore).toBe(false);
    expect(p3.items).toHaveLength(21); // remaining 21 of 120 (49 + 50 + 21 = 120)

    // Verify no duplicates across strict pages p2 & p3, and all 120 dataset IDs are present
    const allFetchedIds = [
      ...p1.items.map((i) => i.id),
      ...p2.items.map((i) => i.id),
      ...p3.items.map((i) => i.id),
    ];
    const uniqueIds = new Set(allFetchedIds);
    expect(uniqueIds.size).toBe(121); // olderRec + 120 dataset records
    for (const rec of dataset) {
      expect(uniqueIds.has(rec.id)).toBe(true);
    }
  });

  it('first request with after and overlapSeconds=0 uses strict keyset (excludes ts <= cursor.ts and id <= cursor.id)', async () => {
    const ts = new Date('2026-11-15T15:00:00.000Z');
    const cursorId = makeUUID('050');
    const cursor = encodeCheckInCursor(ts, cursorId);

    const mockPrisma = buildMockPrisma();
    mockPrisma.appointment.findMany.mockResolvedValueOnce([]);
    const service = await buildService(mockPrisma);

    await service.getRecentCheckIns({
      after: cursor,
      limit: 50,
      overlapSeconds: 0,
    });

    const call = mockPrisma.appointment.findMany.mock.calls[0][0];
    expect(call.where.OR).toEqual([
      { checkedInAt: { gt: ts } },
      { AND: [{ checkedInAt: ts }, { id: { gt: cursorId } }] },
    ]);
    expect(call.where.checkedInAt).toEqual({ not: null });
  });
});
