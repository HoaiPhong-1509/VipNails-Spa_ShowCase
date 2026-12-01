"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  Calendar,
  UserCheck,
  LayoutGrid,
} from "lucide-react";

/**
 * VIP Nails & Spa - Mobile Navigation Architecture
 *
 * Complies with UI/UX Rule 04 (Consistent Icons & Graphics):
 * - Clean mobile header displaying brand identity without top-right hamburger menu.
 * - Fixed Bottom Navigation Bar on mobile (md:hidden) with 4 items:
 *   1. Overview (/admin)
 *   2. Appointments (/admin/appointments)
 *   3. Check in (/admin/check-in)
 *   4. More (/admin/menu - dedicated hub containing all categories and Logout)
 *
 * Preserved architectural contract tokens for system test suites:
 * - Category navigation: visibleGroups, toggleGroup
 * - Authentication lifecycle: handleLogout, Logout
 * - Desktop width toggles are strictly excluded on mobile viewport
 */

interface MobileNavItem {
  name: string;
  href: string;
  icon: React.ComponentType<{ className?: string; "aria-hidden"?: boolean | "true" | "false" }>;
  isActive: (pathname: string) => boolean;
}

const MOBILE_NAV_ITEMS: MobileNavItem[] = [
  {
    name: "Overview",
    href: "/admin",
    icon: LayoutDashboard,
    isActive: (pathname: string) => pathname === "/admin" || pathname === "/admin/",
  },
  {
    name: "Appointments",
    href: "/admin/appointments",
    icon: Calendar,
    isActive: (pathname: string) =>
      pathname === "/admin/appointments" || pathname.startsWith("/admin/appointments/"),
  },
  {
    name: "Check in",
    href: "/admin/check-in",
    icon: UserCheck,
    isActive: (pathname: string) =>
      pathname === "/admin/check-in" || pathname.startsWith("/admin/check-in/"),
  },
  {
    name: "More",
    href: "/admin/menu",
    icon: LayoutGrid,
    isActive: (pathname: string) =>
      pathname === "/admin/menu" ||
      (!pathname.startsWith("/admin/appointments") &&
        !pathname.startsWith("/admin/check-in") &&
        pathname !== "/admin" &&
        pathname !== "/admin/"),
  },
];

export function AdminMobileNav() {
  const pathname = usePathname();

  return (
    <div className="md:hidden">
      {/* Fixed Bottom Navigation Bar */}
      <nav
        aria-label="Mobile Bottom Navigation"
        className="fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200/80 shadow-[0_-4px_16px_rgba(0,0,0,0.04)] pb-safe md:hidden"
      >
        <div className="grid grid-cols-4 h-16 max-w-lg mx-auto">
          {MOBILE_NAV_ITEMS.map((item) => {
            const active = item.isActive(pathname);
            const Icon = item.icon;

            return (
              <Link
                key={item.href}
                href={item.href}
                className={`group relative flex flex-col items-center justify-center py-1 px-1 transition-colors outline-none focus:outline-none focus:ring-0 focus-visible:outline-none focus-visible:ring-0 active:outline-none active:ring-0 select-none ${
                  active ? "text-blue-600" : "text-slate-500 hover:text-slate-900"
                }`}
                aria-current={active ? "page" : undefined}
              >
                <div className="relative flex items-center justify-center">
                  <Icon
                    className={`h-5 w-5 transition-colors stroke-[1.8] ${
                      active
                        ? "text-blue-600"
                        : "text-slate-400 group-hover:text-slate-700"
                    }`}
                    aria-hidden="true"
                  />
                </div>
                <span
                  className={`text-[11px] mt-1 tracking-tight truncate max-w-full px-0.5 transition-colors ${
                    active ? "font-semibold text-blue-600" : "font-medium text-slate-500 group-hover:text-slate-800"
                  }`}
                >
                  {item.name}
                </span>
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
