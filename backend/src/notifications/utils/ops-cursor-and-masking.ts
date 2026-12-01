import { BadRequestException } from '@nestjs/common';
import { PushDeliveryStatus } from '@prisma/client';
import {
  classifyOperationalError,
  redactSensitiveString,
} from './operational-error-sanitizer';

export interface KeysetCursor {
  cursorDate: Date;
  cursorId: string;
}

/**
 * Encodes a createdAt + UUID id pair into a base64url keyset cursor.
 */
export function encodeOpsCursor(createdAt: Date, id: string): string {
  return Buffer.from(
    JSON.stringify({
      createdAt: createdAt.toISOString(),
      id,
    }),
    'utf8',
  ).toString('base64url');
}

/**
 * Decodes and validates a base64url keyset cursor string.
 */
export function decodeOpsCursor(cursorStr: string): KeysetCursor {
  try {
    if (!cursorStr || cursorStr.length > 512) {
      throw new Error('Cursor missing or exceeds max length');
    }
    const json = Buffer.from(cursorStr, 'base64url').toString('utf8');
    const parsed = JSON.parse(json) as { createdAt?: unknown; id?: unknown };
    if (
      !parsed ||
      typeof parsed.createdAt !== 'string' ||
      typeof parsed.id !== 'string'
    ) {
      throw new Error('Invalid cursor payload');
    }
    const cursorDate = new Date(parsed.createdAt);
    if (Number.isNaN(cursorDate.getTime())) {
      throw new Error('Invalid cursor timestamp');
    }
    return { cursorDate, cursorId: parsed.id };
  } catch {
    throw new BadRequestException('Invalid cursor format');
  }
}

/**
 * Masks a Web Push subscription endpoint to hostname + trailing 6 characters only.
 * Never returns the full URL path or push token.
 */
export function maskPushEndpoint(rawEndpoint: string | null | undefined): {
  endpointHost: string | null;
  endpointSuffix: string | null;
} {
  if (!rawEndpoint || typeof rawEndpoint !== 'string') {
    return { endpointHost: null, endpointSuffix: null };
  }

  try {
    const parsed = new URL(rawEndpoint);
    const trimmedPath = parsed.pathname.replace(/\/+$/, '');
    const lastSegment = trimmedPath.split('/').pop() || '';
    const suffix =
      lastSegment.length >= 6
        ? `...${lastSegment.slice(-6)}`
        : lastSegment.length > 0
          ? '...masked'
          : 'masked';
    return {
      endpointHost: parsed.hostname || null,
      endpointSuffix: suffix,
    };
  } catch {
    return {
      endpointHost: null,
      endpointSuffix: '...masked',
    };
  }
}

export type DeliveryFailureClassification =
  | 'NONE'
  | 'FAILED'
  | 'AMBIGUOUS_DELIVERY';

export interface SanitizedDeliveryErrorInfo {
  isAmbiguous: boolean;
  isAcknowledged: boolean;
  failureClassification: DeliveryFailureClassification;
  errorCategory: string | null;
  sanitizedError: string | null;
}

/**
 * Sanitizes PushDelivery errors without exposing URLs, tokens, emails, keys, or raw exceptions,
 * while strictly distinguishing standard FAILED records from [AMBIGUOUS_DELIVERY] per H1.
 */
export function sanitizeDeliveryOperationalError(
  status: PushDeliveryStatus,
  responseStatusCode: number | null,
  rawError: string | null | undefined,
): SanitizedDeliveryErrorInfo {
  const trimmed = typeof rawError === 'string' ? rawError.trim() : '';
  const isAmbiguous =
    status === PushDeliveryStatus.FAILED &&
    trimmed.startsWith('[AMBIGUOUS_DELIVERY]');
  const isAcknowledged =
    isAmbiguous && trimmed.startsWith('[AMBIGUOUS_DELIVERY][ACKNOWLEDGED]');

  const failureClassification: DeliveryFailureClassification =
    status === PushDeliveryStatus.FAILED
      ? isAmbiguous
        ? 'AMBIGUOUS_DELIVERY'
        : 'FAILED'
      : 'NONE';

  if (!trimmed && responseStatusCode === null) {
    return {
      isAmbiguous,
      isAcknowledged,
      failureClassification,
      errorCategory: isAmbiguous ? 'AMBIGUOUS_DELIVERY' : null,
      sanitizedError: null,
    };
  }

  let errorCategory: string;
  if (isAcknowledged) {
    errorCategory = 'AMBIGUOUS_ACKNOWLEDGED';
  } else if (isAmbiguous) {
    errorCategory = 'AMBIGUOUS_DELIVERY';
  } else if (responseStatusCode === 401) {
    errorCategory = 'VAPID_AUTH_401';
  } else if (responseStatusCode === 403) {
    errorCategory = 'VAPID_AUTH_403';
  } else if (responseStatusCode === 404) {
    errorCategory = 'SUBSCRIPTION_GONE_404';
  } else if (responseStatusCode === 410) {
    errorCategory = 'SUBSCRIPTION_GONE_410';
  } else if (responseStatusCode === 429) {
    errorCategory = 'PROVIDER_RATE_LIMIT_429';
  } else if (responseStatusCode === 413) {
    errorCategory = 'PAYLOAD_TOO_LARGE_413';
  } else if (responseStatusCode === 503) {
    errorCategory = 'PROVIDER_503';
  } else if (
    responseStatusCode === 500 ||
    responseStatusCode === 502 ||
    responseStatusCode === 504
  ) {
    errorCategory = 'PROVIDER_5XX';
  } else {
    errorCategory = classifyOperationalError(
      { statusCode: responseStatusCode, message: trimmed },
      'PROVIDER_ERROR',
    ).category;
  }

  const cleanText = trimmed ? redactSensitiveString(trimmed, 160) : '';
  return {
    isAmbiguous,
    isAcknowledged,
    failureClassification,
    errorCategory,
    sanitizedError: cleanText || errorCategory,
  };
}

/**
 * Sanitizes NotificationOutbox errors without exposing payload data, emails, URLs, or stack traces.
 */
export function sanitizeOutboxOperationalError(
  rawError: string | null | undefined,
): {
  errorCategory: string | null;
  sanitizedError: string | null;
} {
  const trimmed = typeof rawError === 'string' ? rawError.trim() : '';
  if (!trimmed) {
    return { errorCategory: null, sanitizedError: null };
  }

  const classified = classifyOperationalError(trimmed, 'WORKER_ERROR');
  const redacted = redactSensitiveString(trimmed, 160);
  return {
    errorCategory: classified.category,
    sanitizedError: redacted || classified.redactedSummary,
  };
}
