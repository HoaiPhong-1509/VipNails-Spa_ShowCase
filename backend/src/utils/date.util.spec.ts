import { getBusinessDateBoundaries } from './date.util';

describe('date.util — getBusinessDateBoundaries', () => {
  const timezone = 'America/New_York';

  it('calculates deterministic boundaries for a regular standard date', () => {
    const { startUtc, endUtc, businessDate } = getBusinessDateBoundaries(
      '2026-10-23',
      timezone,
    );
    expect(businessDate).toBe('2026-10-23');
    // In October, America/New_York is EDT (UTC-4)
    expect(startUtc.toISOString()).toBe('2026-10-23T04:00:00.000Z');
    expect(endUtc.toISOString()).toBe('2026-10-24T04:00:00.000Z');
    expect(endUtc.getTime() - startUtc.getTime()).toBe(24 * 60 * 60 * 1000);
  });

  it('handles Date object input accurately using business timezone', () => {
    // 2026-10-23 15:30:00 EDT is 2026-10-23 19:30:00 UTC
    const inputDate = new Date('2026-10-23T19:30:00.000Z');
    const { startUtc, endUtc, businessDate } = getBusinessDateBoundaries(
      inputDate,
      timezone,
    );
    expect(businessDate).toBe('2026-10-23');
    expect(startUtc.toISOString()).toBe('2026-10-23T04:00:00.000Z');
    expect(endUtc.toISOString()).toBe('2026-10-24T04:00:00.000Z');
  });

  it('handles Spring Forward 23-hour transition day (March 8, 2026)', () => {
    const { startUtc, endUtc, businessDate } = getBusinessDateBoundaries(
      '2026-03-08',
      timezone,
    );
    expect(businessDate).toBe('2026-03-08');
    // EST (UTC-5) at start, EDT (UTC-4) at end
    expect(startUtc.toISOString()).toBe('2026-03-08T05:00:00.000Z');
    expect(endUtc.toISOString()).toBe('2026-03-09T04:00:00.000Z');
    expect(endUtc.getTime() - startUtc.getTime()).toBe(23 * 60 * 60 * 1000);
  });

  it('handles Fall Back 25-hour transition day (November 1, 2026)', () => {
    const { startUtc, endUtc, businessDate } = getBusinessDateBoundaries(
      '2026-11-01',
      timezone,
    );
    expect(businessDate).toBe('2026-11-01');
    // EDT (UTC-4) at start, EST (UTC-5) at end
    expect(startUtc.toISOString()).toBe('2026-11-01T04:00:00.000Z');
    expect(endUtc.toISOString()).toBe('2026-11-02T05:00:00.000Z');
    expect(endUtc.getTime() - startUtc.getTime()).toBe(25 * 60 * 60 * 1000);
  });

  it('boundary containment logic: inclusive start boundary, exclusive end boundary', () => {
    const { startUtc, endUtc } = getBusinessDateBoundaries(
      '2026-10-23',
      timezone,
    );

    // Exactly at start boundary -> included
    const exactStart = new Date(startUtc.getTime());
    expect(exactStart >= startUtc && exactStart < endUtc).toBe(true);

    // 1ms before start boundary -> excluded (yesterday)
    const justBeforeStart = new Date(startUtc.getTime() - 1);
    expect(justBeforeStart >= startUtc && justBeforeStart < endUtc).toBe(false);

    // 1ms before end boundary -> included (today)
    const justBeforeEnd = new Date(endUtc.getTime() - 1);
    expect(justBeforeEnd >= startUtc && justBeforeEnd < endUtc).toBe(true);

    // Exactly at end boundary -> excluded (belongs to tomorrow)
    const exactEnd = new Date(endUtc.getTime());
    expect(exactEnd >= startUtc && exactEnd < endUtc).toBe(false);
  });
});
