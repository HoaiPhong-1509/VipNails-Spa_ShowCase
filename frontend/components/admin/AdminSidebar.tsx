"use client";

import * as React from "react";
import Link from "next/link";
import Image from "next/image";
import { LogOut, ChevronLeft, ChevronRight, ChevronDown } from "lucide-react";
import type { AdminNavGroup } from "./admin-nav";
import { useAdminNav, isRouteActive, groupHasActiveChild } from "./admin-nav";
import { useAdminSidebar } from "./AdminSidebarContext";
import { ConfirmModal } from "../ui/ConfirmModal";

function formatNavTitle(title: string): string {
  return title
    .toLowerCase()
    .split(" ")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

export function AdminSidebar() {
  const { pathname, overviewItem, visibleGroups, handleLogout } = useAdminNav();
  const {
    isCollapsed,
    isMounted,
    toggleSidebar,
    toggleGroup,
    isGroupExpanded,
  } = useAdminSidebar();

  // Floating tooltip for single icon targets
  const [tooltip, setTooltip] = React.useState<{ text: string; top: number } | null>(null);

  // Floating flyout popover for collapsed group menus
  const [flyout, setFlyout] = React.useState<{ group: AdminNavGroup; top: number } | null>(null);
  const flyoutTimerRef = React.useRef<NodeJS.Timeout | null>(null);

  // Logout confirmation state
  const [showLogoutConfirm, setShowLogoutConfirm] = React.useState(false);

  const showTooltip = React.useCallback(
    (text: string, element: HTMLElement) => {
      if (!isCollapsed) return;
      if (flyout) setFlyout(null);
      const rect = element.getBoundingClientRect();
      setTooltip({ text, top: rect.top + rect.height / 2 });
    },
    [isCollapsed, flyout],
  );

  const hideTooltip = React.useCallback(() => {
    setTooltip(null);
  }, []);

  const showFlyout = React.useCallback(
    (group: AdminNavGroup, element: HTMLElement) => {
      if (!isCollapsed) return;
      if (flyoutTimerRef.current) clearTimeout(flyoutTimerRef.current);
      setTooltip(null);
      const rect = element.getBoundingClientRect();
      setFlyout({ group, top: rect.top + rect.height / 2 });
    },
    [isCollapsed],
  );

  const scheduleHideFlyout = React.useCallback(() => {
    if (flyoutTimerRef.current) clearTimeout(flyoutTimerRef.current);
    flyoutTimerRef.current = setTimeout(() => {
      setFlyout(null);
    }, 200);
  }, []);

  const cancelHideFlyout = React.useCallback(() => {
    if (flyoutTimerRef.current) clearTimeout(flyoutTimerRef.current);
  }, []);

  const handleDismissOverlays = React.useCallback(() => {
    setTooltip(null);
    setFlyout(null);
  }, []);

  const handleToggleSidebar = React.useCallback(() => {
    handleDismissOverlays();
    toggleSidebar();
  }, [handleDismissOverlays, toggleSidebar]);

  return (
    <aside
      aria-label="Admin Sidebar"
      className={`hidden md:flex md:flex-col md:fixed md:inset-y-0 bg-white border-r border-slate-200/80 shadow-[1px_0_3px_0_rgba(0,0,0,0.02)] z-40 ${
        isMounted ? "transition-[width] duration-300 ease-in-out motion-reduce:transition-none" : ""
      } ${isCollapsed ? "md:w-20" : "md:w-64"}`}
    >
      <div className="flex flex-col flex-1 min-h-0">
        {/* Header: Brand & Floating Sidebar Width Toggle Overlapping Right Border */}
        <div className="relative flex items-center h-16 flex-shrink-0 px-4 border-b border-slate-100">
          {isCollapsed ? (
            <div className="flex items-center justify-center w-full">
              <Link
                href="/admin"
                aria-label="VIP Nails & Spa Overview"
                className="outline-none focus:outline-none focus:ring-0 focus-visible:outline-none focus-visible:ring-0 active:outline-none active:ring-0 rounded-md"
              >
                <Image
                  src="/logo.png"
                  alt="VIP Nails & Spa"
                  width={32}
                  height={32}
                  className="h-8 w-8 object-contain shrink-0"
                  priority
                />
              </Link>
            </div>
          ) : (
            <Link
              href="/admin"
              className="flex items-center gap-3 min-w-0 pr-3 outline-none focus:outline-none focus:ring-0 focus-visible:outline-none focus-visible:ring-0 active:outline-none active:ring-0 rounded-md"
            >
              <Image
                src="/logo.png"
                alt="VIP Nails & Spa"
                width={32}
                height={32}
                className="h-8 w-8 object-contain shrink-0"
                priority
              />
              <span className="text-base font-bold text-slate-900 tracking-tight truncate">
                VIP Nails &amp; Spa
              </span>
            </Link>
          )}

          {/* Floating Collapse / Expand Toggle Button Straddling the Right Border */}
          <button
            onClick={handleToggleSidebar}
            type="button"
            className="absolute right-0 top-1/2 -translate-y-1/2 translate-x-1/2 z-50 w-6 h-6 rounded-full bg-white border border-slate-200 shadow-sm flex items-center justify-center text-slate-500 hover:text-slate-900 hover:bg-slate-50 transition-colors cursor-pointer outline-none focus:outline-none focus:ring-0 focus-visible:outline-none focus-visible:ring-0 active:outline-none active:ring-0"
            aria-label={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            aria-expanded={!isCollapsed}
            title={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {isCollapsed ? (
              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </button>
        </div>

        {/* Navigation Content */}
        <div
          className="flex-1 flex flex-col overflow-y-auto thin-scrollbar py-3"
          onScroll={handleDismissOverlays}
        >
          <nav
            className={`flex-1 ${isCollapsed ? "space-y-1.5" : "space-y-1"}`}
            aria-label="Admin Navigation"
          >
            {/* Standalone Overview Item */}
            {isCollapsed ? (
              <div className="relative flex justify-center w-full h-10">
                <Link
                  href={overviewItem.href}
                  aria-label={overviewItem.name}
                  aria-current={isRouteActive(pathname, overviewItem.href) ? "page" : undefined}
                  title={overviewItem.name}
                  onMouseEnter={(e) => showTooltip(overviewItem.name, e.currentTarget)}
                  onMouseLeave={hideTooltip}
                  onFocus={(e) => showTooltip(overviewItem.name, e.currentTarget)}
                  onBlur={hideTooltip}
                  className={`group flex items-center justify-center w-10 h-10 rounded-lg transition-colors outline-none focus:outline-none focus:ring-0 focus-visible:outline-none focus-visible:ring-0 active:outline-none active:ring-0 ${
                    isRouteActive(pathname, overviewItem.href)
                      ? "text-blue-600 font-semibold"
                      : "text-slate-500 hover:bg-slate-50 hover:text-slate-900"
                  }`}
                >
                  <overviewItem.icon className="h-5 w-5 flex-shrink-0" aria-hidden="true" />
                  <span className="sr-only">{overviewItem.name}</span>
                </Link>
                {isRouteActive(pathname, overviewItem.href) && (
                  <span
                    className="absolute right-0 inset-y-0 w-1 bg-blue-600 rounded-l-xs"
                    aria-hidden="true"
                  />
                )}
              </div>
            ) : (
              <Link
                href={overviewItem.href}
                className={`group relative w-full flex items-center px-4 h-10 text-sm transition-colors outline-none focus:outline-none focus:ring-0 focus-visible:outline-none focus-visible:ring-0 active:outline-none active:ring-0 ${
                  isRouteActive(pathname, overviewItem.href)
                    ? "text-blue-600 font-semibold"
                    : "text-slate-600 hover:bg-slate-50 hover:text-slate-900 font-medium"
                }`}
                aria-current={isRouteActive(pathname, overviewItem.href) ? "page" : undefined}
              >
                <overviewItem.icon
                  className={`mr-3 flex-shrink-0 h-5 w-5 transition-colors ${
                    isRouteActive(pathname, overviewItem.href)
                      ? "text-blue-600"
                      : "text-slate-400 group-hover:text-slate-600"
                  }`}
                  aria-hidden="true"
                />
                <span className="truncate">{overviewItem.name}</span>
                {isRouteActive(pathname, overviewItem.href) && (
                  <span
                    className="absolute right-0 inset-y-0 w-1 bg-blue-600 rounded-l-xs"
                    aria-hidden="true"
                  />
                )}
              </Link>
            )}

            {/* Separator after Standalone Overview in Collapsed Rail */}
            {isCollapsed && (
              <div className="my-1 mx-auto w-6 border-t border-slate-200" aria-hidden="true" />
            )}

            {/* Five Collapsible Parent Groups */}
            {visibleGroups.map((group) => {
              const isExpanded = isGroupExpanded(group.id);
              const hasActiveChild = groupHasActiveChild(group, pathname);

              return isCollapsed ? (
                // Collapsed Rail: Parent Group Icon + Optional In-rail Children
                <div key={group.id} className="space-y-1">
                  <div className="relative flex justify-center w-full h-10">
                    <button
                      onClick={() => toggleGroup(group.id)}
                      type="button"
                      aria-label={`${group.title} group`}
                      aria-expanded={isExpanded}
                      title={group.title}
                      onMouseEnter={(e) => showFlyout(group, e.currentTarget)}
                      onMouseLeave={scheduleHideFlyout}
                      onFocus={(e) => showFlyout(group, e.currentTarget)}
                      onBlur={scheduleHideFlyout}
                      className={`group flex items-center justify-center w-10 h-10 rounded-lg transition-colors outline-none focus:outline-none focus:ring-0 focus-visible:outline-none focus-visible:ring-0 active:outline-none active:ring-0 ${
                        hasActiveChild
                          ? "text-blue-600 font-semibold"
                          : isExpanded
                          ? "text-slate-900 bg-slate-50"
                          : "text-slate-500 hover:bg-slate-50 hover:text-slate-900"
                      }`}
                    >
                      <group.icon className="h-5 w-5 flex-shrink-0" aria-hidden="true" />
                      <span className="sr-only">{group.title}</span>
                    </button>
                    {hasActiveChild && (
                      <span
                        className="absolute right-0 inset-y-0 w-1 bg-blue-600 rounded-l-xs"
                        aria-label="Contains active page"
                      />
                    )}
                  </div>

                  {/* Children visible in rail if group is expanded */}
                  {isExpanded && (
                    <div className="space-y-1 py-0.5 animate-in fade-in duration-200">
                      {group.items.map((item) => {
                        const isActive = isRouteActive(pathname, item.href);
                        return (
                          <div key={item.href} className="relative flex justify-center w-full h-8">
                            <Link
                              href={item.href}
                              aria-label={item.name}
                              aria-current={isActive ? "page" : undefined}
                              title={item.name}
                              onMouseEnter={(e) => showTooltip(item.name, e.currentTarget)}
                              onMouseLeave={hideTooltip}
                              onFocus={(e) => showTooltip(item.name, e.currentTarget)}
                              onBlur={hideTooltip}
                              className={`group flex items-center justify-center w-8 h-8 rounded-lg transition-colors outline-none focus:outline-none focus:ring-0 focus-visible:outline-none focus-visible:ring-0 active:outline-none active:ring-0 ${
                                isActive
                                  ? "text-blue-600 font-semibold"
                                  : "text-slate-400 hover:bg-slate-50 hover:text-slate-700"
                              }`}
                            >
                              <item.icon
                                className={`h-4 w-4 flex-shrink-0 transition-colors ${
                                  isActive ? "text-blue-600" : "text-slate-400 group-hover:text-slate-600"
                                }`}
                                aria-hidden="true"
                              />
                              <span className="sr-only">{item.name}</span>
                            </Link>
                            {isActive && (
                              <span
                                className="absolute right-0 inset-y-0 w-1 bg-blue-600 rounded-l-xs"
                                aria-hidden="true"
                              />
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  <div className="my-1 mx-auto w-6 border-t border-slate-100" aria-hidden="true" />
                </div>
              ) : (
                // Expanded Sidebar: Accordion Parent Group Header & Animated Children
                <div key={group.id} className="space-y-0.5">
                  {/* Uniform Parent Group Header: Exactly h-10, text-sm, icon h-5 w-5, edge-to-edge */}
                  <button
                    onClick={() => toggleGroup(group.id)}
                    type="button"
                    aria-expanded={isExpanded}
                    aria-controls={`group-children-${group.id}`}
                    className={`group relative w-full flex items-center justify-between px-4 h-10 text-sm transition-colors outline-none focus:outline-none focus:ring-0 focus-visible:outline-none focus-visible:ring-0 active:outline-none active:ring-0 select-none ${
                      hasActiveChild
                        ? "text-blue-600 font-semibold"
                        : "text-slate-600 hover:text-slate-900 hover:bg-slate-50 font-medium"
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <group.icon
                        className={`h-5 w-5 flex-shrink-0 transition-colors ${
                          hasActiveChild ? "text-blue-600" : "text-slate-400 group-hover:text-slate-600"
                        }`}
                        aria-hidden="true"
                      />
                      <span className="truncate font-medium">{formatNavTitle(group.title)}</span>
                    </div>
                    <ChevronDown
                      className={`h-4 w-4 flex-shrink-0 transition-transform duration-200 ease-in-out motion-reduce:transition-none ${
                        hasActiveChild ? "text-blue-600" : "text-slate-400 group-hover:text-slate-600"
                      } ${isExpanded ? "rotate-0" : "-rotate-90"}`}
                      aria-hidden="true"
                    />
                    {hasActiveChild && (
                      <span
                        className="absolute right-0 inset-y-0 w-1 bg-blue-600 rounded-l-xs"
                        aria-label="Contains active page"
                      />
                    )}
                  </button>

                  {/* Animated Accordion Children */}
                  <div
                    id={`group-children-${group.id}`}
                    role="region"
                    aria-label={`${group.title} subpages`}
                    className={`grid transition-[grid-template-rows,opacity] duration-200 ease-in-out motion-reduce:transition-none ${
                      isExpanded ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0 pointer-events-none"
                    }`}
                  >
                    <div className="overflow-hidden space-y-0.5 pt-0.5">
                      {group.items.map((item) => {
                        const isActive = isRouteActive(pathname, item.href);
                        return (
                          <Link
                            key={item.href}
                            href={item.href}
                            className={`group relative w-full flex items-center pl-11 pr-4 h-10 text-sm transition-colors outline-none focus:outline-none focus:ring-0 focus-visible:outline-none focus-visible:ring-0 active:outline-none active:ring-0 ${
                              isActive
                                ? "text-blue-600 font-semibold"
                                : "text-slate-600 hover:bg-slate-50 hover:text-slate-900 font-medium"
                            }`}
                            aria-current={isActive ? "page" : undefined}
                          >
                            <item.icon
                              className={`mr-3 flex-shrink-0 h-5 w-5 transition-colors ${
                                isActive ? "text-blue-600" : "text-slate-400 group-hover:text-slate-600"
                              }`}
                              aria-hidden="true"
                            />
                            <span className="truncate">{item.name}</span>
                            {isActive && (
                              <span
                                className="absolute right-0 inset-y-0 w-1 bg-blue-600 rounded-l-xs"
                                aria-hidden="true"
                              />
                            )}
                          </Link>
                        );
                      })}
                    </div>
                  </div>
                </div>
              );
            })}
          </nav>
        </div>

        {/* Logout (Separated at bottom) */}
        {isCollapsed ? (
          <div className="flex-shrink-0 py-2 border-t border-slate-100 flex justify-center">
            <button
              onClick={() => setShowLogoutConfirm(true)}
              type="button"
              aria-label="Logout"
              title="Logout"
              onMouseEnter={(e) => showTooltip("Logout", e.currentTarget)}
              onMouseLeave={hideTooltip}
              onFocus={(e) => showTooltip("Logout", e.currentTarget)}
              onBlur={hideTooltip}
              className="flex items-center justify-center w-10 h-10 text-slate-500 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors outline-none focus:outline-none focus:ring-0 focus-visible:outline-none focus-visible:ring-0 active:outline-none active:ring-0 group"
            >
              <LogOut className="h-5 w-5 flex-shrink-0 text-slate-400 group-hover:text-red-500 transition-colors" aria-hidden="true" />
              <span className="sr-only">Logout</span>
            </button>
          </div>
        ) : (
          <div className="flex-shrink-0 py-2 border-t border-slate-100">
            <button
              onClick={() => setShowLogoutConfirm(true)}
              type="button"
              className="w-full flex items-center px-4 h-10 text-sm font-medium text-slate-600 hover:text-red-600 hover:bg-red-50 transition-colors text-left outline-none focus:outline-none focus:ring-0 focus-visible:outline-none focus-visible:ring-0 active:outline-none active:ring-0 group"
              aria-label="Logout"
            >
              <LogOut className="inline-block h-5 w-5 mr-3 text-slate-400 group-hover:text-red-500 transition-colors" aria-hidden="true" />
              <span>Logout</span>
            </button>
          </div>
        )}
      </div>

      {/* Floating Tooltip for Icon-only Targets */}
      {isCollapsed && tooltip && (
        <div
          role="tooltip"
          className="pointer-events-none fixed z-50 px-2.5 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-md shadow-xl whitespace-nowrap animate-in fade-in duration-150"
          style={{
            left: "84px",
            top: `${tooltip.top}px`,
            transform: "translateY(-50%)",
          }}
        >
          {tooltip.text}
          <div
            className="absolute right-full top-1/2 -translate-y-1/2 border-4 border-transparent border-r-slate-900"
            aria-hidden="true"
          />
        </div>
      )}

      {/* Floating Flyout Popover for Group Access in Collapsed Rail */}
      {isCollapsed && flyout && (
        <div
          role="menu"
          aria-label={flyout.group.title}
          onMouseEnter={cancelHideFlyout}
          onMouseLeave={scheduleHideFlyout}
          className="fixed z-50 min-w-[200px] bg-white text-slate-900 rounded-xl shadow-xl p-1.5 animate-in fade-in duration-150 border border-slate-200"
          style={{
            left: "84px",
            top: `${flyout.top}px`,
            transform: "translateY(-50%)",
          }}
        >
          {/* Arrow */}
          <div
            className="absolute right-full top-1/2 -translate-y-1/2 border-6 border-transparent border-r-white filter drop-shadow-[-1px_0_1px_rgba(0,0,0,0.05)]"
            aria-hidden="true"
          />

          {/* Popover Header */}
          <div className="px-2.5 py-1.5 text-[11px] font-medium text-slate-500 border-b border-slate-100 flex items-center justify-between">
            <span>{flyout.group.title}</span>
            <span className="text-[10px] text-slate-400 font-normal">
              {isGroupExpanded(flyout.group.id) ? "Expanded" : "Click to pin"}
            </span>
          </div>

          {/* Child Subpage Links */}
          <div className="pt-1 space-y-0.5">
            {flyout.group.items.map((child) => {
              const isActive = isRouteActive(pathname, child.href);
              return (
                <Link
                  key={child.href}
                  href={child.href}
                  onClick={handleDismissOverlays}
                  className={`flex items-center gap-2.5 px-2.5 py-2 text-xs rounded-lg transition-colors outline-none focus:outline-none focus:ring-0 focus-visible:outline-none focus-visible:ring-0 active:outline-none active:ring-0 ${
                    isActive
                      ? "bg-slate-100 text-slate-900 font-semibold"
                      : "text-slate-600 hover:bg-slate-50 hover:text-slate-900 font-medium"
                  }`}
                >
                  <child.icon className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                  <span className="truncate">{child.name}</span>
                </Link>
              );
            })}
          </div>
        </div>
      )}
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
    </aside>
  );
}
