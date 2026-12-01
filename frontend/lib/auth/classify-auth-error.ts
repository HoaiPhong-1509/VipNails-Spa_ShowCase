export type AuthCheckOutcome = 'unauthorized' | 'transient';

/**
 * Classifies an error from `/api/auth/me`:
 * - Only HTTP 401 / 403 indicate an invalid or revoked session.
 * - HTTP 429, 5xx, and network errors are transient and must not force a logout redirect.
 */
export function classifyAuthCheckError(err: unknown): AuthCheckOutcome {
  if (
    typeof err === 'object' &&
    err !== null &&
    'status' in err &&
    typeof (err as { status: unknown }).status === 'number'
  ) {
    const status = (err as { status: number }).status;
    if (status === 401 || status === 403) {
      return 'unauthorized';
    }
  }
  return 'transient';
}

