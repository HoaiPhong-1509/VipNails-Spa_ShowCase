"use client";

import * as React from "react";
import Link from "next/link";
import { LogOut, ChevronRight, Bell } from "lucide-react";
import { useAdminNav } from "../../../../components/admin/admin-nav";
import { useNotifications } from "../../../../components/admin/notifications/NotificationContext";
import { ConfirmModal } from "../../../../components/ui/ConfirmModal";

function formatTitle(title: string): string {
  return title
    .toLowerCase()
    .split(" ")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

/**
 * Maps system routes to authentic iOS-style squircle color badges
 */
function getItemBadgeStyle(href: string): { bg: string; text: string } {
  switch (href) {
    case "/admin":
      return { bg: "bg-blue-500", text: "text-white" };
    case "/admin/appointments":
      return { bg: "bg-blue-600", text: "text-white" };
    case "/admin/check-in":
      return { bg: "bg-emerald-500", text: "text-white" };
    case "/admin/customers":
      return { bg: "bg-purple-500", text: "text-white" };
    case "/admin/services":
      return { bg: "bg-rose-500", text: "text-white" };
    case "/admin/events":
      return { bg: "bg-amber-500", text: "text-white" };
    case "/admin/media":
      return { bg: "bg-pink-500", text: "text-white" };
    case "/admin/kiosk":
      return { bg: "bg-teal-500", text: "text-white" };
    case "/admin/monitoring":
      return { bg: "bg-violet-500", text: "text-white" };
    case "/admin/admin-users":
      return { bg: "bg-indigo-500", text: "text-white" };
    case "/admin/business-settings":
      return { bg: "bg-slate-500", text: "text-white" };
    default:
      return { bg: "bg-blue-500", text: "text-white" };
  }
}

export default function AdminAllCategoriesPage() {
  const { overviewItem, visibleGroups, handleLogout } = useAdminNav();
  const { unreadCount } = useNotifications();
  const [showLogoutConfirm, setShowLogoutConfirm] = React.useState(false);

  return (
    <div className="max-w-2xl mx-auto space-y-3.5 pb-6">
      {/* iOS Style Large Page Title */}
      <div className="px-1 pt-1 pb-1">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          All Categories
        </h1>
      </div>

      {/* Standalone Overview Section (iOS Inset Grouped) */}
      <div className="space-y-1.5">
        <div className="text-[12px] font-semibold uppercase tracking-wider text-slate-400 px-4">
          Main
        </div>
        <div className="bg-white rounded-2xl overflow-hidden">
          <Link
            href={overviewItem.href}
            className="group flex items-center justify-between px-4 h-13 bg-white hover:bg-slate-50 active:bg-slate-100 transition-colors"
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-7 h-7 rounded-[7px] bg-blue-500 text-white flex items-center justify-center shrink-0">
                <overviewItem.icon className="h-4 w-4 stroke-[2]" aria-hidden="true" />
              </div>
              <span className="text-[15px] font-normal text-slate-900 group-hover:text-blue-600 transition-colors truncate">
                {overviewItem.name}
              </span>
            </div>
            <ChevronRight
              className="h-4 w-4 text-slate-300 group-hover:text-slate-500 transition-colors shrink-0 ml-2"
              aria-hidden="true"
            />
          </Link>
        </div>
      </div>

      {/* Grouped Category Sections (iOS Inset Grouped Table Views) */}
      <div className="space-y-3.5">
        {visibleGroups.map((group) => (
          <div key={group.id} className="space-y-1.5">
            <div className="px-4 text-[12px] font-semibold uppercase tracking-wider text-slate-400">
              {formatTitle(group.title)}
            </div>

            <div className="bg-white rounded-2xl overflow-hidden divide-y divide-slate-100">
              {group.items.map((item) => {
                const badge = getItemBadgeStyle(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className="group flex items-center justify-between px-4 h-12 bg-white hover:bg-slate-50 active:bg-slate-100 transition-colors"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div
                        className={`w-7 h-7 rounded-[7px] ${badge.bg} ${badge.text} flex items-center justify-center shrink-0`}
                      >
                        <item.icon className="h-4 w-4 stroke-[2]" aria-hidden="true" />
                      </div>
                      <span className="text-[15px] font-normal text-slate-900 group-hover:text-blue-600 transition-colors truncate">
                        {item.name}
                      </span>
                    </div>
                    <ChevronRight
                      className="h-4 w-4 text-slate-300 group-hover:text-slate-500 transition-colors shrink-0 ml-2"
                      aria-hidden="true"
                    />
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      {/* Mobile-only Notifications Card (hidden on desktop md+) */}
      <div className="space-y-1.5 md:hidden">
        <div className="px-4 text-[12px] font-semibold uppercase tracking-wider text-slate-400">
          Alerts
        </div>
        <div className="bg-white rounded-2xl overflow-hidden">
          <Link
            href="/admin/notifications"
            className="group flex items-center justify-between px-4 h-12 bg-white hover:bg-slate-50 active:bg-slate-100 transition-colors"
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-7 h-7 rounded-[7px] bg-sky-500 text-white flex items-center justify-center shrink-0">
                <Bell className="h-4 w-4 stroke-[2]" aria-hidden="true" />
              </div>
              <span className="text-[15px] font-normal text-slate-900 group-hover:text-blue-600 transition-colors truncate">
                Notifications
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0 ml-2">
              {unreadCount > 0 && (
                <span className="inline-flex items-center justify-center min-w-5 h-5 px-1.5 text-[11px] font-bold text-white bg-rose-600 rounded-full">
                  {unreadCount > 99 ? "99+" : unreadCount}
                </span>
              )}
              <ChevronRight
                className="h-4 w-4 text-slate-300 group-hover:text-slate-500 transition-colors"
                aria-hidden="true"
              />
            </div>
          </Link>
        </div>
      </div>

      {/* Account & Sign Out Section (iOS Destructive Inset Row) */}
      <div className="pt-2">
        <div className="bg-white rounded-2xl overflow-hidden">
          <button
            onClick={() => setShowLogoutConfirm(true)}
            type="button"
            className="w-full h-12 flex items-center justify-center gap-2 text-[15px] font-medium text-red-600 hover:bg-red-50/50 active:bg-red-100/50 transition-colors"
            aria-label="Logout"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>

      {/* Logout Confirmation Modal */}
      <ConfirmModal
        isOpen={showLogoutConfirm}
        title="Sign Out"
        message="Are you sure you want to sign out of the Admin Portal?"
        confirmText="Sign Out"
        cancelText="Cancel"
        variant="danger"
        onConfirm={async () => {
          setShowLogoutConfirm(false);
          await handleLogout();
        }}
        onCancel={() => setShowLogoutConfirm(false)}
      />
    </div>
  );
}
