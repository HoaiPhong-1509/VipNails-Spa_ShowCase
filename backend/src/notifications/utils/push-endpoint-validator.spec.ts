import * as https from 'https';
import { EventEmitter } from 'events';
import * as webpush from 'web-push';
import {
  assertSafePushEndpointNetwork,
  createSafeDnsLookup,
  createSsrfSafeHttpsAgent,
  isRestrictedIpAddress,
  isTrustedPushEndpointUrl,
} from './push-endpoint-validator';

const mockHttpsRequest = jest.fn();
jest.mock('https', () => {
  const actual = jest.requireActual<typeof import('https')>('https');
  return {
    ...actual,
    request: (...args: Parameters<typeof actual.request>) =>
      mockHttpsRequest.getMockImplementation()
        ? (mockHttpsRequest(...args) as ReturnType<typeof actual.request>)
        : actual.request(...args),
  };
});

describe('PushEndpointValidator (SSRF IP Classification, DNS & Redirect Controls)', () => {
  const originalEnv = process.env;

  afterEach(() => {
    process.env = originalEnv;
    mockHttpsRequest.mockReset();
    jest.restoreAllMocks();
  });

  describe('IPv4 and IPv6 classification (isRestrictedIpAddress)', () => {
    it.each([
      ['127.0.0.1', 'IPv4 loopback'],
      ['127.255.255.254', 'IPv4 loopback high'],
      ['10.0.0.1', 'IPv4 RFC1918 class A'],
      ['172.16.0.1', 'IPv4 RFC1918 class B start'],
      ['172.31.255.254', 'IPv4 RFC1918 class B end'],
      ['192.168.1.50', 'IPv4 RFC1918 class C'],
      ['169.254.169.254', 'IPv4 link-local / cloud metadata'],
      ['100.64.0.1', 'IPv4 CGNAT'],
      ['0.0.0.0', 'IPv4 unspecified'],
      ['192.0.2.1', 'IPv4 TEST-NET-1 reserved'],
      ['198.51.100.1', 'IPv4 TEST-NET-2 reserved'],
      ['203.0.113.1', 'IPv4 TEST-NET-3 reserved'],
      ['224.0.0.1', 'IPv4 multicast'],
      ['240.0.0.1', 'IPv4 reserved'],
      ['255.255.255.255', 'IPv4 broadcast'],
      ['::1', 'IPv6 loopback'],
      ['::', 'IPv6 unspecified'],
      ['::ffff:127.0.0.1', 'IPv4-mapped loopback dotted'],
      ['::ffff:7f00:1', 'IPv4-mapped loopback hex'],
      ['::ffff:169.254.169.254', 'IPv4-mapped metadata'],
      ['fe80::1', 'IPv6 link-local'],
      ['fe80::1%eth0', 'IPv6 link-local with zone ID'],
      ['fc00::1', 'IPv6 unique-local fc00'],
      ['fd12:3456:789a::1', 'IPv6 unique-local fd00'],
      ['ff02::1', 'IPv6 multicast'],
      ['2001:db8::1', 'IPv6 documentation reserved'],
      ['fec0::1', 'IPv6 deprecated site-local'],
      ['', 'empty input (fail closed)'],
      ['not-an-ip', 'malformed IP (fail closed)'],
    ])('blocks restricted IP %s (%s)', (ip) => {
      expect(isRestrictedIpAddress(ip)).toBe(true);
    });

    it.each([
      ['8.8.8.8'],
      ['142.250.80.10'],
      ['172.32.0.1'],
      ['2607:f8b0:4005:80b::200a'],
    ])('allows public routable IP %s', (ip) => {
      expect(isRestrictedIpAddress(ip)).toBe(false);
    });
  });

  describe('DNS resolution and rebinding checks (createSafeDnsLookup)', () => {
    it('rejects before connect when hostname resolves to loopback, private, link-local, or metadata IP', (done) => {
      const lookup = createSafeDnsLookup((_host, _opts, cb) => {
        cb(null, [{ address: '169.254.169.254', family: 4 }]);
      });

      lookup('fcm.googleapis.com', { all: true }, (err) => {
        expect(err).toBeInstanceOf(Error);
        expect(err?.message).toContain('restricted IP');
        done();
      });
    });

    it('rejects entire lookup when DNS returns mixed public + private IPs (autoSelectFamily bypass prevention)', (done) => {
      const lookup = createSafeDnsLookup((_host, _opts, cb) => {
        cb(null, [
          { address: '142.250.80.10', family: 4 },
          { address: '::ffff:127.0.0.1', family: 6 },
        ]);
      });

      lookup('fcm.googleapis.com', { all: true }, (err) => {
        expect(err).toBeInstanceOf(Error);
        expect(err?.message).toContain('restricted IP');
        done();
      });
    });

    it('returns safe public address when all resolved IPs are public', (done) => {
      const lookup = createSafeDnsLookup((_host, _opts, cb) => {
        cb(null, [{ address: '142.250.80.10', family: 4 }]);
      });

      lookup('fcm.googleapis.com', { family: 4 }, (err, address, family) => {
        expect(err).toBeNull();
        expect(address).toBe('142.250.80.10');
        expect(family).toBe(4);
        done();
      });
    });

    it('creates HTTPS agent with keepAlive disabled so every push re-runs DNS validation', () => {
      const agent = createSsrfSafeHttpsAgent() as https.Agent & {
        keepAlive: boolean;
      };
      expect(agent).toBeInstanceOf(https.Agent);
      expect(agent.keepAlive).toBe(false);
    });
  });

  describe('PUSH_ALLOWED_ENDPOINT_HOSTS custom configuration', () => {
    it('allows explicitly configured safe public host and still blocks local/private/IP overrides', () => {
      process.env = {
        ...originalEnv,
        PUSH_ALLOWED_ENDPOINT_HOSTS:
          'push-relay.vipnails.example, localhost, 127.0.0.1, internal.local, ., ..',
      };

      expect(
        isTrustedPushEndpointUrl(
          'https://push-relay.vipnails.example/v1/send/token',
        ),
      ).toBe(true);
      expect(isTrustedPushEndpointUrl('https://localhost/v1/send')).toBe(false);
      expect(isTrustedPushEndpointUrl('https://127.0.0.1/v1/send')).toBe(false);
      expect(isTrustedPushEndpointUrl('https://internal.local/v1/send')).toBe(
        false,
      );
      expect(isTrustedPushEndpointUrl('https://evil.example.org/hook')).toBe(
        false,
      );
      expect(() =>
        assertSafePushEndpointNetwork(
          'https://push-relay.vipnails.example:8443/v1/send',
        ),
      ).toThrow();
    });
  });

  describe('HTTP redirect handling in web-push transport', () => {
    it('rejects 302 redirect responses without issuing a second request to Location target', async () => {
      const keys = webpush.generateVAPIDKeys();
      mockHttpsRequest.mockImplementation(((_opts: unknown, cb?: unknown) => {
        const req = new EventEmitter() as EventEmitter & {
          write: jest.Mock;
          end: jest.Mock;
          destroy: jest.Mock;
        };
        req.write = jest.fn();
        req.destroy = jest.fn();
        req.end = jest.fn(() => {
          const res = new EventEmitter() as EventEmitter & {
            statusCode: number;
            headers: Record<string, string>;
          };
          res.statusCode = 302;
          res.headers = { location: 'https://127.0.0.1/internal-secret' };
          if (typeof cb === 'function') {
            (cb as (response: unknown) => void)(res);
          }
          res.emit('end');
        });
        return req;
      }) as unknown as typeof https.request);

      await expect(
        webpush.sendNotification(
          {
            endpoint: 'https://fcm.googleapis.com/fcm/send/redirect-test',
            keys: { p256dh: keys.publicKey, auth: 'AAAAAAAAAAAAAAAAAAAAAA' },
          },
          JSON.stringify({ title: 'Test', body: 'Test' }),
          {
            vapidDetails: {
              subject: 'mailto:test@example.com',
              publicKey: keys.publicKey,
              privateKey: keys.privateKey,
            },
            agent: createSsrfSafeHttpsAgent(),
          },
        ),
      ).rejects.toMatchObject({ statusCode: 302 });

      expect(mockHttpsRequest).toHaveBeenCalledTimes(1);
    });
  });
});
