"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { fetchApi } from "../../../lib/api-client";
import { Alert } from "../../../components/ui/Alert";
import {
  getSafeLoginErrorMessage,
  getSafeLoginErrorDetail,
  GOOGLE_OAUTH_INITIATION_URL,
  LoginErrorDetail,
} from "./login-errors";

function GoogleIcon({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
    >
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
      />
    </svg>
  );
}

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [persistedErrorCode, setPersistedErrorCode] = React.useState<string | null>(
    () => searchParams.get("error")
  );
  const [customError, setCustomError] = React.useState<string | null>(null);
  const [isDismissed, setIsDismissed] = React.useState(false);
  const [isGoogleLoading, setIsGoogleLoading] = React.useState(false);

  const errorParam = searchParams.get("error");
  const [prevErrorParam, setPrevErrorParam] = React.useState(errorParam);
  if (errorParam && errorParam !== prevErrorParam) {
    setPrevErrorParam(errorParam);
    setPersistedErrorCode(errorParam);
    setIsDismissed(false);
  }

  // Clean query parameter from URL bar without discarding error notification state
  React.useEffect(() => {
    if (errorParam && typeof window !== "undefined" && window.history?.replaceState) {
      window.history.replaceState({}, "", "/admin/login");
    }
  }, [errorParam]);

  // Extract error detail from captured error code
  const errorDetail: LoginErrorDetail | null = !isDismissed
    ? getSafeLoginErrorDetail(persistedErrorCode)
    : null;

  // Legacy string mapping preserved for compatibility and test assertions
  const queryErrorMessage = getSafeLoginErrorMessage(persistedErrorCode);
  const displayedError = customError || (!isDismissed ? queryErrorMessage : "") || "";

  // Check if already logged in
  React.useEffect(() => {
    fetchApi("/api/auth/me")
      .then(() => router.push("/admin/business-settings"))
      .catch(() => {});
  }, [router]);

  const handleGoogleSignIn = () => {
    setCustomError(null);
    setIsDismissed(true);
    setIsGoogleLoading(true);
    // Direct top-level browser navigation to backend OAuth initiation endpoint
    window.location.href = GOOGLE_OAUTH_INITIATION_URL;
  };

  const handleDismissError = () => {
    setIsDismissed(true);
    setCustomError(null);
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#FAF5F7] px-4 py-12 sm:px-6 lg:px-8">
      <div className="w-full max-w-md bg-white p-8 md:p-12 rounded-[32px] border-0 shadow-none">
        <div className="text-center">
          <span className="text-xs font-bold uppercase tracking-wider text-muted">
            Admin Portal
          </span>
          <h2 className="text-3xl font-bold tracking-tight text-primary font-sans mt-1">
            VIP NAILS & SPA
          </h2>
          <p className="mt-2 text-sm text-muted">
            Sign in to manage bookings, services, and salon settings
          </p>
        </div>

        {(errorDetail || customError || displayedError) && (
          <div className="mt-6">
            <Alert
              type="error"
              title={errorDetail ? errorDetail.title : "Sign-In Alert"}
              message={
                errorDetail
                  ? errorDetail.description
                  : customError || displayedError
              }
              suggestion={errorDetail?.suggestion}
              onClose={handleDismissError}
              action={
                errorDetail?.actionType === "emergency" ? (
                  <Link
                    href="/admin/login/emergency"
                    className="inline-flex items-center text-xs font-bold text-red-900 underline hover:text-red-950 mt-1 focus:outline-none"
                  >
                    Go to Emergency Password Access →
                  </Link>
                ) : errorDetail?.actionType === "retry" ? (
                  <button
                    type="button"
                    onClick={handleGoogleSignIn}
                    className="inline-flex items-center text-xs font-bold text-red-900 underline hover:text-red-950 mt-1 cursor-pointer focus:outline-none"
                  >
                    Try signing in with Google again →
                  </button>
                ) : null
              }
            />
          </div>
        )}

        <div className="mt-8">
          <button
            type="button"
            onClick={handleGoogleSignIn}
            disabled={isGoogleLoading}
            aria-label="Sign in with Google"
            className="w-full inline-flex items-center justify-center font-bold px-6 py-3.5 rounded-full text-sm border border-[#E8DFE2] bg-white text-primary hover:bg-[#FAF5F7] active:scale-[0.98] transition-all focus:outline-none focus:ring-2 focus:ring-primary/20 disabled:opacity-50 disabled:pointer-events-none shadow-none cursor-pointer"
          >
            {isGoogleLoading ? (
              <span className="mr-3 inline-block h-4 w-4 animate-spin rounded-full border-2 border-primary border-t-transparent" />
            ) : (
              <GoogleIcon className="h-5 w-5 mr-3 shrink-0" />
            )}
            <span>
              {isGoogleLoading ? "Connecting to Google..." : "Sign in with Google"}
            </span>
          </button>
        </div>

        <div className="mt-8 pt-6 border-t border-[#E8DFE2]/60 text-center">
          <Link
            href="/admin/login/emergency"
            className="text-xs text-muted hover:text-primary transition-colors focus:outline-none focus:underline"
          >
            Emergency password access
          </Link>
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <React.Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#FAF5F7] px-4 py-12 sm:px-6 lg:px-8">
          <div className="w-full max-w-md bg-white p-8 md:p-12 rounded-[32px] border-0 shadow-none animate-pulse">
            <div className="h-8 bg-[#FAF5F7] rounded-full w-48 mx-auto mb-4" />
            <div className="h-4 bg-[#FAF5F7] rounded-full w-64 mx-auto" />
          </div>
        </div>
      }
    >
      <LoginForm />
    </React.Suspense>
  );
}
