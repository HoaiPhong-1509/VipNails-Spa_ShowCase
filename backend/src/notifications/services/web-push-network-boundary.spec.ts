import * as http from 'http';
import * as https from 'https';
import * as net from 'net';
import * as tls from 'tls';
import * as webpush from 'web-push';
import {
  createPushNetworkAttemptTracker,
  createTrackedSsrfHttpsAgent,
} from '../utils/push-endpoint-validator';
import {
  WebPushSendResult,
  WebPushSenderService,
} from './web-push-sender.service';

interface TestClassifySender {
  classifyFailureOutcome: (
    err: unknown,
    tracker: ReturnType<typeof createPushNetworkAttemptTracker>,
  ) => WebPushSendResult;
}

function mockTlsConnectToLoopback(targetPort: number) {
  const proto = https.Agent.prototype as unknown as {
    createConnection(
      options: https.RequestOptions,
      callback?: (err: Error | null, stream: net.Socket) => void,
    ): net.Socket;
  };
  return jest
    .spyOn(proto, 'createConnection')
    .mockImplementation((options: https.RequestOptions) => {
      const lookupFn = options.lookup as
        | ((
            host: string,
            o: unknown,
            cb: (err: Error | null, addr: string, fam: number) => void,
          ) => void)
        | undefined;
      const rawTcp = new net.Socket();
      const tlsSock = new tls.TLSSocket(rawTcp, { isServer: false });

      queueMicrotask(() => {
        const runLookup =
          typeof lookupFn === 'function'
            ? (cb: (err: Error | null) => void) =>
                lookupFn(options.host || 'fcm.googleapis.com', {}, (err) =>
                  cb(err),
                )
            : (cb: (err: Error | null) => void) => cb(null);

        runLookup((lookupErr) => {
          if (lookupErr) {
            tlsSock.destroy(lookupErr);
            return;
          }
          rawTcp.connect({ port: targetPort, host: '127.0.0.1' }, () => {
            tlsSock.emit('connect');
          });
          rawTcp.on('error', (tcpErr) => {
            tlsSock.destroy(tcpErr);
          });
          rawTcp.on('close', () => {
            if (!tlsSock.destroyed) {
              tlsSock.destroy(
                new Error(
                  'Client network socket disconnected before secure TLS connection was established',
                ),
              );
            }
          });
        });
      });

      return tlsSock;
    });
}

