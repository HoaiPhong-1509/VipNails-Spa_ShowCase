import {
  classifyOperationalError,
  redactSensitiveString,
  sanitizeOperationalContext,
} from './operational-error-sanitizer';

describe('operational-error-sanitizer (Phase H2-E)', () => {
  it('redacts URLs, emails, bearer tokens, secret assignments, long keys, and stack frames', () => {
    const raw =
      'Push failed at https://fcm.googleapis.com/fcm/send/secretDeviceToken123456 for user admin@example.com with Bearer eyJhbGciOiJIUzI1NiJ9.abcdef123456 p256dh=mySecretKey1234567890abcdefghij\n    at WebPushSenderService.sendNotification (src/file.ts:10:5)';

    const redacted = redactSensitiveString(raw, 300);

    expect(redacted).not.toContain('fcm.googleapis.com');
    expect(redacted).not.toContain('secretDeviceToken123456');
    expect(redacted).not.toContain('admin@example.com');
    expect(redacted).not.toContain('eyJhbGciOiJIUzI1NiJ9');
    expect(redacted).not.toContain('mySecretKey1234567890');
    expect(redacted).not.toContain('WebPushSenderService.sendNotification');
    expect(redacted).toContain('[redacted-url]');
    expect(redacted).toContain('[redacted-email]');
    expect(redacted).toContain('Bearer [redacted-secret]');

    const uuidPreserved = redactSensitiveString(
      'deliveryId 11111111-1111-4000-8000-000000000001 token=secret_abcdefghijklmnopqrstuvwxyz123456',
    );
    expect(uuidPreserved).toContain('11111111-1111-4000-8000-000000000001');
    expect(uuidPreserved).not.toContain(
      'secret_abcdefghijklmnopqrstuvwxyz123456',
    );
  });

  it('maps database, network, configuration, authentication, provider, validation, shutdown, worker, and unknown errors safely', () => {
    expect(
      classifyOperationalError(
        Object.assign(new Error('P1001: Can not reach database server'), {
          code: 'P1001',
        }),
      ),
    ).toMatchObject({
      category: 'DATABASE_ERROR',
      code: 'PRISMA_P1001',
    });

    expect(
      classifyOperationalError(
        Object.assign(
          new Error('connect ETIMEDOUT https://secret.example.com'),
          {
            code: 'ETIMEDOUT',
          },
        ),
      ),
    ).toEqual({
      category: 'NETWORK_ERROR',
      code: 'NET_ETIMEDOUT',
      redactedSummary: 'Network transport error during external request',
    });

    expect(
      classifyOperationalError(new Error('VAPID_PRIVATE_KEY missing xyz123')),
    ).toMatchObject({
      category: 'CONFIGURATION_ERROR',
      code: 'CONFIG_MISSING_OR_INVALID',
    });

    expect(
      classifyOperationalError(
        Object.assign(new Error('401 Unauthorized'), { statusCode: 401 }),
      ),
    ).toMatchObject({
      category: 'AUTHENTICATION_ERROR',
      code: 'HTTP_401',
    });

    expect(
      classifyOperationalError(
        Object.assign(new Error('Provider 429 Too Many Requests'), {
          statusCode: 429,
        }),
      ),
    ).toMatchObject({
      category: 'PROVIDER_ERROR',
      code: 'PROVIDER_HTTP_429',
    });

    expect(
      classifyOperationalError(
        new Error('Unknown or unsupported notification event type'),
      ),
    ).toMatchObject({
      category: 'VALIDATION_ERROR',
      code: 'INVALID_EVENT_OR_INPUT',
    });

    expect(
      classifyOperationalError(
        Object.assign(new Error('Aborted due to shutdown'), {
          name: 'AbortError',
        }),
      ),
    ).toMatchObject({
      category: 'SHUTDOWN',
      code: 'WORKER_SHUTDOWN',
    });

    expect(
      classifyOperationalError(new Error('Worker crash'), 'WORKER_ERROR'),
    ).toMatchObject({
      category: 'WORKER_ERROR',
      code: 'WORKER_EXECUTION_FAILED',
    });

    const unknownRes = classifyOperationalError(
      new Error(
        'Something sensitive admin@example.com https://internal.local',
      ),
    );
    expect(unknownRes.category).toBe('UNKNOWN_ERROR');
    expect(unknownRes.redactedSummary).not.toContain('admin@example.com');
    expect(unknownRes.redactedSummary).not.toContain('internal.local');
  });

  it('strips sensitive context keys and redacts remaining scalar strings', () => {
    const clean = sanitizeOperationalContext({
      claimedCount: 5,
      failedCount: 1,
      payload: { customerName: 'Alice', customerPhone: '555-0199' },
      endpoint: 'https://fcm.googleapis.com/fcm/send/abc',
      p256dh: 'secret-p256dh',
      auth: 'secret-auth',
      vapidPrivateKey: 'secret-vapid',
      cookie: 'vip_admin_session=123',
      customerEmail: 'alice@example.com',
      reason: 'Check https://push.example.com/1234',
    });

    expect(clean.claimedCount).toBe(5);
    expect(clean.failedCount).toBe(1);
    expect(clean.payload).toBeUndefined();
    expect(clean.endpoint).toBeUndefined();
    expect(clean.p256dh).toBeUndefined();
    expect(clean.auth).toBeUndefined();
    expect(clean.vapidPrivateKey).toBeUndefined();
    expect(clean.cookie).toBeUndefined();
    expect(clean.customerEmail).toBeUndefined();
    expect(clean.reason).toBe('Check [redacted-url]');
  });
});
