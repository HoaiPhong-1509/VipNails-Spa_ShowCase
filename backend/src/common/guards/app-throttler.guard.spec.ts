import { AppThrottlerGuard } from './app-throttler.guard';

describe('AppThrottlerGuard', () => {
  let guard: AppThrottlerGuard;

  beforeEach(() => {
    // Instantiate with mock options and storage
    guard = new AppThrottlerGuard(
      { throttlers: [{ ttl: 60000, limit: 10 }] } as any,
      { getRecord: jest.fn(), addRecord: jest.fn() } as any,
      {} as any,
    );
  });

  it('should prioritize CF-Connecting-IP over other headers and ip', async () => {
    const req = {
      headers: {
        'cf-connecting-ip': '203.0.113.195',
        'x-real-ip': '198.51.100.1',
        'x-forwarded-for': '192.0.2.1, 10.0.0.1',
      },
      ip: '127.0.0.1',
    };
    const tracker = await (guard as any).getTracker(req);
    expect(tracker).toBe('203.0.113.195');
  });

  it('should fallback to X-Real-IP if CF-Connecting-IP is missing', async () => {
    const req = {
      headers: {
        'x-real-ip': '198.51.100.5',
        'x-forwarded-for': '192.0.2.1, 10.0.0.1',
      },
      ip: '127.0.0.1',
    };
    const tracker = await (guard as any).getTracker(req);
    expect(tracker).toBe('198.51.100.5');
  });

  it('should fallback to first X-Forwarded-For IP if CF and Real-IP are missing', async () => {
    const req = {
      headers: {
        'x-forwarded-for': '192.0.2.99, 10.0.0.1',
      },
      ip: '127.0.0.1',
    };
    const tracker = await (guard as any).getTracker(req);
    expect(tracker).toBe('192.0.2.99');
  });

  it('should fallback to req.ip or 127.0.0.1 if no proxy headers exist', async () => {
    const req = {
      headers: {},
      ip: '10.0.0.50',
    };
    const tracker = await (guard as any).getTracker(req);
    expect(tracker).toBe('10.0.0.50');
  });
});
