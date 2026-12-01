"use client";

import * as React from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { fetchApi } from "../../../lib/api-client";
import { Alert } from "../../../components/ui/Alert";
import { ArrowRight, RotateCcw } from "lucide-react";
import {
  getSafeLoginErrorMessage,
  getSafeLoginErrorDetail,
  GOOGLE_OAUTH_INITIATION_URL,
  LoginErrorDetail,
} from "./login-errors";

function GoogleLogo({ className = "w-5 h-5 shrink-0" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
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
    <div className="relative flex min-h-screen flex-col items-center justify-center bg-white px-4 py-16 sm:px-6 lg:px-8">
      {/* Brand Logo in Top-Left Corner (Pure decorative visual, no link) */}
      <header className="absolute top-6 left-6 sm:top-8 sm:left-10 z-20 select-none">
        <Image
          src="/logo.png"
          alt="VIP Nails & Spa"
          width={128}
          height={128}
          className="h-24 w-24 sm:h-32 sm:w-32 object-contain drop-shadow-xs"
          priority
        />
      </header>

      {/* Main Centered Content (No card container, directly on white canvas, reduced rounded corners, pure black text) */}
      <main className="w-full max-w-lg sm:max-w-xl mx-auto flex flex-col items-center text-center">
        <div className="w-full">
          <span className="text-xs sm:text-sm font-semibold uppercase tracking-widest text-black">
            Admin Portal
          </span>
          <h1 className="text-4xl sm:text-5xl font-bold tracking-tight text-black font-sans mt-2.5 sm:mt-3">
            VIP Nails &amp; Spa
          </h1>
          <p className="mt-3.5 sm:mt-4 text-base sm:text-lg text-black max-w-md mx-auto leading-relaxed">
            Sign in to manage bookings, services, and salon settings
          </p>
        </div>

        {(errorDetail || customError || displayedError) && (
          <div className="mt-8 w-full text-left">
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
                    className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold text-red-900 underline hover:text-red-950 mt-1.5 focus:outline-none"
                  >
                    <span>Go to Emergency Password Access</span>
                    <ArrowRight className="h-3.5 w-3.5 inline" />
                  </Link>
                ) : errorDetail?.actionType === "retry" ? (
                  <button
                    type="button"
                    onClick={handleGoogleSignIn}
                    className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold text-red-900 underline hover:text-red-950 mt-1.5 cursor-pointer focus:outline-none"
                  >
                    <span>Try signing in with Google again</span>
                    <RotateCcw className="h-3.5 w-3.5 inline" />
                  </button>
                ) : null
              }
            />
          </div>
        )}

        <div className="mt-10 sm:mt-12 w-full max-w-md mx-auto">
          <button
            type="button"
            onClick={handleGoogleSignIn}
            disabled={isGoogleLoading}
            aria-label="Sign in with Google"
            className="w-full inline-flex items-center justify-center font-medium px-6 py-3.5 rounded-lg text-base sm:text-lg border border-black/20 bg-white text-black hover:bg-neutral-50 hover:border-black/50 active:scale-[0.99] transition-all focus:outline-none focus:ring-2 focus:ring-black/20 disabled:opacity-50 disabled:pointer-events-none shadow-xs cursor-pointer"
          >
            {isGoogleLoading ? (
              <span className="mr-3 inline-block h-5 w-5 animate-spin rounded-full border-2 border-black border-t-transparent" />
            ) : (
              <GoogleLogo className="w-5 h-5 sm:w-6 sm:h-6 mr-3 shrink-0" />
            )}
            <span>
              {isGoogleLoading ? "Connecting to Google..." : "Sign in with Google"}
            </span>
          </button>
        </div>

        <div className="mt-10 pt-8 border-t border-black/10 w-full max-w-md mx-auto text-center">
          <Link
            href="/admin/login/emergency"
            className="text-sm sm:text-base text-black hover:underline transition-colors focus:outline-none font-medium"
          >
            Emergency password access
          </Link>
        </div>
      </main>
    </div>
  );
}

export default function LoginPage() {
  return (
    <React.Suspense
      fallback={
        <div className="relative flex min-h-screen flex-col items-center justify-center bg-white px-4 py-16 sm:px-6 lg:px-8">
          <div className="absolute top-6 left-6 sm:top-8 sm:left-10 z-20">
            <div className="h-24 w-24 sm:h-32 sm:w-32 bg-neutral-100 rounded-lg animate-pulse" />
          </div>
          <div className="w-full max-w-lg sm:max-w-xl mx-auto flex flex-col items-center text-center animate-pulse">
            <div className="h-4 bg-neutral-100 rounded-md w-28 mb-3" />
            <div className="h-10 bg-neutral-100 rounded-md w-72 mb-4" />
            <div className="h-5 bg-neutral-100 rounded-md w-96 max-w-full mb-12" />
            <div className="h-14 bg-neutral-100 rounded-lg w-full max-w-md mb-8" />
            <div className="h-4 bg-neutral-100 rounded-md w-40" />
          </div>
        </div>
      }
    >
      <LoginForm />
    </React.Suspense>
  );
}
