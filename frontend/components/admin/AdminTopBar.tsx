"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { usePathname, useRouter } from "next/navigation";
import {
  Search,
  Bell,
  User as UserIcon,
  X,
  Loader2,
  ArrowRight,
  Calendar,
  Contact,
  LayoutDashboard,
  Scissors,
  Gift,
  Image as ImageIcon,
  MonitorSmartphone,
  Activity,
  Users,
  Settings,
  Shield,
  LogOut,
  Menu,
  ChevronRight,
  SunMoon,
} from "lucide-react";
import { fetchApi } from "../../lib/api-client";
import { Badge } from "../ui/Badge";
import { ConfirmModal } from "../ui/ConfirmModal";
import { Drawer, DrawerContent } from "../ui/Drawer";
import { ThemeSwitch } from "../ui/ThemeSwitch";
import { format, parseISO } from "date-fns";
import { useAdminTheme } from "./AdminThemeContext";
import { NotificationBell } from "./notifications/NotificationBell";
import { useNotifications } from "./notifications/NotificationContext";

interface AdminUserMe {
  user?: {
    id: string;
    username: string;
    role: string;
  };
}

interface SearchCustomer {
  id: string;
  name: string;
  phone: string;
  email?: string | null;
  totalCompletedVisits?: number;
}

interface SearchAppointment {
  id: string;
  customerName: string;
  customerPhone: string;
  serviceNameSnapshot: string;
  startAt: string;
  status: string;
}

interface SearchPageItem {
  name: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  groupTitle: string;
  keywords: string[];
}

const ALL_ADMIN_PAGES: SearchPageItem[] = [
  {
    name: "Overview",
    href: "/admin",
    icon: LayoutDashboard,
    groupTitle: "Dashboard",
    keywords: ["home", "analytics", "stats", "today", "revenue"],
  },
  {
    name: "Appointments",
    href: "/admin/appointments",
    icon: Calendar,
    groupTitle: "Workspace",
    keywords: ["bookings", "schedule", "calendar", "pending", "confirmed"],
  },
  {
    name: "Check-in",
    href: "/admin/check-in",
    icon: UserCheckIcon,
    groupTitle: "Workspace",
    keywords: ["reception", "queue", "walk-in", "arrival", "waiting"],
  },
  {
    name: "Customer Directory",
    href: "/admin/customers",
    icon: Contact,
    groupTitle: "Customers",
    keywords: ["clients", "directory", "profiles", "history", "phone"],
  },
  {
    name: "Services Menu",
    href: "/admin/services",
    icon: Scissors,
    groupTitle: "Business",
    keywords: ["catalog", "pricing", "categories", "nail", "pedicure", "manicure"],
  },
  {
    name: "Check-in Events & Rewards",
    href: "/admin/events",
    icon: Gift,
    groupTitle: "Business",
    keywords: ["promotions", "loyalty", "discounts", "stamps", "offers"],
  },
  {
    name: "Media Library",
    href: "/admin/media",
    icon: ImageIcon,
    groupTitle: "Business",
    keywords: ["gallery", "photos", "images", "assets", "upload"],
  },
  {
    name: "Kiosk Management",
    href: "/admin/kiosk",
    icon: MonitorSmartphone,
    groupTitle: "Operations",
    keywords: ["tablet", "pairing", "devices", "setup code", "hardware"],
  },
  {
    name: "System Monitoring",
    href: "/admin/monitoring",
    icon: Activity,
    groupTitle: "Operations",
    keywords: ["health", "server", "telemetry", "backup", "database", "disk", "cpu"],
  },
  {
    name: "Admin Users",
    href: "/admin/admin-users",
    icon: Users,
    groupTitle: "Administration",
    keywords: ["staff", "accounts", "roles", "super_admin", "manager"],
  },
  {
    name: "Business Settings",
    href: "/admin/business-settings",
    icon: Settings,
    groupTitle: "Administration",
    keywords: ["hours", "address", "phone", "timezone", "capacity", "info"],
  },
  {
    name: "Notification Center",
    href: "/admin/notifications",
    icon: Bell,
    groupTitle: "Account",
    keywords: ["notifications", "alerts", "inbox", "push", "devices", "preferences", "messages"],
  },
  {
    name: "Notification Settings",
    href: "/admin/notifications?tab=settings",
    icon: Bell,
    groupTitle: "Account",
    keywords: ["notification settings", "push devices", "web push", "preferences", "alerts"],
  },
];

