import { Injectable, Logger } from '@nestjs/common';
import * as dns from 'dns';
import type * as https from 'https';
import * as webpush from 'web-push';
import { NOTIFICATION_EVENT_TYPES } from '../contracts/notification-events';
import { redactSensitiveString } from '../utils/operational-error-sanitizer';
import {
  DnsAllLookupFn,
  PushNetworkAttemptTracker,
  PushNetworkPhase,
  assertSafePushEndpointNetwork,
  createPushNetworkAttemptTracker,
  createSsrfSafeHttpsAgent,
  createTrackedSsrfHttpsAgent,
  isTrustedPushProviderHost,
} from '../utils/push-endpoint-validator';

export interface PushNotificationWirePayload {
  notificationId: string;
  eventType: string;
  category: string;
  title: string;
  body: string;
  entityType: string | null;
  entityId: string | null;
  url: string;
  createdAt: string;
  tag?: string;
}

export type PushSendOutcomeClassification =
  | 'ACCEPTED'
  | 'KNOWN_NOT_SENT_RETRYABLE'
  | 'KNOWN_NOT_SENT_TLS_CERT'
  | 'SSRF_BLOCKED'
  | 'REDIRECT_REJECTED'
  | 'EXPIRED_404_410'
  | 'PERMANENT_CLIENT_ERROR'
  | 'VAPID_AUTH_ERROR'
  | 'PROVIDER_RETRYABLE'
  | 'AMBIGUOUS_DELIVERY';

export interface WebPushSendResult {
  ok: boolean;
  statusCode: number | null;
  retryAfterSeconds: number | null;
  errorMessage: string | null;
  networkOutcome?: PushSendOutcomeClassification;
  networkPhase?: PushNetworkPhase;
  knownNotSent?: boolean;
  ambiguous?: boolean;
}

export interface PushSubscriptionKeys {
  endpoint: string;
  p256dh: string;
  auth: string;
}

@Injectable()
export class WebPushSenderService {
  private readonly logger = new Logger(WebPushSenderService.name);

  private readonly publicKey: string | null = null;
  private readonly privateKey: string | null = null;
  private readonly subject: string;
  private readonly httpTimeoutMs: number;
  private readonly httpsAgent: https.Agent;
  private configured = false;

  constructor() {
    this.publicKey = process.env.VAPID_PUBLIC_KEY?.trim() || null;
    this.privateKey = process.env.VAPID_PRIVATE_KEY?.trim() || null;
    this.subject =
      process.env.VAPID_SUBJECT?.trim() || 'mailto:admin@example.com';
    this.httpTimeoutMs = parseInt(
      process.env.PUSH_HTTP_TIMEOUT_MS || '5000',
      10,
    );
    this.httpsAgent = createSsrfSafeHttpsAgent();

    this.initializeVapid();
  }

  /**
   * Initializes VAPID credentials safely.
   * Graceful degradation: never throws exceptions on bootstrap if keys are missing or invalid.
   */
  private initializeVapid(): void {
    if (!this.publicKey || !this.privateKey) {
      this.logger.warn(
        'VAPID keys not configured (VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY missing). WebPushSenderService is operating in graceful degradation mode (push sending disabled).',
      );
      this.configured = false;
      return;
    }

    try {
      webpush.setVapidDetails(this.subject, this.publicKey, this.privateKey);
      this.configured = true;
      this.logger.log('VAPID credentials configured successfully.');
    } catch (err: unknown) {
      const safeMsg = redactSensitiveString(err, 120);
      this.logger.warn(
        `Failed to initialize VAPID credentials: ${safeMsg}. WebPushSenderService is disabled.`,
      );
      this.configured = false;
    }
  }

  isConfigured(): boolean {
    return this.configured;
  }

  getPublicKey(): string | null {
    return this.configured ? this.publicKey : null;
  }

  /**
   * Determines TTL (in seconds) based on notification category according to spec v2.0.0.
   */
  getTtlSeconds(category: string): number {
    switch (category) {
      case 'APPOINTMENT':
        return 14400; // 4 hours
      case 'SECURITY':
      case 'SYSTEM':
      default:
        return 86400; // 24 hours
    }
  }

  /**
   * Maps notification to Admin UI navigation URL.
   */
  resolveNavigationUrl(category: string): string {
    switch (category) {
      case 'APPOINTMENT':
        return '/admin/appointments';
      case 'SECURITY':
        return '/admin/admin-users';
      case 'SYSTEM':
        return '/admin/monitoring';
      default:
        return '/admin/notifications';
    }
  }

