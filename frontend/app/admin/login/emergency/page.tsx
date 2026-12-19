"use client";

import * as React from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { fetchApi } from "../../../../lib/api-client";
import { Alert } from "../../../../components/ui/Alert";
import { Button } from "../../../../components/ui/Button";
import { Input } from "../../../../components/ui/Input";
import { ArrowLeft } from "lucide-react";

function EmergencyLoginForm() {
  const router = useRouter();
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [error, setError] = React.useState("");
  const [isLoading, setIsLoading] = React.useState(false);

  // Check if already logged in
  React.useEffect(() => {
    fetchApi("/api/auth/me")
      .then(() => router.push("/admin/business-settings"))
      .catch(() => {});
  }, [router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setIsLoading(true);

    try {
      await fetchApi("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password }),
      });
      router.push("/admin/business-settings");
    } catch (err: unknown) {
      setError((err as Error).message || "Invalid credentials");
    } finally {
      setIsLoading(false);
    }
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
            Emergency Access
          </span>
          <h1 className="text-4xl sm:text-5xl font-bold tracking-tight text-black font-sans mt-2.5 sm:mt-3">
            VIP Nails &amp; Spa
          </h1>
          <p className="mt-3.5 sm:mt-4 text-base sm:text-lg text-black max-w-md mx-auto leading-relaxed">
            Emergency administrator sign-in using email and password
          </p>
        </div>

        {error && (
          <div className="mt-8 w-full max-w-md mx-auto text-left">
            <Alert type="error" message={error} />
          </div>
        )}

        <form className="mt-8 sm:mt-10 w-full max-w-md mx-auto text-left space-y-5" onSubmit={handleSubmit}>
          <div className="space-y-4">
            <div>
              <label htmlFor="email" className="text-xs sm:text-sm font-semibold uppercase tracking-wider text-black mb-1.5 block">
                Email Address
              </label>
              <Input
                id="email"
                name="email"
                type="email"
                autoComplete="email"
                required
                disabled={isLoading}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@example.com"
                className="min-h-13 px-4 text-base"
              />
            </div>

            <div>
              <label htmlFor="password" className="text-xs sm:text-sm font-semibold uppercase tracking-wider text-black mb-1.5 block">
                Password
              </label>
              <Input
                id="password"
                name="password"
                type="password"
                autoComplete="current-password"
                required
                disabled={isLoading}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="min-h-13 px-4 text-base"
              />
            </div>
          </div>

          <Button
            type="submit"
            variant="primary"
            size="lg"
            isLoading={isLoading}
            className="w-full min-h-13 text-base sm:text-lg"
          >
            Sign In with Password
          </Button>
        </form>

        <div className="mt-10 pt-8 border-t border-black/10 w-full max-w-md mx-auto text-center">
          <Link
            href="/admin/login"
            className="inline-flex items-center gap-2 text-sm sm:text-base text-black hover:underline transition-colors focus:outline-none font-medium"
          >
            <ArrowLeft className="h-4 w-4 inline" />
            <span>Return to Google Sign-In</span>
          </Link>
        </div>
      </main>
    </div>
  );
}

export default function EmergencyLoginPage() {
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
            <div className="h-12 bg-neutral-100 rounded-lg w-full max-w-md mb-4" />
            <div className="h-12 bg-neutral-100 rounded-lg w-full max-w-md mb-6" />
            <div className="h-14 bg-neutral-100 rounded-lg w-full max-w-md mb-8" />
            <div className="h-4 bg-neutral-100 rounded-md w-44" />
          </div>
        </div>
      }
    >
      <EmergencyLoginForm />
    </React.Suspense>
  );
}
