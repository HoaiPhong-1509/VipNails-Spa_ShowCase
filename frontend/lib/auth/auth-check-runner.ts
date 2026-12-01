import type { AuthCheckOutcome } from "./classify-auth-error";

export type AuthCheckState =
  | "checking"
  | "authenticated"
  | "unauthorized"
  | "unavailable";

export const DEFAULT_AUTH_RETRY_DELAYS_MS = [2000, 4000] as const;

export interface AuthCheckRunnerDeps {
  check: () => Promise<unknown>;
  classify: (error: unknown) => AuthCheckOutcome;
  onState: (state: AuthCheckState) => void;
  onAuthenticated?: (payload: unknown) => void;
  onUnauthorized: () => void;
  retryDelaysMs?: readonly number[];
  setTimeoutFn?: (callback: () => void, delayMs: number) => unknown;
  clearTimeoutFn?: (handle: unknown) => void;
}

export interface AuthCheckRunner {
  start: () => void;
  retry: () => void;
  cancel: () => void;
}

/**
 * Bounded session verification used by ProtectedRoute.
 *
 * - 401/403 -> "unauthorized" and a single redirect callback.
 * - 429/5xx/network -> retry after the configured delays.
 * - Retries exhausted -> "unavailable" (never a login redirect).
 * - cancel() clears pending timers and suppresses late state updates.
 */
export function createAuthCheckRunner(
  deps: AuthCheckRunnerDeps,
): AuthCheckRunner {
  const retryDelays = deps.retryDelaysMs ?? DEFAULT_AUTH_RETRY_DELAYS_MS;
  const schedule =
    deps.setTimeoutFn ?? ((cb: () => void, ms: number) => setTimeout(cb, ms));
  const unschedule =
    deps.clearTimeoutFn ??
    ((handle: unknown) =>
      clearTimeout(handle as ReturnType<typeof setTimeout>));

  let cancelled = false;
  let inFlight = false;
  let attempt = 0;
  let retryTimer: unknown = null;

  const clearRetryTimer = () => {
    if (retryTimer !== null) {
      unschedule(retryTimer);
      retryTimer = null;
    }
  };

  const run = async (): Promise<void> => {
    if (cancelled || inFlight) return;
    inFlight = true;
    deps.onState("checking");

    try {
      const payload = await deps.check();
      if (cancelled) return;
      attempt = 0;
      deps.onAuthenticated?.(payload);
      deps.onState("authenticated");
    } catch (err) {
      if (cancelled) return;

      if (deps.classify(err) === "unauthorized") {
        deps.onState("unauthorized");
        deps.onUnauthorized();
        return;
      }

      if (attempt < retryDelays.length) {
        const delay = retryDelays[attempt];
        attempt += 1;
        retryTimer = schedule(() => {
          retryTimer = null;
          void run();
        }, delay);
        return;
      }

      deps.onState("unavailable");
    } finally {
      inFlight = false;
    }
  };

  return {
    start: () => {
      if (cancelled) return;
      attempt = 0;
      void run();
    },
    retry: () => {
      if (cancelled) return;
      clearRetryTimer();
      attempt = 0;
      void run();
    },
    cancel: () => {
      cancelled = true;
      clearRetryTimer();
    },
  };
}