  /**
   * Builds a privacy-minimized notification body for external Web Push relays
   * and OS lock screens, withholding customer PII, admin emails, and internal diagnostics.
   */
  buildMinimalPushBody(eventType: string): string {
    switch (eventType) {
      case NOTIFICATION_EVENT_TYPES.APPOINTMENT_CREATED:
        return 'New appointment received. Open Admin to view details.';
      case NOTIFICATION_EVENT_TYPES.APPOINTMENT_ADMIN_CREATED:
        return 'New staff-scheduled appointment. Open Admin to view details.';
      case NOTIFICATION_EVENT_TYPES.APPOINTMENT_CONFIRMED:
        return 'An appointment was confirmed. Open Admin to view details.';
      case NOTIFICATION_EVENT_TYPES.APPOINTMENT_CANCELLED:
        return 'An appointment was cancelled. Open Admin to view details.';
      case NOTIFICATION_EVENT_TYPES.SECURITY_ACCOUNT_LOCKED:
        return 'An admin account was temporarily locked. Open Admin Security to review.';
      case NOTIFICATION_EVENT_TYPES.SECURITY_ADMIN_ROLE_CHANGED:
        return 'An admin role was updated. Open Admin Security to review.';
      case NOTIFICATION_EVENT_TYPES.SECURITY_ADMIN_DEACTIVATED:
        return 'An admin account was deactivated. Open Admin Security to review.';
      case NOTIFICATION_EVENT_TYPES.SYSTEM_BACKUP_FAILED:
        return 'Automated database backup failed. Open Admin Monitoring for details.';
      case NOTIFICATION_EVENT_TYPES.SYSTEM_BACKUP_VERIFY_FAILED:
        return 'Backup verification failed. Open Admin Monitoring for details.';
      default:
        return 'You have a new admin notification. Open Admin to view details.';
    }
  }

  /**
   * Builds compact, privacy-minimized wire payload (< 4KB) for Web Push message.
   */
  buildWirePayload(notification: {
    id: string;
    eventType: string;
    category: string;
    title: string;
    body: string;
    entityType?: string | null;
    entityId?: string | null;
    createdAt?: Date | string;
  }): PushNotificationWirePayload {
    const createdAtStr =
      notification.createdAt instanceof Date
        ? notification.createdAt.toISOString()
        : typeof notification.createdAt === 'string'
          ? notification.createdAt
          : new Date().toISOString();

    return {
      notificationId: notification.id,
      eventType: notification.eventType,
      category: String(notification.category),
      title: notification.title,
      body: this.buildMinimalPushBody(notification.eventType),
      entityType: notification.entityType ?? null,
      entityId: notification.entityId ?? null,
      url: this.resolveNavigationUrl(notification.category),
      createdAt: createdAtStr,
      tag: notification.id,
    };
  }

  /**
   * Sends Web Push notification to a single endpoint using per-request socket/TLS
   * boundary instrumentation to distinguish proven pre-transmission failures from
   * ambiguous post-transmission outcomes. Redirects are rejected and never followed.
   */
  async sendNotification(
    subscription: PushSubscriptionKeys,
    payload: PushNotificationWirePayload,
    options?: { ttlSeconds?: number; dnsLookup?: DnsAllLookupFn },
  ): Promise<WebPushSendResult> {
    if (!this.configured) {
      return {
        ok: false,
        statusCode: null,
        retryAfterSeconds: null,
        errorMessage: 'VAPID credentials not configured on server',
        networkOutcome: 'KNOWN_NOT_SENT_RETRYABLE',
        networkPhase: 'PRE_VALIDATION',
        knownNotSent: true,
        ambiguous: false,
      };
    }

    try {
      const parsed = assertSafePushEndpointNetwork(subscription.endpoint);
      if (!isTrustedPushProviderHost(parsed.hostname)) {
        return {
          ok: false,
          statusCode: 400,
          retryAfterSeconds: null,
          errorMessage: 'Blocked untrusted push endpoint host',
          networkOutcome: 'SSRF_BLOCKED',
          networkPhase: 'SSRF_BLOCKED',
          knownNotSent: true,
          ambiguous: false,
        };
      }
    } catch (err: unknown) {
      const safeErr = redactSensitiveString(err, 160);
      return {
        ok: false,
        statusCode: 400,
        retryAfterSeconds: null,
        errorMessage: safeErr || 'Blocked unsafe push endpoint URL',
        networkOutcome: 'SSRF_BLOCKED',
        networkPhase: 'SSRF_BLOCKED',
        knownNotSent: true,
        ambiguous: false,
      };
    }

    const pushSubscription: webpush.PushSubscription = {
      endpoint: subscription.endpoint,
      keys: {
        p256dh: subscription.p256dh,
        auth: subscription.auth,
      },
    };

    const ttl = options?.ttlSeconds ?? this.getTtlSeconds(payload.category);
    const serializedPayload = JSON.stringify(payload);
    const tracker = createPushNetworkAttemptTracker();
    const requestAgent = options?.dnsLookup
      ? createTrackedSsrfHttpsAgent(tracker, options.dnsLookup)
      : createTrackedSsrfHttpsAgent(tracker, dns.lookup);

    try {
      const response = await webpush.sendNotification(
        pushSubscription,
        serializedPayload,
        {
          TTL: ttl,
          timeout: this.httpTimeoutMs,
          agent: requestAgent,
        },
      );

      // RFC 8030 Web Push acceptance contract requires HTTP 201 Created.
      // Other 2xx codes (e.g. 200 OK or 204 No Content from proxies/intermediaries)
      // do not prove provider push acceptance and must be quarantined as ambiguous.
      if (response.statusCode !== 201) {
        return {
          ok: false,
          statusCode: response.statusCode,
          retryAfterSeconds: null,
          errorMessage: `[AMBIGUOUS_DELIVERY] Unexpected HTTP ${response.statusCode} response from push endpoint (expected 201 Created)`,
          networkOutcome: 'AMBIGUOUS_DELIVERY',
          networkPhase: 'PROVIDER_RESPONSE',
          knownNotSent: false,
          ambiguous: true,
        };
      }

      return {
        ok: true,
        statusCode: response.statusCode,
        retryAfterSeconds: null,
        errorMessage: null,
        networkOutcome: 'ACCEPTED',
        networkPhase: 'PROVIDER_RESPONSE',
        knownNotSent: false,
        ambiguous: false,
      };
    } catch (error: unknown) {
      return this.classifyFailureOutcome(error, tracker);
    } finally {
      requestAgent.destroy();
    }
  }

