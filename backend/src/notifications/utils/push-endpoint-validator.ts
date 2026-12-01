import { BadRequestException } from '@nestjs/common';
import * as dns from 'dns';
import * as http from 'http';
import * as https from 'https';
import { BlockList, isIP } from 'net';
import type * as net from 'net';
import type * as tls from 'tls';
import {
  ValidatorConstraint,
  ValidatorConstraintInterface,
} from 'class-validator';

const UUID_REGEX =
  /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

const TRUSTED_PUSH_EXACT_HOSTS = [
  'fcm.googleapis.com',
  'android.googleapis.com',
] as const;

const TRUSTED_PUSH_DOMAIN_SUFFIXES = [
  '.push.services.mozilla.com',
  '.push.apple.com',
  '.notify.windows.com',
  '.push.opera.com',
] as const;

const INTERNAL_HOST_SUFFIXES = [
  '.localhost',
  '.local',
  '.internal',
  '.localdomain',
] as const;

const RESTRICTED_IPV4_BLOCKLIST = (() => {
  const list = new BlockList();
  // IPv4 special-use, loopback, private, link-local / cloud metadata, multicast, reserved
  list.addSubnet('0.0.0.0', 8, 'ipv4'); // Unspecified ("this network")
  list.addSubnet('10.0.0.0', 8, 'ipv4'); // RFC1918 private
  list.addSubnet('100.64.0.0', 10, 'ipv4'); // CGNAT shared address space
  list.addSubnet('127.0.0.0', 8, 'ipv4'); // Loopback
  list.addSubnet('169.254.0.0', 16, 'ipv4'); // Link-local & cloud metadata (169.254.169.254)
  list.addSubnet('172.16.0.0', 12, 'ipv4'); // RFC1918 private
  list.addSubnet('192.0.0.0', 24, 'ipv4'); // IETF protocol assignments
  list.addSubnet('192.0.2.0', 24, 'ipv4'); // TEST-NET-1 reserved
  list.addSubnet('192.168.0.0', 16, 'ipv4'); // RFC1918 private
  list.addSubnet('198.18.0.0', 15, 'ipv4'); // Benchmarking
  list.addSubnet('198.51.100.0', 24, 'ipv4'); // TEST-NET-2 reserved
  list.addSubnet('203.0.113.0', 24, 'ipv4'); // TEST-NET-3 reserved
  list.addSubnet('224.0.0.0', 4, 'ipv4'); // Multicast
  list.addSubnet('240.0.0.0', 4, 'ipv4'); // Reserved & broadcast
  return list;
})();

const RESTRICTED_IPV6_BLOCKLIST = (() => {
  const list = new BlockList();
  // Keep ::ffff:0:0/96 out of BlockList because Node BlockList treats ::/96 and ::ffff:0:0/96
  // as matching plain IPv4 addresses; mapped IPv4s are extracted and checked via RESTRICTED_IPV4_BLOCKLIST.
  list.addAddress('::', 'ipv6'); // Unspecified
  list.addAddress('::1', 'ipv6'); // Loopback
  list.addSubnet('100::', 64, 'ipv6'); // Discard-only
  list.addSubnet('2001:db8::', 32, 'ipv6'); // Documentation reserved
  list.addSubnet('fc00::', 7, 'ipv6'); // Unique local (ULA) private
  list.addSubnet('fe80::', 10, 'ipv6'); // Link-local
  list.addSubnet('fec0::', 10, 'ipv6'); // Deprecated site-local
  list.addSubnet('ff00::', 8, 'ipv6'); // Multicast
  return list;
})();

function stripIpv6ZoneAndBrackets(rawIpOrHost: string): string {
  let clean = rawIpOrHost.trim();
  if (clean.startsWith('[') && clean.endsWith(']')) {
    clean = clean.slice(1, -1);
  }
  const zoneIdx = clean.indexOf('%');
  if (zoneIdx !== -1) {
    clean = clean.slice(0, zoneIdx);
  }
  return clean;
}

