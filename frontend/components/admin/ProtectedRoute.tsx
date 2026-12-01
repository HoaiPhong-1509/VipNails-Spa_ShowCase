"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { RefreshCw } from "lucide-react";
import { fetchApi } from "../../lib/api-client";
import {
  createAuthCheckRunner,
  type AuthCheckRunner,
  type AuthCheckState,
} from "../../lib/auth/auth-check-runner";
import { classifyAuthCheckError } from "../../lib/auth/classify-auth-error";
import { Button } from "../ui/Button";

const AuthenticatedAdminContext = React.createContext<string | null>(null);

export function useAuthenticatedAdminId(): string | null {
  return React.useContext(AuthenticatedAdminContext);
}

export function extractAuthenticatedAdminId(payload: unknown): string | null {
  if (!payload || typeof payload !== "object") return null;
  const user = (payload as { user?: unknown }).user;
  if (!user || typeof user !== "object") return null;
  const id = (user as { id?: unknown }).id;
  return typeof id === "string" && id.trim().length > 0 ? id.trim() : null;
}

export const ProtectedRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const router = useRouter();
  const [status, setStatus] = React.useState<AuthCheckState>("checking");
  const [adminUserId, setAdminUserId] = React.useState<string | null>(null);
  const runnerRef = React.useRef<AuthCheckRunner | null>(null);

  React.useEffect(() => {
    const runner = createAuthCheckRunner({
      check: async () => {
        const me = await fetchApi<unknown>("/api/auth/me");
        if (!extractAuthenticatedAdminId(me)) {
          throw Object.assign(new Error("Missing authenticated user identity"), {
            status: 401,
          });
        }
        return me;
      },
      classify: classifyAuthCheckError,
      onAuthenticated: (me) => {
        setAdminUserId(extractAuthenticatedAdminId(me));
      },
      onState: (next) => {
        if (next !== "authenticated") {
          setAdminUserId(null);
        }
        setStatus(next);
      },
      onUnauthorized: () => router.push("/admin/login"),
    });
    runnerRef.current = runner;
    runner.start();

    return () => {
      runnerRef.current = null;
      runner.cancel();
    };
  }, [router]);

  const handleRetry = React.useCallback(() => {
    runnerRef.current?.retry();
  }, []);

  if (status === "authenticated" && adminUserId) {
    return (
      <AuthenticatedAdminContext.Provider value={adminUserId}>
        <React.Fragment key={adminUserId}>{children}</React.Fragment>
      </AuthenticatedAdminContext.Provider>
    );
  }

  if (status === "unauthorized") {
    return null;
  }

  if (status === "unavailable") {
    return (
      <div
        role="alert"
        className="flex min-h-screen flex-col items-center justify-center gap-4 bg-background px-4 text-center"
      >
        <RefreshCw className="h-8 w-8 text-primary" aria-hidden="true" />
        <div className="space-y-1">
          <h1 className="text-lg font-semibold text-foreground">
            Unable to verify your session
          </h1>
          <p className="max-w-sm text-sm text-muted">
            The server is temporarily unavailable. You have not been signed out.
          </p>
        </div>
        <Button type="button" variant="secondary" onClick={handleRetry}>
          Retry
        </Button>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-background">
      <span className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
      <p className="text-sm text-muted">Verifying session...</p>
    </div>
  );
};