  private classifyFailureOutcome(
    error: unknown,
    tracker: PushNetworkAttemptTracker,
  ): WebPushSendResult {
    const errObj =
      error && typeof error === 'object'
        ? (error as {
            statusCode?: unknown;
            headers?: Record<string, string | undefined>;
            message?: unknown;
            body?: unknown;
            code?: unknown;
          })
        : null;

    const statusCode =
      typeof errObj?.statusCode === 'number' ? errObj.statusCode : null;
    const retryAfterSeconds = this.extractRetryAfterSeconds(errObj?.headers);
    const rawDetail =
      (typeof errObj?.message === 'string' && errObj.message) ||
      (typeof errObj?.body === 'string' && errObj.body) ||
      'WebPush delivery failed';
    const sanitizedDetail =
      redactSensitiveString(rawDetail, 300) || 'WebPush delivery failed';

    // A. Provider HTTP status received (Node https never follows redirects)
    if (statusCode !== null) {
      if (statusCode >= 300 && statusCode < 400) {
        return {
          ok: false,
          statusCode,
          retryAfterSeconds: null,
          errorMessage: `Push provider returned redirect HTTP ${statusCode}; redirects are disabled`,
          networkOutcome: 'REDIRECT_REJECTED',
          networkPhase: 'REDIRECT_REJECTED',
          knownNotSent: true,
          ambiguous: false,
        };
      }

      if (statusCode === 404 || statusCode === 410) {
        return {
          ok: false,
          statusCode,
          retryAfterSeconds: null,
          errorMessage: sanitizedDetail,
          networkOutcome: 'EXPIRED_404_410',
          networkPhase: 'PROVIDER_RESPONSE',
          knownNotSent: false,
          ambiguous: false,
        };
      }

      if (statusCode === 401 || statusCode === 403) {
        return {
          ok: false,
          statusCode,
          retryAfterSeconds: null,
          errorMessage: sanitizedDetail,
          networkOutcome: 'VAPID_AUTH_ERROR',
          networkPhase: 'PROVIDER_RESPONSE',
          knownNotSent: false,
          ambiguous: false,
        };
      }

      if (statusCode === 400 || statusCode === 413) {
        return {
          ok: false,
          statusCode,
          retryAfterSeconds: null,
          errorMessage: sanitizedDetail,
          networkOutcome: 'PERMANENT_CLIENT_ERROR',
          networkPhase: 'PROVIDER_RESPONSE',
          knownNotSent: false,
          ambiguous: false,
        };
      }

      // Per Owner-approved H1 design: 429 and explicit 503 Service Unavailable may RETRY;
      // 500, 502, 504 (and any other 5xx) cannot prove non-delivery and MUST become AMBIGUOUS_DELIVERY.
      if (statusCode === 429 || statusCode === 503) {
        return {
          ok: false,
          statusCode,
          retryAfterSeconds,
          errorMessage: sanitizedDetail,
          networkOutcome: 'PROVIDER_RETRYABLE',
          networkPhase: 'PROVIDER_RESPONSE',
          knownNotSent: false,
          ambiguous: false,
        };
      }

      if (statusCode >= 500) {
        return {
          ok: false,
          statusCode,
          retryAfterSeconds: null,
          errorMessage: `[AMBIGUOUS_DELIVERY] Provider returned HTTP ${statusCode}; delivery outcome uncertain`,
          networkOutcome: 'AMBIGUOUS_DELIVERY',
          networkPhase: 'PROVIDER_RESPONSE',
          knownNotSent: false,
          ambiguous: true,
        };
      }

      return {
        ok: false,
        statusCode,
        retryAfterSeconds: null,
        errorMessage: sanitizedDetail,
        networkOutcome: 'PERMANENT_CLIENT_ERROR',
        networkPhase: 'PROVIDER_RESPONSE',
        knownNotSent: false,
        ambiguous: false,
      };
    }

    // B. No HTTP response status: inspect real socket/TLS/DNS transmission boundaries.
    // SSRF DNS block: permanent reject before TCP connect
    if (tracker.ssrfBlocked) {
      return {
        ok: false,
        statusCode: null,
        retryAfterSeconds: null,
        errorMessage: 'Blocked push endpoint DNS resolution to restricted IP',
        networkOutcome: 'SSRF_BLOCKED',
        networkPhase: 'SSRF_BLOCKED',
        knownNotSent: true,
        ambiguous: false,
      };
    }

    // Proven pre-transmission failure requires active agent telemetry AND zero HTTP write / TLS completion / response.
    const provenPreTransmission =
      tracker.agentInvoked &&
      !tracker.httpWriteMayHaveStarted &&
      !tracker.tlsHandshakeCompleted &&
      !tracker.responseStarted;

    if (provenPreTransmission) {
      if (
        tracker.phase === 'DNS_FAILED' ||
        (tracker.dnsLookupStarted && !tracker.dnsLookupSucceeded)
      ) {
        return {
          ok: false,
          statusCode: null,
          retryAfterSeconds: null,
          errorMessage: sanitizedDetail,
          networkOutcome: 'KNOWN_NOT_SENT_RETRYABLE',
          networkPhase: 'DNS_FAILED',
          knownNotSent: true,
          ambiguous: false,
        };
      }

      if (
        tracker.phase === 'TCP_CONNECT_FAILED' ||
        (tracker.tcpConnectAttempted && !tracker.tcpConnected)
      ) {
        return {
          ok: false,
          statusCode: null,
          retryAfterSeconds: null,
          errorMessage: sanitizedDetail,
          networkOutcome: 'KNOWN_NOT_SENT_RETRYABLE',
          networkPhase: 'TCP_CONNECT_FAILED',
          knownNotSent: true,
          ambiguous: false,
        };
      }

      if (tracker.tcpConnected && !tracker.tlsHandshakeCompleted) {
        if (tracker.phase === 'TLS_CERT_ERROR') {
          return {
            ok: false,
            statusCode: null,
            retryAfterSeconds: null,
            errorMessage: sanitizedDetail,
            networkOutcome: 'KNOWN_NOT_SENT_TLS_CERT',
            networkPhase: 'TLS_CERT_ERROR',
            knownNotSent: true,
            ambiguous: false,
          };
        }
        return {
          ok: false,
          statusCode: null,
          retryAfterSeconds: null,
          errorMessage: sanitizedDetail,
          networkOutcome: 'KNOWN_NOT_SENT_RETRYABLE',
          networkPhase: 'TLS_HANDSHAKE_FAILED',
          knownNotSent: true,
          ambiguous: false,
        };
      }
    }

    // Conservative boundary rule: if request transmission may have started or non-transmission
    // could not be positively proven, classify as AMBIGUOUS_DELIVERY (never auto-retry).
    return {
      ok: false,
      statusCode: null,
      retryAfterSeconds: null,
      errorMessage: `[AMBIGUOUS_DELIVERY] Network failure after or near request transmission boundary (${sanitizedDetail})`,
      networkOutcome: 'AMBIGUOUS_DELIVERY',
      networkPhase: tracker.httpWriteMayHaveStarted
        ? 'HTTP_TRANSMISSION_STARTED'
        : 'UNPROVEN_FAILURE',
      knownNotSent: false,
      ambiguous: true,
    };
  }

  private extractRetryAfterSeconds(
    headers?: Record<string, string | undefined>,
  ): number | null {
    const rawRetryAfter = headers?.['retry-after'];
    if (!rawRetryAfter) {
      return null;
    }
    const parsedSec = parseInt(rawRetryAfter, 10);
    if (!Number.isNaN(parsedSec) && parsedSec > 0) {
      return parsedSec;
    }
    const date = new Date(rawRetryAfter);
    if (!Number.isNaN(date.getTime())) {
      const diffSeconds = Math.ceil((date.getTime() - Date.now()) / 1000);
      if (diffSeconds > 0) {
        return diffSeconds;
      }
    }
    return null;
  }
}