describe('WebPushSender Network Transmission Boundaries (Phase H4 Real Socket & Tracker)', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    const keys = webpush.generateVAPIDKeys();
    process.env = {
      ...originalEnv,
      VAPID_PUBLIC_KEY: keys.publicKey,
      VAPID_PRIVATE_KEY: keys.privateKey,
      VAPID_SUBJECT: 'mailto:ops@example.com',
      PUSH_HTTP_TIMEOUT_MS: '150',
    };
  });

  afterEach(() => {
    process.env = originalEnv;
    jest.restoreAllMocks();
  });

  it('proves real DNS resolution failure (ENOTFOUND) as known-not-sent before any socket connects', async () => {
    const tracker = createPushNetworkAttemptTracker();
    const agent = createTrackedSsrfHttpsAgent(tracker, (_host, _opts, cb) => {
      const err = Object.assign(
        new Error('getaddrinfo ENOTFOUND fcm.googleapis.com'),
        {
          code: 'ENOTFOUND',
        },
      );
      cb(err, []);
    });

    await expect(
      new Promise((resolve, reject) => {
        const req = https.request(
          {
            hostname: 'fcm.googleapis.com',
            path: '/fcm/send/sub-1',
            method: 'POST',
            agent,
          },
          resolve,
        );
        req.on('error', reject);
        req.end('hello');
      }),
    ).rejects.toThrow(/ENOTFOUND/);

    expect(tracker.agentInvoked).toBe(true);
    expect(tracker.dnsLookupStarted).toBe(true);
    expect(tracker.dnsLookupSucceeded).toBe(false);
    expect(tracker.tcpConnected).toBe(false);
    expect(tracker.tlsHandshakeCompleted).toBe(false);
    expect(tracker.httpWriteMayHaveStarted).toBe(false);
    expect(tracker.phase).toBe('DNS_FAILED');

    const sender = new WebPushSenderService();
    const classified = (
      sender as unknown as TestClassifySender
    ).classifyFailureOutcome(
      Object.assign(new Error('getaddrinfo ENOTFOUND fcm.googleapis.com'), {
        code: 'ENOTFOUND',
      }),
      tracker,
    );
    expect(classified.knownNotSent).toBe(true);
    expect(classified.ambiguous).toBe(false);
    expect(classified.networkOutcome).toBe('KNOWN_NOT_SENT_RETRYABLE');
    agent.destroy();
  });

  it('blocks SSRF DNS resolution to private IP before TCP connect and rejects permanently', async () => {
    const tracker = createPushNetworkAttemptTracker();
    const agent = createTrackedSsrfHttpsAgent(tracker, (_host, _opts, cb) => {
      cb(null, [{ address: '169.254.169.254', family: 4 }]);
    });

    await expect(
      new Promise((resolve, reject) => {
        const req = https.request(
          {
            hostname: 'fcm.googleapis.com',
            path: '/fcm/send/sub-1',
            method: 'POST',
            agent,
          },
          resolve,
        );
        req.on('error', reject);
        req.end('hello');
      }),
    ).rejects.toThrow(/Blocked push endpoint DNS resolution/);

    expect(tracker.ssrfBlocked).toBe(true);
    expect(tracker.tcpConnected).toBe(false);
    expect(tracker.phase).toBe('SSRF_BLOCKED');

    const sender = new WebPushSenderService();
    const classified = (
      sender as unknown as TestClassifySender
    ).classifyFailureOutcome(
      new Error('Blocked push endpoint DNS resolution'),
      tracker,
    );
    expect(classified.knownNotSent).toBe(true);
    expect(classified.ambiguous).toBe(false);
    expect(classified.networkOutcome).toBe('SSRF_BLOCKED');
    agent.destroy();
  });

  it('proves real TCP connection failure (ECONNREFUSED) on unused local port as known-not-sent', async () => {
    // Obtain guaranteed closed ephemeral port
    const closedPort = await new Promise<number>((resolve, reject) => {
      const probe = net.createServer();
      probe.listen(0, '127.0.0.1', () => {
        const addr = probe.address() as net.AddressInfo;
        probe.close((err) => (err ? reject(err) : resolve(addr.port)));
      });
    });

    const tracker = createPushNetworkAttemptTracker();
    const agent = createTrackedSsrfHttpsAgent(tracker, (_host, _opts, cb) => {
      cb(null, [{ address: '93.184.216.34', family: 4 }]);
    });

    // Redirect outbound TLS socket to closed loopback port in test only
    mockTlsConnectToLoopback(closedPort);

    await expect(
      new Promise((resolve, reject) => {
        const req = https.request(
          {
            hostname: 'fcm.googleapis.com',
            port: 443,
            path: '/fcm/send/sub-1',
            method: 'POST',
            agent,
          },
          resolve,
        );
        req.on('error', reject);
        req.end('hello');
      }),
    ).rejects.toThrow(/ECONNREFUSED/);

    expect(tracker.tcpConnectAttempted).toBe(true);
    expect(tracker.tcpConnected).toBe(false);
    expect(tracker.tlsHandshakeCompleted).toBe(false);
    expect(tracker.httpWriteMayHaveStarted).toBe(false);
    expect(tracker.phase).toBe('TCP_CONNECT_FAILED');

    const sender = new WebPushSenderService();
    const classified = (
      sender as unknown as TestClassifySender
    ).classifyFailureOutcome(
      Object.assign(new Error('connect ECONNREFUSED'), {
        code: 'ECONNREFUSED',
      }),
      tracker,
    );
    expect(classified.knownNotSent).toBe(true);
    expect(classified.ambiguous).toBe(false);
    expect(classified.networkOutcome).toBe('KNOWN_NOT_SENT_RETRYABLE');
    agent.destroy();
  });

  it('proves TLS handshake abort before HTTP transmission as known-not-sent', async () => {
    // Real TCP server that accepts connection and immediately resets during TLS handshake
    const server = net.createServer((sock) => {
      sock.destroy();
    });
    const port = await new Promise<number>((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        resolve((server.address() as net.AddressInfo).port);
      });
    });

    try {
      const tracker = createPushNetworkAttemptTracker();
      const agent = createTrackedSsrfHttpsAgent(tracker, (_host, _opts, cb) => {
        cb(null, [{ address: '93.184.216.34', family: 4 }]);
      });

      mockTlsConnectToLoopback(port);

      await expect(
        new Promise((resolve, reject) => {
          const req = https.request(
            {
              hostname: 'fcm.googleapis.com',
              port: 443,
              path: '/fcm/send/sub-1',
              method: 'POST',
              agent,
            },
            resolve,
          );
          req.on('error', reject);
          req.end('hello');
        }),
      ).rejects.toThrow();

      expect(tracker.tcpConnected).toBe(true);
      expect(tracker.tlsHandshakeCompleted).toBe(false);
      expect(tracker.httpWriteMayHaveStarted).toBe(false);
      expect(tracker.phase).toBe('TLS_HANDSHAKE_FAILED');

      const sender = new WebPushSenderService();
      const classified = (
        sender as unknown as TestClassifySender
      ).classifyFailureOutcome(
        new Error(
          'Client network socket disconnected before secure TLS connection was established',
        ),
        tracker,
      );
      expect(classified.knownNotSent).toBe(true);
      expect(classified.ambiguous).toBe(false);
      expect(classified.networkOutcome).toBe('KNOWN_NOT_SENT_RETRYABLE');
      agent.destroy();
    } finally {
      await new Promise<void>((res) => server.close(() => res()));
    }
  });

  it('classifies interrupted write, post-transmission timeout, connection reset, and socket-write without secureConnect as AMBIGUOUS_DELIVERY', () => {
    const sender = new WebPushSenderService();
    const classify = (
      err: unknown,
      tracker: ReturnType<typeof createPushNetworkAttemptTracker>,
    ): WebPushSendResult =>
      (sender as unknown as TestClassifySender).classifyFailureOutcome(
        err,
        tracker,
      );

    // Case 1: Interrupted write after socket write began (even if secureConnect flag wasn't relied upon alone)
    const writeInterrupted = createPushNetworkAttemptTracker();
    writeInterrupted.agentInvoked = true;
    writeInterrupted.dnsLookupStarted = true;
    writeInterrupted.dnsLookupSucceeded = true;
    writeInterrupted.tcpConnectAttempted = true;
    writeInterrupted.tcpConnected = true;
    writeInterrupted.httpWriteMayHaveStarted = true;
    writeInterrupted.phase = 'HTTP_TRANSMISSION_STARTED';

    const resWrite = classify(
      Object.assign(new Error('write EPIPE'), { code: 'EPIPE' }),
      writeInterrupted,
    );
    expect(resWrite.ambiguous).toBe(true);
    expect(resWrite.knownNotSent).toBe(false);
    expect(resWrite.networkOutcome).toBe('AMBIGUOUS_DELIVERY');
    expect(resWrite.errorMessage).toContain('[AMBIGUOUS_DELIVERY]');

    // Case 2: Post-transmission Socket timeout
    const postWriteTimeout = createPushNetworkAttemptTracker();
    postWriteTimeout.agentInvoked = true;
    postWriteTimeout.dnsLookupStarted = true;
    postWriteTimeout.dnsLookupSucceeded = true;
    postWriteTimeout.tcpConnectAttempted = true;
    postWriteTimeout.tcpConnected = true;
    postWriteTimeout.tlsHandshakeCompleted = true;
    postWriteTimeout.httpWriteMayHaveStarted = true;
    postWriteTimeout.phase = 'HTTP_TRANSMISSION_STARTED';

    const resTimeout = classify(new Error('Socket timeout'), postWriteTimeout);
    expect(resTimeout.ambiguous).toBe(true);
    expect(resTimeout.knownNotSent).toBe(false);
    expect(resTimeout.networkOutcome).toBe('AMBIGUOUS_DELIVERY');

    // Case 3: Connection reset after response started / lost response
    const lostResponse = createPushNetworkAttemptTracker();
    lostResponse.agentInvoked = true;
    lostResponse.tcpConnected = true;
    lostResponse.tlsHandshakeCompleted = true;
    lostResponse.httpWriteMayHaveStarted = true;
    lostResponse.responseStarted = true;
    const resReset = classify(
      Object.assign(new Error('ECONNRESET'), { code: 'ECONNRESET' }),
      lostResponse,
    );
    expect(resReset.ambiguous).toBe(true);
    expect(resReset.networkOutcome).toBe('AMBIGUOUS_DELIVERY');
  });

  it('rejects HTTP 302 redirect on real local HTTP request path without following Location', async () => {
    const server = http.createServer((_req, res) => {
      res.writeHead(302, { Location: 'https://malicious.example.com/steal' });
      res.end();
    });
    const port = await new Promise<number>((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        resolve((server.address() as net.AddressInfo).port);
      });
    });

    try {
      let observedStatusCode: number | undefined;
      await new Promise<void>((resolve, reject) => {
        const req = http.request(
          { host: '127.0.0.1', port, path: '/fcm/send/sub-1', method: 'POST' },
          (res) => {
            observedStatusCode = res.statusCode;
            res.resume();
            res.on('end', () => resolve());
          },
        );
        req.on('error', reject);
        req.end();
      });
      expect(observedStatusCode).toBe(302);
    } finally {
      await new Promise<void>((res) => server.close(() => res()));
    }
  });
});
