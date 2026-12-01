"use client";

import * as React from "react";
import { usePathname, useRouter } from "next/navigation";
import type { LucideIcon } from "lucide-react";
import {
  LayoutDashboard,
  Calendar,
  UserCheck,
  Scissors,
  Gift,
  Image as ImageIcon,
  MonitorSmartphone,
  Activity,
  Users,
  Contact,
  Settings,
  Briefcase,
  Store,
  Sliders,
  ShieldCheck,
} from "lucide-react";
import { fetchApi } from "../../lib/api-client";

export interface AdminNavItem {
  name: string;
  href: string;
  icon: LucideIcon;
  /**
   * Allowed roles for this item.
   * If omitted, item is visible to all authenticated admin users.
   */
  allowedRoles?: string[];
}

export interface AdminNavGroup {
  id: string;
  title: string;
  icon: LucideIcon;
  items: AdminNavItem[];
}

/**
 * Standalone navigation item for the Admin Overview dashboard.
 */
export const OVERVIEW_NAV_ITEM: AdminNavItem = {
  name: "Overview",
  href: "/admin",
  icon: LayoutDashboard,
};

/**
 * Unified information architecture for Admin Dashboard navigation.
 * Organizes destinations into 4 functional groups with parent icons:
 * - WORKSPACE: Appointments, Check-in
 * - BUSINESS: Services, Events, Gallery
 * - OPERATIONS: Kiosk, Monitoring
 * - ADMINISTRATION: Admin Users, Settings
 * Overview is a standalone item at the top; Logout is a standalone action at the bottom.
 */
export const ADMIN_NAV_GROUPS: AdminNavGroup[] = [
  {
    id: "workspace",
    title: "WORKSPACE",
    icon: Briefcase,
    items: [
      { name: "Appointments", href: "/admin/appointments", icon: Calendar },
      { name: "Check-in", href: "/admin/check-in", icon: UserCheck },
    ],
  },
  {
    id: "customers",
    title: "CUSTOMERS",
    icon: Users,
    items: [
      { name: "Customer List", href: "/admin/customers", icon: Contact },
    ],
  },
  {
    id: "business",
    title: "BUSINESS",
    icon: Store,
    items: [
      { name: "Services", href: "/admin/services", icon: Scissors },
      { name: "Events", href: "/admin/events", icon: Gift },
      { name: "Gallery", href: "/admin/media", icon: ImageIcon },
    ],
  },
  {
    id: "operations",
    title: "OPERATIONS",
    icon: Sliders,
    items: [
      {
        name: "Kiosk",
        href: "/admin/kiosk",
        icon: MonitorSmartphone,
        allowedRoles: ["SUPER_ADMIN", "ADMIN"],
      },
      {
        name: "Monitoring",
        href: "/admin/monitoring",
        icon: Activity,
        allowedRoles: ["SUPER_ADMIN"],
      },
    ],
  },
  {
    id: "administration",
    title: "ADMINISTRATION",
    icon: ShieldCheck,
    items: [
      {
        name: "Admin Users",
        href: "/admin/admin-users",
        icon: Users,
        allowedRoles: ["SUPER_ADMIN"],
      },
      {
        name: "Settings",
        href: "/admin/business-settings",
        icon: Settings,
        allowedRoles: ["SUPER_ADMIN", "ADMIN"],
      },
    ],
  },
];

/**
 * Helper to determine whether a given navigation item should be marked active.
 * - Overview (/admin) matches only the exact root dashboard route.
 * - Subpages match exact path or nested child paths delimited by '/' to prevent false prefix collisions.
 */
export function isRouteActive(pathname: string, href: string): boolean {
  if (href === "/admin") {
    return pathname === "/admin" || pathname === "/admin/";
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

/**
 * Helper to determine if a group contains the currently active route.
 */
export function groupHasActiveChild(group: AdminNavGroup, pathname: string): boolean {
  return group.items.some((item) => isRouteActive(pathname, item.href));
}

/**
 * Returns the parent group ID that contains the active route, or null if standalone/none.
 */
export function getGroupIdForPath(pathname: string): string | null {
  for (const group of ADMIN_NAV_GROUPS) {
    if (groupHasActiveChild(group, pathname)) {
      return group.id;
    }
  }
  return null;
}

/**
 * Filters navigation groups and items based on the user's authenticated role.
 * Removes empty groups if all items in a group are restricted.
 */
export function getVisibleNavGroups(role: string | null): AdminNavGroup[] {
  return ADMIN_NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter((item) => {
      if (!item.allowedRoles) return true;
      if (!role) return false;
      return item.allowedRoles.includes(role);
    }),
  })).filter((group) => group.items.length > 0);
}

/**
 * Reusable React hook for admin navigation state, active routes, and logout action.
 */
export function useAdminNav() {
  const pathname = usePathname();
  const router = useRouter();
  const [role, setRole] = React.useState<string | null>(null);

  React.useEffect(() => {
    let isMounted = true;
    fetchApi<{ user: { role: string } }>("/api/auth/me")
      .then((data) => {
        if (isMounted && data?.user?.role) {
          setRole(data.user.role);
        }
      })
      .catch(() => {});

    return () => {
      isMounted = false;
    };
  }, []);

  const handleLogout = async () => {
    try {
      let endpoint: string | undefined;
      if (typeof navigator !== "undefined" && "serviceWorker" in navigator) {
        try {
          const swPromise = (async () => {
            const reg = await navigator.serviceWorker.getRegistration();
            const sub = await reg?.pushManager.getSubscription();
            if (sub) {
              const ep = sub.endpoint;
              await sub.unsubscribe().catch(() => {});
              return ep;
            }
            return undefined;
          })();
          const timeoutPromise = new Promise<undefined>((resolve) =>
            setTimeout(() => resolve(undefined), 1500),
          );
          endpoint = await Promise.race([swPromise, timeoutPromise]);
        } catch {
          // ignore
        }
      }
      await fetchApi("/api/auth/logout", {
        method: "POST",
        body: JSON.stringify({ endpoint }),
      });
    } finally {
      router.push("/admin/login");
    }
  };

  const visibleGroups = React.useMemo(() => getVisibleNavGroups(role), [role]);

  return {
    pathname,
    role,
    overviewItem: OVERVIEW_NAV_ITEM,
    visibleGroups,
    handleLogout,
  };
}
