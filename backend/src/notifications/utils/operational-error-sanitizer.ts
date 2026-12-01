export type OperationalErrorCategory =
  | 'DATABASE_ERROR'
  | 'NETWORK_ERROR'
  | 'CONFIGURATION_ERROR'
  | 'AUTHENTICATION_ERROR'
  | 'PROVIDER_ERROR'
  | 'VALIDATION_ERROR'
  | 'WORKER_ERROR'
  | 'SHUTDOWN'
  | 'UNKNOWN_ERROR';

export interface SanitizedErrorResult {
  category: OperationalErrorCategory;
  code: string;
  redactedSummary: string;
}

const SENSITIVE_KEY_PATTERN =
  /(payload|endpoint|p256dh|auth|token|cookie|secret|password|vapid|email|phone|customer|rawerror|stack)/i;

const SECRET_ASSIGNMENT_PATTERN =
  /\b(password|pass|secret|token|cookie|authorization|p256dh|auth|vapid[_a-z]*|api[_-]?key)\s*[:=]\s*[^\s,;]+/gi;

const URL_PATTERN = /https?:\/\/[^\s"'<>)]+/gi;
const EMAIL_PATTERN = /\b[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}\b/g;
const BEARER_PATTERN = /\bBearer\s+[A-Za-z0-9\-._~+/]+=*/gi;
const LONG_TOKEN_PATTERN = /\b[A-Za-z0-9_-]{32,}\b/g;
const UUID_EXACT_PATTERN =
  /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

/**
 * Removes URLs, emails, Bearer/secret assignments, long key-like strings, and stack traces.
 */
export function redactSensitiveString(
  rawInput: unknown,
  maxLength = 160,
): string {
  if (rawInput === null || rawInput === undefined) {
    return '';
  }

  let text =
    rawInput instanceof Error
      ? rawInput.message || rawInput.name
      : typeof rawInput === 'string'
        ? rawInput
        : typeof rawInput === 'number' ||
            typeof rawInput === 'boolean' ||
            typeof rawInput === 'bigint'
          ? String(rawInput)
          : '[non-string-error]';

  // Drop stack trace frames
  const stackStart = text.indexOf('\n    at ');
  if (stackStart !== -1) {
    text = text.slice(0, stackStart);
  }
  text = text.replace(/\s+/g, ' ').trim();

  text = text
    .replace(URL_PATTERN, '[redacted-url]')
    .replace(EMAIL_PATTERN, '[redacted-email]')
    .replace(BEARER_PATTERN, 'Bearer [redacted-secret]')
    .replace(SECRET_ASSIGNMENT_PATTERN, '$1=[redacted-secret]')
    .replace(LONG_TOKEN_PATTERN, (match) =>
      UUID_EXACT_PATTERN.test(match) ? match : '[redacted-token]',
    );

  if (text.length > maxLength) {
    return text.slice(0, maxLength);
  }
  return text;
}

/**
 * Classifies an arbitrary exception or failure signal into a stable safe operational category and code
 * without returning raw exception strings or sensitive details.
 */
export function classifyOperationalError(
  error: unknown,
  fallbackCategory: OperationalErrorCategory = 'UNKNOWN_ERROR',
): SanitizedErrorResult {
  const errObj =
    error && typeof error === 'object'
      ? (error as {
          code?: unknown;
          statusCode?: unknown;
          status?: unknown;
          name?: unknown;
          message?: unknown;
        })
      : null;

  const rawCode = typeof errObj?.code === 'string' ? errObj.code.trim() : '';
  const statusCode =
    typeof errObj?.statusCode === 'number'
      ? errObj.statusCode
      : typeof errObj?.status === 'number'
        ? errObj.status
        : null;
  const errName = typeof errObj?.name === 'string' ? errObj.name : '';
  const rawMessage =
    error instanceof Error
      ? error.message
      : typeof error === 'string'
        ? error
        : typeof errObj?.message === 'string'
          ? errObj.message
          : '';
  const upperMsg = rawMessage.toUpperCase();

  // 1. Prisma / PostgreSQL / Database failures
  if (
    /^P\d{4}$/.test(rawCode) ||
    errName.includes('Prisma') ||
    /PRISMA|POSTGRES|CONNECTION TERMINATED|ECONNRESET.*5432|ADVISORY_LOCK|DEADLOCK|SERIALIZATION/i.test(
      rawMessage,
    ) ||
    /\bP1\d{3}\b|\bP2\d{3}\b/.test(upperMsg)
  ) {
    const prismaMatch = /\b(P\d{4})\b/.exec(upperMsg);
    const code = /^P\d{4}$/.test(rawCode)
      ? `PRISMA_${rawCode}`
      : prismaMatch
        ? `PRISMA_${prismaMatch[1]}`
        : 'DB_QUERY_FAILED';
    return {
      category: 'DATABASE_ERROR',
      code,
      redactedSummary: 'Database operation failed',
    };
  }

  // 2. Shutdown / Cancellation
  if (
    errName === 'AbortError' ||
    /SHUTDOWN|ABORTED|CLOSING/i.test(rawMessage)
  ) {
    return {
      category: 'SHUTDOWN',
      code: 'WORKER_SHUTDOWN',
      redactedSummary: 'Operation interrupted by shutdown',
    };
  }

  // 3. Configuration errors (VAPID, missing env, SMTP config)
  if (
    /VAPID|NOT CONFIGURED|MISSING CONFIGURATION|MISSING_CONFIG/i.test(
      rawMessage,
    )
  ) {
    return {
      category: 'CONFIGURATION_ERROR',
      code: 'CONFIG_MISSING_OR_INVALID',
      redactedSummary: 'Required notification configuration missing or invalid',
    };
  }

  // 4. Authentication errors (401/403 or auth guard rejection)
  if (
    statusCode === 401 ||
    statusCode === 403 ||
    /UNAUTHORIZED|FORBIDDEN|AUTH ERROR|INVALID SIGNATURE/i.test(rawMessage)
  ) {
    return {
      category: 'AUTHENTICATION_ERROR',
      code: statusCode ? `HTTP_${statusCode}` : 'AUTH_REJECTED',
      redactedSummary: 'Authentication or authorization rejected',
    };
  }

  // 5. Network / Socket failures
  if (
    [
      'ENOTFOUND',
      'EAI_AGAIN',
      'ENODATA',
      'ECONNREFUSED',
      'EHOSTUNREACH',
      'ENETUNREACH',
      'ETIMEDOUT',
      'ESOCKETTIMEDOUT',
      'ECONNRESET',
      'EPIPE',
    ].includes(rawCode) ||
    /TIMEOUT|TIMED OUT|SOCKET|TLS|CERTIFICATE|ENOTFOUND|ECONNREFUSED/i.test(
      rawMessage,
    )
  ) {
    return {
      category: 'NETWORK_ERROR',
      code: rawCode ? `NET_${rawCode}` : 'NET_TRANSPORT_ERROR',
      redactedSummary: 'Network transport error during external request',
    };
  }

  // 6. Push / external provider HTTP failures
  if (
    (statusCode !== null && statusCode >= 400) ||
    /PUSH PROVIDER|WEB ?PUSH|SUBSCRIPTION EXPIRED|GONE|429/i.test(rawMessage)
  ) {
    return {
      category: 'PROVIDER_ERROR',
      code: statusCode ? `PROVIDER_HTTP_${statusCode}` : 'PROVIDER_FAILED',
      redactedSummary: 'Push provider rejected or failed request',
    };
  }

  // 7. Validation errors (bad payload, unsupported eventType, SSRF endpoint rejection)
  if (
    errName === 'BadRequestException' ||
    errName === 'ValidationError' ||
    /UNKNOWN OR UNSUPPORTED|INVALID|VALIDATION|SSRF|BLOCKED/i.test(rawMessage)
  ) {
    return {
      category: 'VALIDATION_ERROR',
      code: 'INVALID_EVENT_OR_INPUT',
      redactedSummary: 'Event or input validation failed',
    };
  }

  // 8. Worker internal error fallback when explicit
  if (fallbackCategory === 'WORKER_ERROR') {
    return {
      category: 'WORKER_ERROR',
      code: 'WORKER_EXECUTION_FAILED',
      redactedSummary: 'Worker execution encountered an error',
    };
  }

  return {
    category: fallbackCategory,
    code:
      fallbackCategory === 'DATABASE_ERROR'
        ? 'DB_UNAVAILABLE'
        : 'UNCLASSIFIED_ERROR',
    redactedSummary: 'Operational error occurred',
  };
}

/**
 * Filters a metadata object to safe scalar counters/IDs and strips sensitive keys or values.
 */
export function sanitizeOperationalContext(
  context?: Record<string, unknown>,
): Record<string, string | number | boolean | null> {
  if (!context || typeof context !== 'object') {
    return {};
  }

  const safe: Record<string, string | number | boolean | null> = {};
  for (const [key, value] of Object.entries(context)) {
    if (SENSITIVE_KEY_PATTERN.test(key)) {
      continue;
    }
    if (
      value === null ||
      typeof value === 'boolean' ||
      typeof value === 'number'
    ) {
      safe[key] =
        typeof value === 'number' && !Number.isFinite(value) ? null : value;
    } else if (typeof value === 'string') {
      safe[key] = redactSensitiveString(value, 160);
    }
  }
  return safe;
}