function extractMappedIpv4(ipv6: string): string | null {
  const lower = ipv6.toLowerCase();
  const dottedMatch = lower.match(/^::(?:ffff:)?(\d+\.\d+\.\d+\.\d+)$/);
  if (dottedMatch && isIP(dottedMatch[1]) === 4) {
    return dottedMatch[1];
  }
  const hexMatch = lower.match(/^::(?:ffff:)?([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
  if (hexMatch) {
    const hi = parseInt(hexMatch[1], 16);
    const lo = parseInt(hexMatch[2], 16);
    return `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
  }
  return null;
}

/**
 * Classifies an IPv4 or IPv6 address and returns true if it belongs to
 * loopback, private, link-local, metadata, multicast, unspecified, or reserved ranges.
 * Fails closed (returns true) for malformed IP inputs.
 */
export function isRestrictedIpAddress(rawIp: string): boolean {
  if (typeof rawIp !== 'string' || !rawIp.trim()) {
    return true;
  }

  const normalized = stripIpv6ZoneAndBrackets(rawIp);
  const family = isIP(normalized);
  if (family === 4) {
    return RESTRICTED_IPV4_BLOCKLIST.check(normalized, 'ipv4');
  }
  if (family === 6) {
    const mappedIpv4 = extractMappedIpv4(normalized);
    if (mappedIpv4) {
      return RESTRICTED_IPV4_BLOCKLIST.check(mappedIpv4, 'ipv4');
    }
    return RESTRICTED_IPV6_BLOCKLIST.check(normalized, 'ipv6');
  }

  return true;
}

function isInternalHostname(normalizedHost: string): boolean {
  return (
    !normalizedHost ||
    !normalizedHost.includes('.') ||
    normalizedHost === 'localhost' ||
    INTERNAL_HOST_SUFFIXES.some((suffix) => normalizedHost.endsWith(suffix))
  );
}

function getExtraAllowedPushHosts(): string[] {
  const raw = process.env.PUSH_ALLOWED_ENDPOINT_HOSTS;
  if (!raw) return [];
  return raw
    .split(',')
    .map((h) => stripIpv6ZoneAndBrackets(h.toLowerCase()).replace(/\.+$/, ''))
    .filter((h) => {
      if (!h || h === '.' || h.includes('..')) return false;
      const hostWithoutLeadingDot = h.startsWith('.') ? h.slice(1) : h;
      if (isIP(hostWithoutLeadingDot) !== 0) return false;
      return !isInternalHostname(hostWithoutLeadingDot);
    });
}

/**
 * Validates that a Web Push endpoint URL is a safe external HTTPS target,
 * blocking SSRF vectors such as localhost, private/loopback/link-local IPs,
 * embedded credentials, non-443 ports, and internal DNS suffixes.
 */
export function assertSafePushEndpointNetwork(rawUrl: string): URL {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
    throw new BadRequestException(
      'Push endpoint URL must be a non-empty string',
    );
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new BadRequestException('Endpoint must be a valid HTTPS URL');
  }

  if (parsed.protocol !== 'https:') {
    throw new BadRequestException('Push endpoint must use HTTPS');
  }

  if (parsed.username || parsed.password) {
    throw new BadRequestException(
      'Push endpoint must not include embedded credentials',
    );
  }

  if (parsed.port && parsed.port !== '443') {
    throw new BadRequestException(
      'Push endpoint must use standard HTTPS port 443',
    );
  }

  const normalizedHost = stripIpv6ZoneAndBrackets(
    parsed.hostname.toLowerCase(),
  ).replace(/\.+$/, '');

  if (!normalizedHost) {
    throw new BadRequestException('Push endpoint hostname is invalid');
  }

  // Block all literal IPv4 and IPv6 addresses (127.0.0.1, 169.254.169.254, 10.x, [::1], etc.)
  if (isIP(normalizedHost) !== 0) {
    throw new BadRequestException(
      'Push endpoint must not target IP address literals',
    );
  }

  // Block local/single-label/cloud-metadata hostnames
  if (isInternalHostname(normalizedHost)) {
    throw new BadRequestException(
      'Push endpoint must not target local or internal hosts',
    );
  }

  return parsed;
}

/**
 * Checks whether hostname belongs to a recognized Web Push provider service
 * (or an explicitly configured allowed host).
 */
export function isTrustedPushProviderHost(hostname: string): boolean {
  const normalized = stripIpv6ZoneAndBrackets(hostname.toLowerCase()).replace(
    /\.+$/,
    '',
  );

  if ((TRUSTED_PUSH_EXACT_HOSTS as readonly string[]).includes(normalized)) {
    return true;
  }

  if (
    TRUSTED_PUSH_DOMAIN_SUFFIXES.some(
      (suffix) => normalized === suffix.slice(1) || normalized.endsWith(suffix),
    )
  ) {
    return true;
  }

  const extraHosts = getExtraAllowedPushHosts();
  return extraHosts.some((allowed) =>
    allowed.startsWith('.')
      ? normalized === allowed.slice(1) || normalized.endsWith(allowed)
      : normalized === allowed,
  );
}

/**
 * Full endpoint validation combining network safety checks and push provider allowlisting.
 */
export function isTrustedPushEndpointUrl(rawUrl: unknown): boolean {
  if (typeof rawUrl !== 'string') return false;
  try {
    const parsed = assertSafePushEndpointNetwork(rawUrl);
    return isTrustedPushProviderHost(parsed.hostname);
  } catch {
    return false;
  }
}

export type DnsAllLookupFn = (
  hostname: string,
  options: dns.LookupAllOptions,
  callback: (
    err: NodeJS.ErrnoException | null,
    addresses: dns.LookupAddress[],
  ) => void,
) => void;

/**
 * Creates a socket-level DNS lookup function that resolves all A/AAAA records once
 * and rejects before TCP connect if ANY resolved IP belongs to a restricted range.
 */
export function createSafeDnsLookup(
  lookupAll: DnsAllLookupFn = dns.lookup,
): net.LookupFunction {
  return (hostname, options, callback) => {
    const requestedFamily =
      typeof options === 'number'
        ? options
        : options && (options.family === 4 || options.family === 6)
          ? options.family
          : 0;
    const wantAll =
      typeof options === 'object' && options !== null && options.all === true;

    lookupAll(hostname, { all: true, verbatim: true }, (err, addresses) => {
      if (err) {
        callback(err, '', 4);
        return;
      }

      if (!Array.isArray(addresses) || addresses.length === 0) {
        callback(
          new Error(`DNS lookup returned no addresses for "${hostname}"`),
          '',
          4,
        );
        return;
      }

      for (const entry of addresses) {
        if (isRestrictedIpAddress(entry.address)) {
          callback(
            new Error(
              `Blocked push endpoint DNS resolution for "${hostname}" to restricted IP`,
            ),
            '',
            4,
          );
          return;
        }
      }

      const filtered =
        requestedFamily === 4 || requestedFamily === 6
          ? addresses.filter((entry) => entry.family === requestedFamily)
          : addresses;

      if (filtered.length === 0) {
        callback(
          new Error(
            `DNS lookup returned no safe IPv${requestedFamily} addresses for "${hostname}"`,
          ),
          '',
          4,
        );
        return;
      }

      if (wantAll) {
        (
          callback as unknown as (
            err: NodeJS.ErrnoException | null,
            addresses: dns.LookupAddress[],
          ) => void
        )(null, filtered);
        return;
      }

      callback(null, filtered[0].address, filtered[0].family);
    });
  };
}

/**
 * Builds an HTTPS agent without socket keep-alive reuse so every push request
 * resolves and validates target IPs at connect time via createSafeDnsLookup.
 */
export function createSsrfSafeHttpsAgent(
  lookupAll: DnsAllLookupFn = dns.lookup,
): https.Agent {
  return new https.Agent({
    keepAlive: false,
    lookup: createSafeDnsLookup(lookupAll),
  });
}

export type PushNetworkPhase =
  | 'PRE_VALIDATION'
  | 'DNS_LOOKUP'
  | 'DNS_FAILED'
  | 'SSRF_BLOCKED'
  | 'TCP_CONNECT'
  | 'TCP_CONNECT_FAILED'
  | 'TLS_HANDSHAKE'
  | 'TLS_HANDSHAKE_FAILED'
  | 'TLS_CERT_ERROR'
  | 'HTTP_TRANSMISSION_STARTED'
  | 'RESPONSE_RECEIVED'
  | 'REDIRECT_REJECTED'
  | 'PROVIDER_RESPONSE'
  | 'UNPROVEN_FAILURE';

export interface PushNetworkAttemptTracker {
  agentInvoked: boolean;
  dnsLookupStarted: boolean;
  dnsLookupSucceeded: boolean;
  dnsErrorCode: string | null;
  ssrfBlocked: boolean;
  tcpConnectAttempted: boolean;
  tcpConnected: boolean;
  tlsHandshakeStarted: boolean;
  tlsHandshakeCompleted: boolean;
  httpWriteMayHaveStarted: boolean;
  responseStarted: boolean;
  responseStatusCode: number | null;
  phase: PushNetworkPhase;
}

export function createPushNetworkAttemptTracker(): PushNetworkAttemptTracker {
  return {
    agentInvoked: false,
    dnsLookupStarted: false,
    dnsLookupSucceeded: false,
    dnsErrorCode: null,
    ssrfBlocked: false,
    tcpConnectAttempted: false,
    tcpConnected: false,
    tlsHandshakeStarted: false,
    tlsHandshakeCompleted: false,
    httpWriteMayHaveStarted: false,
    responseStarted: false,
    responseStatusCode: null,
    phase: 'PRE_VALIDATION',
  };
}

class TrackedSsrfPushHttpsAgent extends https.Agent {
  constructor(
    private readonly tracker: PushNetworkAttemptTracker,
    lookupAll: DnsAllLookupFn = dns.lookup,
  ) {
    const safeLookup = createSafeDnsLookup(lookupAll);
    const instrumentedLookup: net.LookupFunction = (
      hostname,
      options,
      callback,
    ) => {
      tracker.agentInvoked = true;
      tracker.dnsLookupStarted = true;
      tracker.phase = 'DNS_LOOKUP';

      safeLookup(hostname, options, (err, address, family) => {
        if (err) {
          const msg = err.message || '';
          const code = typeof err.code === 'string' ? err.code : null;
          tracker.dnsErrorCode = code;
          if (/Blocked push endpoint DNS resolution/i.test(msg)) {
            tracker.ssrfBlocked = true;
            tracker.phase = 'SSRF_BLOCKED';
          } else {
            tracker.phase = 'DNS_FAILED';
          }
          callback(err, address, family);
          return;
        }

        tracker.dnsLookupSucceeded = true;
        tracker.tcpConnectAttempted = true;
        tracker.phase = 'TCP_CONNECT';
        callback(null, address, family);
      });
    };

    super({
      keepAlive: false,
      lookup: instrumentedLookup,
    });
  }

  private recordFailurePhase(code?: string): void {
    if (this.tracker.ssrfBlocked || this.tracker.dnsErrorCode) {
      return;
    }
    if (
      this.tracker.phase === 'TCP_CONNECT_FAILED' ||
      this.tracker.phase === 'TLS_CERT_ERROR' ||
      this.tracker.phase === 'TLS_HANDSHAKE_FAILED' ||
      this.tracker.phase === 'HTTP_TRANSMISSION_STARTED' ||
      this.tracker.phase === 'RESPONSE_RECEIVED'
    ) {
      return;
    }
    if (!this.tracker.tcpConnected) {
      this.tracker.phase = 'TCP_CONNECT_FAILED';
      return;
    }
    if (
      !this.tracker.tlsHandshakeCompleted &&
      !this.tracker.httpWriteMayHaveStarted &&
      !this.tracker.responseStarted
    ) {
      const normalizedCode = typeof code === 'string' ? code : '';
      const isCertErr =
        /^(CERT_|UNABLE_TO_VERIFY|DEPTH_ZERO_SELF_SIGNED_CERT|SELF_SIGNED_CERT_IN_CHAIN|ERR_TLS_CERT_ALTNAME_INVALID)/.test(
          normalizedCode,
        );
      this.tracker.phase = isCertErr
        ? 'TLS_CERT_ERROR'
        : 'TLS_HANDSHAKE_FAILED';
    }
  }

  addRequest(req: http.ClientRequest, options: https.RequestOptions): void {
    this.tracker.agentInvoked = true;
    req.once('error', (err: NodeJS.ErrnoException) => {
      this.recordFailurePhase(
        typeof err?.code === 'string' ? err.code : undefined,
      );
    });
    req.once('response', (res) => {
      this.tracker.responseStarted = true;
      this.tracker.httpWriteMayHaveStarted = true;
      this.tracker.responseStatusCode = res.statusCode ?? null;
      this.tracker.phase = 'RESPONSE_RECEIVED';
    });
    const baseAgent = https.Agent.prototype as unknown as {
      addRequest(
        this: https.Agent,
        request: http.ClientRequest,
        opts: https.RequestOptions,
      ): void;
    };
    baseAgent.addRequest.call(this, req, options);
  }

  createConnection(
    options: https.RequestOptions,
    callback?: (err: Error | null, stream: net.Socket) => void,
  ): net.Socket {
    this.tracker.agentInvoked = true;
    if (!this.tracker.dnsLookupStarted) {
      this.tracker.tcpConnectAttempted = true;
    }

    const baseAgent = https.Agent.prototype as unknown as {
      createConnection(
        this: https.Agent,
        opts: https.RequestOptions,
        cb?: (err: Error | null, stream: net.Socket) => void,
      ): net.Socket;
    };
    const socket = baseAgent.createConnection.call(
      this,
      options,
      callback,
    ) as tls.TLSSocket;

    // Intercept JS TLSSocket.write so application HTTP bytes written onto the socket
    // are observed independently of 'secureConnect' alone.
    const originalWrite = socket.write.bind(socket);
    socket.write = ((
      chunk: unknown,
      encodingOrCb?: BufferEncoding | ((err?: Error | null) => void),
      cb?: (err?: Error | null) => void,
    ) => {
      if (this.tracker.tcpConnected) {
        this.tracker.httpWriteMayHaveStarted = true;
        this.tracker.phase = 'HTTP_TRANSMISSION_STARTED';
      }
      return originalWrite(chunk as never, encodingOrCb as never, cb as never);
    }) as tls.TLSSocket['write'];

    socket.once('connect', () => {
      this.tracker.tcpConnected = true;
      this.tracker.tlsHandshakeStarted = true;
      this.tracker.phase = 'TLS_HANDSHAKE';
    });

    socket.once('secureConnect', () => {
      this.tracker.tlsHandshakeCompleted = true;
      // Once TLS session is ready on a live ClientRequest socket, HTTP data flush is immediate.
      this.tracker.httpWriteMayHaveStarted = true;
      this.tracker.phase = 'HTTP_TRANSMISSION_STARTED';
    });

    socket.once('error', (err: NodeJS.ErrnoException) => {
      this.recordFailurePhase(
        typeof err?.code === 'string' ? err.code : undefined,
      );
    });

    socket.once('close', () => {
      this.recordFailurePhase();
    });

    return socket;
  }
}

/**
 * Builds an isolated, no-keepalive, SSRF-enforcing HTTPS agent instrumented
 * to determine whether outbound HTTP request transmission may have started.
 */
export function createTrackedSsrfHttpsAgent(
  tracker: PushNetworkAttemptTracker,
  lookupAll: DnsAllLookupFn = dns.lookup,
): https.Agent {
  return new TrackedSsrfPushHttpsAgent(tracker, lookupAll);
}

@ValidatorConstraint({ name: 'isTrustedPushEndpoint', async: false })
export class IsTrustedPushEndpointConstraint
  implements ValidatorConstraintInterface
{
  validate(value: unknown): boolean {
    return isTrustedPushEndpointUrl(value);
  }

  defaultMessage(): string {
    return 'Endpoint must be a valid HTTPS Web Push provider URL';
  }
}

/**
 * Validates HTTP cursor query string structure (length, base64url JSON, ISO date, UUID id)
 * before hitting PostgreSQL UUID columns.
 */
export function isValidNotificationCursor(rawCursor: unknown): boolean {
  if (rawCursor === undefined || rawCursor === null) return true;
  if (
    typeof rawCursor !== 'string' ||
    rawCursor.length === 0 ||
    rawCursor.length > 512
  ) {
    return false;
  }
  try {
    const jsonStr = Buffer.from(rawCursor, 'base64url').toString('utf8');
    const parsed = JSON.parse(jsonStr) as { createdAt?: unknown; id?: unknown };
    if (
      !parsed ||
      typeof parsed.createdAt !== 'string' ||
      typeof parsed.id !== 'string'
    ) {
      return false;
    }
    if (!UUID_REGEX.test(parsed.id)) {
      return false;
    }
    const d = new Date(parsed.createdAt);
    return !isNaN(d.getTime());
  } catch {
    return false;
  }
}

@ValidatorConstraint({ name: 'isValidNotificationCursor', async: false })
export class IsValidNotificationCursorConstraint
  implements ValidatorConstraintInterface
{
  validate(value: unknown): boolean {
    return isValidNotificationCursor(value);
  }

  defaultMessage(): string {
    return 'Invalid notification cursor format';
  }
}