function UserCheckIcon(props: { className?: string }) {
  return <Contact {...props} />;
}

function formatDateSafe(isoString?: string): string {
  if (!isoString) return "";
  try {
    return format(parseISO(isoString), "MMM d, h:mm a");
  } catch {
    return isoString;
  }
}

function formatStatus(status?: string): string {
  switch (status) {
    case "PENDING":
      return "Pending";
    case "CONFIRMED":
      return "Confirmed";
    case "CHECKED_IN":
      return "Checked In";
    case "COMPLETED":
      return "Completed";
    case "CANCELLED":
      return "Cancelled";
    case "NO_SHOW":
      return "No Show";
    default:
      return status || "";
  }
}

function getStatusBadgeClass(status?: string): string {
  switch (status) {
    case "PENDING":
      return "bg-amber-50 text-amber-700";
    case "CONFIRMED":
      return "bg-blue-50 text-blue-700";
    case "CHECKED_IN":
      return "bg-purple-50 text-purple-700";
    case "COMPLETED":
      return "bg-emerald-50 text-emerald-700";
    case "CANCELLED":
      return "bg-rose-50 text-rose-700";
    case "NO_SHOW":
      return "bg-slate-100 text-slate-700";
    default:
      return "bg-slate-100 text-slate-700";
  }
}

function formatAdminRoleLabel(role?: string): string {
  switch (role) {
    case "SUPER_ADMIN":
      return "Super Admin";
    case "ADMIN":
      return "Administrator";
    case "MANAGER":
      return "Manager";
    default:
      return role || "Portal";
  }
}

