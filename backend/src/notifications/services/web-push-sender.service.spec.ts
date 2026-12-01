import * as https from 'https';
import { NotificationCategory } from '@prisma/client';
import * as webpush from 'web-push';
import { WebPushSenderService } from './web-push-sender.service';

jest.mock('web-push', () => ({
  setVapidDetails: jest.fn(),
  sendNotification: jest.fn(),
}));

describe('WebPushSenderService', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env = { ...originalEnv };
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  describe('Graceful degradation without VAPID keys', () => {
    it('initializes gracefully without throwing when keys are missing', () => {
      delete process.env.VAPID_PUBLIC_KEY;
      delete process.env.VAPID_PRIVATE_KEY;

      const service = new WebPushSenderService();
      expect(service.isConfigured()).toBe(false);
      expect(service.getPublicKey()).toBeNull();
    });

    it('returns error result without throwing when attempting send while unconfigured', async () => {
      delete process.env.VAPID_PUBLIC_KEY;
      delete process.env.VAPID_PRIVATE_KEY;

      const service = new WebPushSenderService();
      const result = await service.sendNotification(
        {
          endpoint: 'https://push.example.com/test',
          p256dh: 'key',
          auth: 'auth',
        },
        {
          notificationId: 'notif-1',
          eventType: 'APPOINTMENT_CREATED',
          category: 'APPOINTMENT',
          title: 'Test',
          body: 'Test body',
          entityType: null,
          entityId: null,
          url: '/admin/appointments',
          createdAt: new Date().toISOString(),
        },
      );

      expect(result.ok).toBe(false);
      expect(result.statusCode).toBeNull();
      expect(result.errorMessage).toContain('VAPID credentials not configured');
    });
  });

  describe('Configured with VAPID keys', () => {
    let service: WebPushSenderService;

    beforeEach(() => {
      process.env.VAPID_PUBLIC_KEY = 'mock-public-key-base64url';
      process.env.VAPID_PRIVATE_KEY = 'mock-private-key-base64url';
      process.env.VAPID_SUBJECT = 'mailto:admin@example.com';
      (webpush.setVapidDetails as jest.Mock).mockReturnValue(undefined);

      service = new WebPushSenderService();
    });

    it('configures VAPID details on startup', () => {
      expect(webpush.setVapidDetails).toHaveBeenCalledWith(
        'mailto:admin@example.com',
        'mock-public-key-base64url',
        'mock-private-key-base64url',
      );
      expect(service.isConfigured()).toBe(true);
      expect(service.getPublicKey()).toBe('mock-public-key-base64url');
    });

    it('returns correct TTL seconds for categories', () => {
      expect(service.getTtlSeconds(NotificationCategory.APPOINTMENT)).toBe(
        14400,
      );
      expect(service.getTtlSeconds(NotificationCategory.SECURITY)).toBe(86400);
      expect(service.getTtlSeconds(NotificationCategory.SYSTEM)).toBe(86400);
    });

    it('returns correct navigation URLs for categories', () => {
      expect(
        service.resolveNavigationUrl(NotificationCategory.APPOINTMENT),
      ).toBe('/admin/appointments');
      expect(service.resolveNavigationUrl(NotificationCategory.SECURITY)).toBe(
        '/admin/admin-users',
      );
      expect(service.resolveNavigationUrl(NotificationCategory.SYSTEM)).toBe(
        '/admin/monitoring',
      );
      expect(service.resolveNavigationUrl('UNKNOWN')).toBe(
        '/admin/notifications',
      );
    });

    it('builds compact wire payload under 4KB without customer PII, admin emails, or internal reasons', () => {
      const payload = service.buildWirePayload({
        id: '123e4567-e89b-12d3-a456-426614174000',
        eventType: 'APPOINTMENT_CREATED',
        category: NotificationCategory.APPOINTMENT,
        title: 'New Appointment',
        body: 'John Doe (555-867-5309, john@example.com, VIP note) booked Mani-Pedi',
        entityType: 'APPOINTMENT',
        entityId: '123e4567-e89b-12d3-a456-426614174001',
        createdAt: new Date('2026-11-24T12:00:00Z'),
      });

      expect(payload.notificationId).toBe(
        '123e4567-e89b-12d3-a456-426614174000',
      );
      expect(payload.url).toBe('/admin/appointments');
      expect(payload.entityId).toBe('123e4567-e89b-12d3-a456-426614174001');
      expect(payload.createdAt).toBe('2026-11-24T12:00:00.000Z');
      expect(payload.body).toBe(
        'New appointment received. Open Admin to view details.',
      );

      const serialized = JSON.stringify(payload);
      expect(serialized).not.toContain('John Doe');
      expect(serialized).not.toContain('555-867-5309');
      expect(serialized).not.toContain('john@example.com');
      expect(serialized).not.toContain('VIP note');
      expect(Buffer.byteLength(serialized, 'utf8')).toBeLessThan(4096);

      const secPayload = service.buildWirePayload({
        id: '123e4567-e89b-12d3-a456-426614174002',
        eventType: 'SECURITY_ACCOUNT_LOCKED',
        category: NotificationCategory.SECURITY,
        title: 'Security Alert: Admin Account Locked',
        body: 'Account secret-admin@example.com has been temporarily locked',
        entityType: 'ADMIN_USER',
        entityId: '123e4567-e89b-12d3-a456-426614174003',
      });
      expect(JSON.stringify(secPayload)).not.toContain(
        'secret-admin@example.com',
      );
      expect(secPayload.url).toBe('/admin/admin-users');
    });

    it('blocks unsafe SSRF and untrusted external endpoints before invoking webpush.sendNotification', async () => {
      const wirePayload = service.buildWirePayload({
        id: '123e4567-e89b-12d3-a456-426614174000',
        eventType: 'APPOINTMENT_CREATED',
        category: NotificationCategory.APPOINTMENT,
        title: 'New Appt',
        body: 'Details',
      });

      for (const badEndpoint of [
        'https://169.254.169.254/latest/meta-data',
        'https://127.0.0.1/hook',
        'https://[::1]/hook',
        'https://evil.example.com/webhook',
      ]) {
        const result = await service.sendNotification(
          {
            endpoint: badEndpoint,
            p256dh: 'k',
            auth: 'a',
          },
          wirePayload,
        );

        expect(result.ok).toBe(false);
        expect(result.statusCode).toBe(400);
      }
      expect(webpush.sendNotification).not.toHaveBeenCalled();
    });

    it('sends notification successfully (201 Created)', async () => {
      (webpush.sendNotification as jest.Mock).mockResolvedValue({
        statusCode: 201,
        headers: {},
        body: '',
      });

      const wirePayload = service.buildWirePayload({
        id: '123e4567-e89b-12d3-a456-426614174000',
        eventType: 'APPOINTMENT_CREATED',
        category: NotificationCategory.APPOINTMENT,
        title: 'New Appt',
        body: 'Details',
      });

      const result = await service.sendNotification(
        {
          endpoint: 'https://fcm.googleapis.com/fcm/send/sub-1',
          p256dh: 'k',
          auth: 'a',
        },
        wirePayload,
      );

      expect(result.ok).toBe(true);
      expect(result.statusCode).toBe(201);
      expect(result.errorMessage).toBeNull();
      expect(webpush.sendNotification).toHaveBeenCalledWith(
        {
          endpoint: 'https://fcm.googleapis.com/fcm/send/sub-1',
          keys: { p256dh: 'k', auth: 'a' },
        },
        JSON.stringify(wirePayload),
        expect.objectContaining({
          TTL: 14400,
          timeout: 5000,
          agent: expect.any(https.Agent),
        }),
      );
    });

    it('handles HTTP error with Retry-After header (seconds)', async () => {
      (webpush.sendNotification as jest.Mock).mockRejectedValue({
        statusCode: 429,
        message: 'Too Many Requests',
        headers: { 'retry-after': '30' },
      });

      const wirePayload = service.buildWirePayload({
        id: '123e4567-e89b-12d3-a456-426614174000',
        eventType: 'SECURITY_ALERT',
        category: NotificationCategory.SECURITY,
        title: 'Alert',
        body: 'Details',
      });

      const result = await service.sendNotification(
        {
          endpoint: 'https://fcm.googleapis.com/fcm/send/sub-1',
          p256dh: 'k',
          auth: 'a',
        },
        wirePayload,
      );

      expect(result.ok).toBe(false);
      expect(result.statusCode).toBe(429);
      expect(result.retryAfterSeconds).toBe(30);
      expect(result.errorMessage).toContain('Too Many Requests');
    });

    it('handles HTTP error with Retry-After header (HTTP date)', async () => {
      const futureDate = new Date(Date.now() + 45000).toUTCString();
      (webpush.sendNotification as jest.Mock).mockRejectedValue({
        statusCode: 503,
        message: 'Service Unavailable',
        headers: { 'retry-after': futureDate },
      });

      const wirePayload = service.buildWirePayload({
        id: '123e4567-e89b-12d3-a456-426614174000',
        eventType: 'SYSTEM_BACKUP_FAILED',
        category: NotificationCategory.SYSTEM,
        title: 'Backup Failed',
        body: 'Details',
      });

      const result = await service.sendNotification(
        {
          endpoint: 'https://fcm.googleapis.com/fcm/send/sub-1',
          p256dh: 'k',
          auth: 'a',
        },
        wirePayload,
      );

      expect(result.ok).toBe(false);
      expect(result.statusCode).toBe(503);
      expect(result.retryAfterSeconds).toBeGreaterThanOrEqual(40);
      expect(result.retryAfterSeconds).toBeLessThanOrEqual(50);
    });

    it('degrades gracefully when setVapidDetails throws on malformed VAPID keys', () => {
      (webpush.setVapidDetails as jest.Mock).mockImplementationOnce(() => {
        throw new Error('VAPID public key must be 65 bytes');
      });

      const malformedService = new WebPushSenderService();
      expect(malformedService.isConfigured()).toBe(false);
      expect(malformedService.getPublicKey()).toBeNull();
    });

    it('classifies unproven network timeout without agent telemetry conservatively as AMBIGUOUS_DELIVERY', async () => {
      (webpush.sendNotification as jest.Mock).mockRejectedValueOnce(
        new Error('ETIMEDOUT: push service connection timed out'),
      );

      const wirePayload = service.buildWirePayload({
        id: '123e4567-e89b-12d3-a456-426614174000',
        eventType: 'APPOINTMENT_CREATED',
        category: NotificationCategory.APPOINTMENT,
        title: 'New Appt',
        body: 'Details',
      });

      const result = await service.sendNotification(
        {
          endpoint: 'https://fcm.googleapis.com/fcm/send/sub-1',
          p256dh: 'k',
          auth: 'a',
        },
        wirePayload,
      );

      expect(result.ok).toBe(false);
      expect(result.statusCode).toBeNull();
      expect(result.retryAfterSeconds).toBeNull();
      expect(result.ambiguous).toBe(true);
      expect(result.knownNotSent).toBe(false);
      expect(result.networkOutcome).toBe('AMBIGUOUS_DELIVERY');
      expect(result.errorMessage).toContain('[AMBIGUOUS_DELIVERY]');
    });

    it('classifies HTTP 500, 502, 504 as AMBIGUOUS_DELIVERY and rejects 3xx redirects without following', async () => {
      const wirePayload = service.buildWirePayload({
        id: '123e4567-e89b-12d3-a456-426614174000',
        eventType: 'SYSTEM_BACKUP_FAILED',
        category: NotificationCategory.SYSTEM,
        title: 'System Alert',
        body: 'Details',
      });

      for (const code of [500, 502, 504]) {
        (webpush.sendNotification as jest.Mock).mockRejectedValueOnce({
          statusCode: code,
          message: `HTTP ${code} upstream error`,
          headers: {},
        });
        const res = await service.sendNotification(
          {
            endpoint: 'https://fcm.googleapis.com/fcm/send/sub-1',
            p256dh: 'k',
            auth: 'a',
          },
          wirePayload,
        );
        expect(res.ok).toBe(false);
        expect(res.statusCode).toBe(code);
        expect(res.ambiguous).toBe(true);
        expect(res.networkOutcome).toBe('AMBIGUOUS_DELIVERY');
        expect(res.errorMessage).toContain('[AMBIGUOUS_DELIVERY]');
      }

      for (const redirectCode of [301, 302, 307, 308]) {
        (webpush.sendNotification as jest.Mock).mockRejectedValueOnce({
          statusCode: redirectCode,
          message: 'Redirect',
          headers: { location: 'https://evil-redirect.example.com/secret' },
        });
        const res = await service.sendNotification(
          {
            endpoint: 'https://fcm.googleapis.com/fcm/send/sub-1',
            p256dh: 'k',
            auth: 'a',
          },
          wirePayload,
        );
        expect(res.ok).toBe(false);
        expect(res.statusCode).toBe(redirectCode);
        expect(res.knownNotSent).toBe(true);
        expect(res.networkOutcome).toBe('REDIRECT_REJECTED');
        expect(res.errorMessage).not.toContain('evil-redirect.example.com');
      }
    });

    it('rejects non-201 2xx responses (200, 204) as AMBIGUOUS_DELIVERY instead of marking ACCEPTED', async () => {
      const wirePayload = service.buildWirePayload({
        id: '123e4567-e89b-12d3-a456-426614174000',
        eventType: 'APPOINTMENT_CREATED',
        category: NotificationCategory.APPOINTMENT,
        title: 'New Appt',
        body: 'Details',
      });

      for (const unexpected2xx of [200, 204]) {
        (webpush.sendNotification as jest.Mock).mockResolvedValueOnce({
          statusCode: unexpected2xx,
          headers: {},
          body: '',
        });
        const res = await service.sendNotification(
          {
            endpoint: 'https://fcm.googleapis.com/fcm/send/sub-1',
            p256dh: 'k',
            auth: 'a',
          },
          wirePayload,
        );
        expect(res.ok).toBe(false);
        expect(res.statusCode).toBe(unexpected2xx);
        expect(res.ambiguous).toBe(true);
        expect(res.networkOutcome).toBe('AMBIGUOUS_DELIVERY');
        expect(res.errorMessage).toContain('[AMBIGUOUS_DELIVERY]');
      }
    });
  });
});
