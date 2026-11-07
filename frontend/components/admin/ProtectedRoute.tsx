"use client";

import * as React from "react";
import { useRouter, usePathname } from "next/navigation";
import { fetchApi } from "../../lib/api-client";

export const ProtectedRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const router = useRouter();
  const pathname = usePathname();
  const [isAuthenticated, setIsAuthenticated] = React.useState<boolean | null>(null);

  React.useEffect(() => {
    let mounted = true;
    const checkAuth = async () => {
      try {
        await fetchApi("/api/auth/me");
        if (mounted) setIsAuthenticated(true);
      } catch {
        if (mounted) {
          setIsAuthenticated(false);
          router.push("/admin/login");
        }
      }
    };
    checkAuth();
    return () => { mounted = false; };
  }, [pathname, router]);

  if (isAuthenticated === null) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <span className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
      </div>
    );
  }

  if (!isAuthenticated) return null;

  return <>{children}</>;
};