export function AdminTopBar() {
  const router = useRouter();
  const pathname = usePathname();
  const { theme, setTheme } = useAdminTheme();
  const { unreadCount } = useNotifications();
  const [user, setUser] = React.useState<AdminUserMe["user"] | null>(null);

  // Mobile Smart Auto-hide State (Hide on scroll down, reveal on scroll up)
  const [isVisible, setIsVisible] = React.useState(true);
  const [prevPathname, setPrevPathname] = React.useState(pathname);
  const lastScrollY = React.useRef(0);
  const ticking = React.useRef(false);

  // Search States
  const [query, setQuery] = React.useState("");
  const [isOpen, setIsOpen] = React.useState(false);
  const [isLoading, setIsLoading] = React.useState(false);
  const [customers, setCustomers] = React.useState<SearchCustomer[]>([]);
  const [appointments, setAppointments] = React.useState<SearchAppointment[]>([]);

  const containerRef = React.useRef<HTMLDivElement>(null);
  const inputRef = React.useRef<HTMLInputElement>(null);

  // Mobile User Profile Modal State
  const isMounted = React.useSyncExternalStore(
    () => () => {},
    () => true,
    () => false
  );
  const [isMobileMenuOpen, setIsMobileMenuOpen] = React.useState(false);
  const [isProfileModalOpen, setIsProfileModalOpen] = React.useState(false);
  const [showLogoutConfirm, setShowLogoutConfirm] = React.useState(false);
  const [isLoggingOut, setIsLoggingOut] = React.useState(false);

  // Lock body scroll when mobile profile modal is open
  React.useEffect(() => {
    if (isProfileModalOpen) {
      const prevOverflow = document.body.style.overflow;
      document.body.style.overflow = "hidden";
      return () => {
        document.body.style.overflow = prevOverflow;
      };
    }
  }, [isProfileModalOpen]);

  const handleLogout = async () => {
    setIsLoggingOut(true);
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
            setTimeout(() => resolve(undefined), 1500)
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
    } catch {
      // Continue navigation even if network error
    } finally {
      setIsLoggingOut(false);
      setShowLogoutConfirm(false);
      setIsProfileModalOpen(false);
      router.push("/admin/login");
    }
  };

  // Close profile modal on Escape key
  React.useEffect(() => {
    if (!isProfileModalOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setIsProfileModalOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isProfileModalOpen]);

  // Always reveal header during render when route changes & close modal
  if (prevPathname !== pathname) {
    setPrevPathname(pathname);
    setIsVisible(true);
    setIsProfileModalOpen(false);
  }

  // Smart mobile scroll detection
  React.useEffect(() => {
    const handleScroll = (e?: Event) => {
      if (!ticking.current) {
        window.requestAnimationFrame(() => {
          // Desktop: always keep header visible
          if (typeof window !== "undefined" && window.innerWidth >= 768) {
            setIsVisible(true);
            ticking.current = false;
            return;
          }

          // If search is currently focused or dropdown palette is open, keep header visible
          if (isOpen || (inputRef.current && document.activeElement === inputRef.current)) {
            setIsVisible(true);
            ticking.current = false;
            return;
          }

          let currentScrollY = 0;
          if (e?.target && e.target !== document && e.target !== window) {
            const el = e.target as HTMLElement;
            if (typeof el.scrollTop === "number") {
              currentScrollY = el.scrollTop;
            }
          }
          if (!currentScrollY) {
            currentScrollY =
              window.scrollY ||
              document.documentElement.scrollTop ||
              document.body.scrollTop ||
              0;
          }

          const scrollHeight =
            document.documentElement.scrollHeight || document.body.scrollHeight || 0;
          const clientHeight =
            window.innerHeight || document.documentElement.clientHeight || 0;
          const isAtBottom = currentScrollY + clientHeight >= scrollHeight - 20;

          const diff = currentScrollY - lastScrollY.current;

          if (currentScrollY <= 15) {
            // Top of page: always visible
            setIsVisible(true);
          } else if (isAtBottom) {
            // Avoid jitter on iOS bounce scroll
          } else if (diff > 8) {
            // Scrolling down: hide header
            setIsVisible(false);
          } else if (diff < -8) {
            // Scrolling up: reveal header
            setIsVisible(true);
          }

          lastScrollY.current = currentScrollY;
          ticking.current = false;
        });
        ticking.current = true;
      }
    };

    window.addEventListener("scroll", handleScroll, { passive: true, capture: true });
    return () => {
      window.removeEventListener("scroll", handleScroll, { capture: true });
    };
  }, [isOpen]);

  React.useEffect(() => {
    let isMounted = true;
    fetchApi<AdminUserMe>("/api/auth/me")
      .then((data) => {
        if (isMounted && data?.user) {
          setUser(data.user);
        }
      })
      .catch(() => {});

    return () => {
      isMounted = false;
    };
  }, []);

  // Filter Matching Admin Pages
  const matchedPages = React.useMemo(() => {
    const trimmed = query.trim().toLowerCase();
    if (!trimmed) return [];
    return ALL_ADMIN_PAGES.filter((p) => {
      return (
        p.name.toLowerCase().includes(trimmed) ||
        p.groupTitle.toLowerCase().includes(trimmed) ||
        p.keywords.some((k) => k.includes(trimmed))
      );
    }).slice(0, 4);
  }, [query]);

  // Debounced search for Customers and Appointments
  React.useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      return;
    }

    const timer = setTimeout(() => {
      setIsLoading(true);
      Promise.allSettled([
        fetchApi<{ data: SearchCustomer[] }>(
          `/api/admin/customers?search=${encodeURIComponent(trimmed)}&limit=10`
        ),
        fetchApi<{ data: SearchAppointment[] }>(
          `/api/admin/appointments?search=${encodeURIComponent(trimmed)}&limit=10`
        ),
      ]).then(([custResult, apptResult]) => {
        if (custResult.status === "fulfilled" && Array.isArray(custResult.value?.data)) {
          setCustomers(custResult.value.data.slice(0, 3));
        } else {
          setCustomers([]);
        }

        if (apptResult.status === "fulfilled" && Array.isArray(apptResult.value?.data)) {
          setAppointments(apptResult.value.data.slice(0, 3));
        } else {
          setAppointments([]);
        }
        setIsLoading(false);
      });
    }, 250);

    return () => clearTimeout(timer);
  }, [query]);

  const activeCustomers = query.trim() ? customers : [];
  const activeAppointments = query.trim() ? appointments : [];

  // Click outside listener to close search dropdown
  React.useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, []);



  const handleNavigate = (href: string) => {
    setIsOpen(false);
    setQuery("");
    inputRef.current?.blur();
    router.push(href);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape") {
      setIsOpen(false);
      inputRef.current?.blur();
      return;
    }

    if (e.key === "Enter") {
      e.preventDefault();
      const trimmed = query.trim();
      if (!trimmed) return;

      // If page matches, navigate to first page
      if (matchedPages.length > 0) {
        handleNavigate(matchedPages[0].href);
        return;
      }

      // If customer matches, navigate to customer detail
      if (activeCustomers.length > 0) {
        handleNavigate(`/admin/customers/${activeCustomers[0].id}`);
        return;
      }

      // Default: jump to appointments search
      handleNavigate(`/admin/appointments?search=${encodeURIComponent(trimmed)}`);
    }
  };

  return (
    <header
      className={`sticky top-0 ${
        isOpen ? "z-50" : "z-30"
      } px-4 sm:px-5 lg:px-6 bg-slate-50 transition-transform duration-300 ease-in-out ${
        isVisible ? "translate-y-0" : "-translate-y-full md:translate-y-0"
      }`}
    >
      <div className="max-w-7xl mx-auto w-full flex items-center justify-between gap-2 h-14 md:h-16">
        {/* Search Input - Vectra SaaS Style with Smart Omnibox */}
        <div ref={containerRef} className="relative flex-1 md:w-80 lg:w-96 md:flex-initial min-w-0">
          <div className="relative">
            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
              {isLoading ? (
                <Loader2 className="h-4 w-4 animate-spin text-blue-600" aria-hidden="true" />
              ) : (
                <Search className="h-4 w-4" aria-hidden="true" />
              )}
            </div>
            <input
              ref={inputRef}
              type="search"
              data-arc-search-input=""
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                if (!isOpen) setIsOpen(true);
              }}
              onFocus={() => {
                if (query.trim().length > 0) setIsOpen(true);
              }}
              onKeyDown={handleKeyDown}
              placeholder="Search pages, customers, appointments..."
              className="w-full h-9 pl-9 pr-8 rounded-lg bg-white border border-slate-200/80 text-xs text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-slate-900 transition-all outline-none [&::-webkit-search-cancel-button]:hidden [&::-webkit-search-decoration]:hidden"
              aria-label="Global admin search"
            />
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery("");
                setIsOpen(false);
                inputRef.current?.focus();
              }}
              className="absolute inset-y-0 right-0 pr-2.5 flex items-center text-slate-400 hover:text-slate-600 cursor-pointer"
              aria-label="Clear search"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {/* Global Search Dropdown Palette */}
        {isOpen && query.trim().length > 0 && (
          <>
            {/* Mobile Backdrop for full-width search panel */}
            <div
              className="fixed inset-0 top-14 z-40 bg-slate-900/30 backdrop-blur-2xs md:hidden animate-in fade-in duration-150"
              onClick={() => setIsOpen(false)}
            />

            <div className="fixed inset-x-0 top-14 md:absolute md:inset-x-auto md:left-0 md:top-full md:mt-2 w-full md:w-[420px] bg-white border-b md:border md:rounded-xl shadow-2xl md:shadow-xl border-slate-200/90 py-2 z-50 overflow-hidden divide-y divide-slate-100 max-h-[calc(100vh-3.5rem-4.5rem)] md:max-h-[75vh] overflow-y-auto animate-in fade-in slide-in-from-top-1 duration-150">
              {/* 1. Pages & Tools */}
              {matchedPages.length > 0 && (
                <div className="py-1">
                  <div className="px-4 py-1.5 md:px-3 md:py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Pages &amp; Tools
                  </div>
                  {matchedPages.map((page) => (
                    <button
                      key={page.href}
                      type="button"
                      onClick={() => handleNavigate(page.href)}
                      className="w-full text-left px-4 py-2 md:px-3 md:py-1.5 flex items-center justify-between hover:bg-slate-50 transition-colors group cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-7 h-7 rounded-lg bg-slate-100 group-hover:bg-blue-50 group-hover:text-blue-600 text-slate-600 flex items-center justify-center shrink-0 transition-colors">
                          <page.icon className="h-3.5 w-3.5" />
                        </div>
                        <div className="truncate">
                          <div className="text-xs font-semibold text-slate-900 group-hover:text-blue-600 transition-colors truncate">
                            {page.name}
                          </div>
                          <div className="text-[10px] text-slate-400 truncate">
                            {page.groupTitle}
                          </div>
                        </div>
                      </div>
                      <ArrowRight className="h-3.5 w-3.5 text-slate-300 group-hover:text-blue-600 shrink-0 ml-2 transition-colors" />
                    </button>
                  ))}
                </div>
              )}

              {/* 2. Customers */}
              {activeCustomers.length > 0 && (
                <div className="py-1">
                  <div className="px-4 py-1.5 md:px-3 md:py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Customers
                  </div>
                  {activeCustomers.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => handleNavigate(`/admin/customers/${c.id}`)}
                      className="w-full text-left px-4 py-2 md:px-3 md:py-1.5 flex items-center justify-between hover:bg-slate-50 transition-colors group cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-7 h-7 rounded-lg bg-emerald-50 text-emerald-700 font-bold text-xs flex items-center justify-center shrink-0 border border-emerald-100">
                          {(c.name.slice(0, 2) || "CU").toUpperCase()}
                        </div>
                        <div className="truncate">
                          <div className="text-xs font-semibold text-slate-900 group-hover:text-blue-600 transition-colors truncate">
                            {c.name}
                          </div>
                          <div className="text-[10px] text-slate-400 truncate">
                            {c.phone} {c.email ? `• ${c.email}` : ""}
                          </div>
                        </div>
                      </div>
                      <span className="text-[10px] font-medium text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full shrink-0 ml-2">
                        {c.totalCompletedVisits ?? 0} visits
                      </span>
                    </button>
                  ))}
                </div>
              )}

              {/* 3. Appointments */}
              {activeAppointments.length > 0 && (
                <div className="py-1">
                  <div className="px-4 py-1.5 md:px-3 md:py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Appointments
                  </div>
                  {activeAppointments.map((apt) => (
                    <button
                      key={apt.id}
                      type="button"
                      onClick={() =>
                        handleNavigate(
                          `/admin/appointments?search=${encodeURIComponent(apt.customerName || query)}`
                        )
                      }
                      className="w-full text-left px-4 py-2 md:px-3 md:py-1.5 flex items-center justify-between hover:bg-slate-50 transition-colors group cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-7 h-7 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center shrink-0 border border-blue-100">
                          <Calendar className="h-3.5 w-3.5" />
                        </div>
                        <div className="truncate">
                          <div className="text-xs font-semibold text-slate-900 group-hover:text-blue-600 transition-colors truncate">
                            {apt.customerName}
                          </div>
                          <div className="text-[10px] text-slate-400 truncate">
                            {apt.serviceNameSnapshot} • {formatDateSafe(apt.startAt)}
                          </div>
                        </div>
                      </div>
                      <span
                        className={`text-[10px] font-semibold px-2 py-0.5 rounded-full shrink-0 ml-2 ${getStatusBadgeClass(
                          apt.status
                        )}`}
                      >
                        {formatStatus(apt.status)}
                      </span>
                    </button>
                  ))}
                </div>
              )}

              {/* 4. Quick Actions */}
              <div className="py-1 bg-slate-50/50">
                <div className="px-4 py-1.5 md:px-3 md:py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Quick Actions
                </div>
                <button
                  type="button"
                  onClick={() =>
                    handleNavigate(
                      `/admin/appointments?search=${encodeURIComponent(query.trim())}`
                    )
                  }
                  className="w-full text-left px-4 py-2 md:px-3 md:py-1.5 text-xs font-medium text-slate-700 hover:text-blue-600 hover:bg-blue-50/60 flex items-center justify-between transition-colors cursor-pointer group"
                >
                  <span className="truncate pr-2">
                    Search all appointments for &quot;
                    <strong className="font-semibold text-slate-900">{query}</strong>&quot;
                  </span>
                  <ArrowRight className="h-3.5 w-3.5 text-slate-400 group-hover:text-blue-600 transition-colors shrink-0" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    handleNavigate(
                      `/admin/customers?search=${encodeURIComponent(query.trim())}`
                    )
                  }
                  className="w-full text-left px-4 py-2 md:px-3 md:py-1.5 text-xs font-medium text-slate-700 hover:text-blue-600 hover:bg-blue-50/60 flex items-center justify-between transition-colors cursor-pointer group"
                >
                  <span className="truncate pr-2">
                    Search customer directory for &quot;
                    <strong className="font-semibold text-slate-900">{query}</strong>&quot;
                  </span>
                  <ArrowRight className="h-3.5 w-3.5 text-slate-400 group-hover:text-blue-600 transition-colors shrink-0" />
                </button>
              </div>

              {/* 5. Empty State */}
              {!isLoading &&
                matchedPages.length === 0 &&
                activeCustomers.length === 0 &&
                activeAppointments.length === 0 && (
                  <div className="p-4 text-center text-xs text-slate-400">
                    No matching results found for &quot;{query}&quot;.
                  </div>
                )}
            </div>
          </>
        )}
      </div>

      {/* Mobile Menu Trigger (opens UIArc Drawer with Account, Notifications, Theme & Sign Out) */}
      <div className="flex md:hidden items-center ml-auto shrink-0">
        <button
          type="button"
          onClick={() => setIsMobileMenuOpen(true)}
          aria-label="Open admin menu"
          aria-haspopup="dialog"
          aria-expanded={isMobileMenuOpen}
          className="relative w-9 h-9 rounded-lg bg-white border border-slate-200/80 text-slate-700 hover:bg-slate-50 flex items-center justify-center transition-colors active:scale-95 cursor-pointer"
        >
          <Menu className="h-4.5 w-4.5" aria-hidden="true" />
          {unreadCount > 0 && (
            <span
              aria-label={`${unreadCount} unread notifications`}
              className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-blue-600"
            />
          )}
        </button>
      </div>

      {/* Desktop Right Actions & Profile */}
      <div className="hidden md:flex items-center gap-3 lg:gap-4">
        <ThemeSwitch
          theme={theme}
          variant="eclipse"
          iconOnly
          onThemeChange={(next) => setTheme(next)}
        />
        <NotificationBell />

        {/* User Profile Pill */}
        <div className="flex items-center gap-2.5 pl-2 border-l border-slate-200/80">
          <div className="w-8 h-8 rounded-full bg-blue-50 text-blue-600 flex items-center justify-center font-semibold text-xs border border-blue-100 shrink-0">
            {user?.username ? user.username.charAt(0).toUpperCase() : <UserIcon className="h-4 w-4" />}
          </div>
          <div className="flex flex-col text-left">
            <span className="text-xs font-semibold text-slate-900 leading-tight">
              {user?.username || "Admin"}
            </span>
            <span className="text-[10px] text-slate-400 font-medium leading-tight">
              {user?.role || "PORTAL"}
            </span>
          </div>
        </div>
      </div>
      </div>

      {/* Mobile Header Menu Drawer (UIArc Drawer) */}
      <Drawer open={isMobileMenuOpen} onOpenChange={setIsMobileMenuOpen}>
        <DrawerContent
          side="right"
          title={user?.username || "Admin"}
          description={formatAdminRoleLabel(user?.role)}
          className="max-w-[320px]"
        >
          <div className="flex flex-col flex-1 justify-between">
            <div className="space-y-1 -mx-2">
              <button
                type="button"
                onClick={() => {
                  setIsMobileMenuOpen(false);
                  setIsProfileModalOpen(true);
                }}
                className="w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg text-sm font-medium text-slate-800 hover:bg-slate-100/80 active:bg-slate-100 transition-colors text-left cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <UserIcon
                    className="h-4 w-4 text-slate-500 shrink-0"
                    aria-hidden="true"
                  />
                  <span className="truncate">Account</span>
                </div>
                <ChevronRight
                  className="h-4 w-4 text-slate-400 shrink-0"
                  aria-hidden="true"
                />
              </button>

              <button
                type="button"
                onClick={() => {
                  setIsMobileMenuOpen(false);
                  router.push("/admin/notifications");
                }}
                className="w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg text-sm font-medium text-slate-800 hover:bg-slate-100/80 active:bg-slate-100 transition-colors text-left cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Bell
                    className="h-4 w-4 text-slate-500 shrink-0"
                    aria-hidden="true"
                  />
                  <span className="truncate">Notifications</span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {unreadCount > 0 && (
                    <Badge tone="info" size="sm" pill>
                      {unreadCount > 99 ? "99+" : unreadCount}
                    </Badge>
                  )}
                  <ChevronRight
                    className="h-4 w-4 text-slate-400"
                    aria-hidden="true"
                  />
                </div>
              </button>

              <div className="my-2 border-t border-slate-100" />

              <div className="w-full flex items-center justify-between gap-3 px-3 py-2 rounded-lg">
                <div className="flex items-center gap-3 min-w-0">
                  <SunMoon
                    className="h-4 w-4 text-slate-500 shrink-0"
                    aria-hidden="true"
                  />
                  <span className="text-sm font-medium text-slate-800 truncate">
                    Appearance
                  </span>
                </div>
                <ThemeSwitch
                  theme={theme}
                  variant="eclipse"
                  iconOnly
                  onThemeChange={(next) => setTheme(next)}
                />
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100 -mx-2">
              <button
                type="button"
                onClick={() => {
                  setIsMobileMenuOpen(false);
                  setShowLogoutConfirm(true);
                }}
                className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium text-rose-600 hover:bg-rose-50 active:bg-rose-100/80 transition-colors text-left cursor-pointer"
              >
                <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Sign Out</span>
              </button>
            </div>
          </div>
        </DrawerContent>
      </Drawer>

      {/* Mobile User Profile Modal Popup (Portaled to document.body for true viewport centering and full-screen backdrop) */}
      {isMounted && typeof document !== "undefined" && createPortal(
        <>
          {isProfileModalOpen && (
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="mobile-profile-modal-title"
              className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs md:hidden animate-in fade-in duration-200"
              onClick={() => setIsProfileModalOpen(false)}
            >
              <div
                className="relative w-full max-w-xs sm:max-w-sm bg-white rounded-2xl shadow-2xl border border-slate-200/90 overflow-hidden animate-in zoom-in-95 duration-200 my-auto"
                onClick={(e) => e.stopPropagation()}
              >
                {/* Modal Header */}
                <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Shield className="h-4 w-4 text-blue-600" />
                    <h3
                      id="mobile-profile-modal-title"
                      className="font-bold text-sm text-slate-900"
                    >
                      Account Profile
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsProfileModalOpen(false)}
                    className="w-7 h-7 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 flex items-center justify-center transition-colors cursor-pointer"
                    aria-label="Close modal"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                {/* Modal Body: User Hero */}
                <div className="p-5 text-center">
                  <div className="w-16 h-16 rounded-full bg-blue-50 text-blue-600 font-bold text-2xl flex items-center justify-center border-2 border-blue-200 mx-auto shadow-xs">
                    {user?.username ? (
                      user.username.charAt(0).toUpperCase()
                    ) : (
                      <UserIcon className="h-7 w-7" />
                    )}
                  </div>
                  <h4 className="mt-3 text-base font-bold text-slate-900 leading-tight">
                    {user?.username || "Administrator"}
                  </h4>
                  <div className="mt-1.5 flex items-center justify-center gap-1.5">
                    <span
                      className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full ${
                        user?.role === "SUPER_ADMIN"
                          ? "bg-purple-50 text-purple-700"
                          : user?.role === "ADMIN"
                          ? "bg-blue-50 text-blue-700"
                          : "bg-emerald-50 text-emerald-700"
                      }`}
                    >
                      {user?.role === "SUPER_ADMIN"
                        ? "Super Admin"
                        : user?.role === "ADMIN"
                        ? "Administrator"
                        : user?.role || "Staff"}
                    </span>
                    <span className="text-[10px] text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full flex items-center gap-1 font-medium">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                      Active
                    </span>
                  </div>

                  {/* Account Details Box */}
                  <div className="mt-4 p-3 bg-slate-50 rounded-xl border border-slate-100 text-left space-y-2 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500">Username</span>
                      <span className="font-semibold text-slate-800">
                        {user?.username || "—"}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500">Access Level</span>
                      <span className="font-semibold text-slate-800">
                        {user?.role || "PORTAL"}
                      </span>
                    </div>
                    {user?.id && (
                      <div className="flex items-center justify-between">
                        <span className="text-slate-500">Account ID</span>
                        <span className="font-mono text-[11px] text-slate-600 truncate max-w-[140px]">
                          {user.id}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Quick Actions */}
                  <div className="mt-4">
                    <button
                      type="button"
                      onClick={() => setShowLogoutConfirm(true)}
                      className="w-full flex items-center justify-center gap-2 p-2.5 rounded-xl border border-red-200 bg-red-50/50 hover:bg-red-50 active:bg-red-100 text-xs font-semibold text-red-600 transition-colors cursor-pointer"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                      <span>Sign Out</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Logout Confirmation Dialog */}
          <ConfirmModal
            isOpen={showLogoutConfirm}
            title="Sign Out"
            message="Are you sure you want to sign out of the Admin Portal?"
            confirmText="Sign Out"
            cancelText="Cancel"
            variant="danger"
            isLoading={isLoggingOut}
            onConfirm={handleLogout}
            onCancel={() => setShowLogoutConfirm(false)}
          />
        </>,
        document.body
      )}
    </header>
  );
}
