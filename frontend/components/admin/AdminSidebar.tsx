"use client";

import * as React from "react";
import Link from "next/link";
import Image from "next/image";
import { LogOut, ChevronLeft, ChevronRight, ChevronDown } from "lucide-react";
import type { AdminNavGroup } from "./admin-nav";
import { useAdminNav, isRouteActive, groupHasActiveChild } from "./admin-nav";
import { useAdminSidebar } from "./AdminSidebarContext";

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
      className={`hidden md:flex md:flex-col md:fixed md:inset-y-0 bg-white border-0 shadow-none z-30 ${
        isMounted ? "transition-[width] duration-300 ease-in-out motion-reduce:transition-none" : ""
      } ${isCollapsed ? "md:w-20" : "md:w-64"}`}
    >
      <div className="flex flex-col flex-1 min-h-0">
        {/* Header: Brand & Overall Sidebar Width Toggle */}
        {isCollapsed ? (
          <div className="flex flex-col items-center justify-center h-20 flex-shrink-0 px-2 border-b border-default/30 gap-1.5">
            <Link
              href="/admin"
              aria-label="VIP Nails Overview"
              className="outline-none focus:outline-none focus:ring-0 focus-visible:outline-none focus-visible:ring-0 active:outline-none active:ring-0 rounded-sm"
            >
              <Image
                src="/logo.png"
                alt="VIP NAILS"
                width={28}
                height={28}
                className="h-7 w-7 object-contain rounded-sm"
                priority
              />
            </Link>
            <button
              onClick={handleToggleSidebar}
              type="button"
              className="p-1 text-muted hover:text-primary hover:bg-m3-surface-container rounded-lg transition-colors outline-none focus:outline-none focus:ring-0 focus-visible:outline-none focus-visible:ring-0 active:outline-none active:ring-0"
              aria-label="Expand sidebar"
              aria-expanded={false}
              title="Expand sidebar"
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        ) : (
          <div className="flex items-center justify-between h-20 flex-shrink-0 px-4 border-b border-default/30">
            <Link
              href="/admin"
              className="flex items-center min-w-0 outline-none focus:outline-none focus:ring-0 focus-visible:outline-none focus-visible:ring-0 active:outline-none active:ring-0 rounded-md"
            >
              <Image
                src="/logo-ngang.png"
                alt="VIP NAILS"
                width={140}
                height={35}
                className="h-8 w-auto object-contain"
                priority
              />
            </Link>
            <button
              onClick={handleToggleSidebar}
              type="button"
              className="p-1.5 text-muted hover:text-primary hover:bg-m3-surface-container rounded-lg transition-colors outline-none focus:outline-none focus:ring-0 focus-visible:outline-none focus-visible:ring-0 active:outline-none active:ring-0"
              aria-label="Collapse sidebar"
              aria-expanded={true}
              title="Collapse sidebar"
            >
              <ChevronLeft className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
        )}

        {/* Navigation Content */}
        <div
          className="flex-1 flex flex-col overflow-y-auto px-2 py-2"
          onScroll={handleDismissOverlays}
        >
          <nav
            className={`flex-1 ${isCollapsed ? "space-y-2" : "space-y-3 px-1"}`}
            aria-label="Admin Navigation"
          >
            {/* Standalone Overview Item */}
            {isCollapsed ? (
              <div className="flex justify-center">
                <Link
                  href={overviewItem.href}
                  aria-label={overviewItem.name}
                  aria-current={isRouteActive(pathname, overviewItem.href) ? "page" : undefined}
                  title={overviewItem.name}
                  onMouseEnter={(e) => showTooltip(overviewItem.name, e.currentTarget)}
                  onMouseLeave={hideTooltip}
                  onFocus={(e) => showTooltip(overviewItem.name, e.currentTarget)}
                  onBlur={hideTooltip}
                  className={`group flex items-center justify-center w-11 h-11 rounded-full transition-all border-0 shadow-none outline-none focus:outline-none focus:ring-0 focus-visible:outline-none focus-visible:ring-0 active:outline-none active:ring-0 ${
                    isRouteActive(pathname, overviewItem.href)
                      ? "bg-m3-primary-container text-primary font-bold shadow-sm"
                      : "text-muted hover:bg-m3-surface-container-low hover:text-primary"
                  }`}
                >
                  <overviewItem.icon className="h-5 w-5 flex-shrink-0" aria-hidden="true" />
                  <span className="sr-only">{overviewItem.name}</span>
                </Link>
              </div>
            ) : (
              <Link
                href={overviewItem.href}
                className={`group flex items-center px-4 py-2.5 text-sm rounded-full transition-all border-0 shadow-none outline-none focus:outline-none focus:ring-0 focus-visible:outline-none focus-visible:ring-0 active:outline-none active:ring-0 ${
                  isRouteActive(pathname, overviewItem.href)
                    ? "bg-m3-primary-container text-primary font-bold"
                    : "text-muted hover:bg-m3-surface-container-low hover:text-primary font-medium"
                }`}
                aria-current={isRouteActive(pathname, overviewItem.href) ? "page" : undefined}
              >
                <overviewItem.icon
                  className={`mr-3 flex-shrink-0 h-5 w-5 transition-colors ${
                    isRouteActive(pathname, overviewItem.href) ? "text-primary" : "text-muted group-hover:text-primary"
                  }`}
                  aria-hidden="true"
                />
                <span className="truncate">{overviewItem.name}</span>
              </Link>
            )}

            {/* Separator after Standalone Overview */}
            {isCollapsed ? (
              <div className="my-1.5 mx-auto w-6 border-t border-default/60" aria-hidden="true" />
            ) : (
              <div className="my-1 mx-2 border-t border-default/40" aria-hidden="true" />
            )}

            {/* Four Collapsible Parent Groups */}
            {visibleGroups.map((group) => {
              const isExpanded = isGroupExpanded(group.id);
              const hasActiveChild = groupHasActiveChild(group, pathname);

              return isCollapsed ? (
                // Collapsed Rail: Parent Group Icon + Optional In-rail Children
                <div key={group.id} className="space-y-1">
                  <div className="flex justify-center">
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
                      className={`group flex items-center justify-center w-11 h-11 rounded-full transition-all border-0 shadow-none outline-none focus:outline-none focus:ring-0 focus-visible:outline-none focus-visible:ring-0 active:outline-none active:ring-0 relative ${
                        hasActiveChild
                          ? "bg-m3-surface-container-high text-primary font-bold shadow-sm"
                          : isExpanded
                          ? "bg-m3-surface-container text-primary"
                          : "text-muted hover:bg-m3-surface-container-low hover:text-primary"
                      }`}
                    >
                      <group.icon className="h-5 w-5 flex-shrink-0" aria-hidden="true" />
                      {hasActiveChild && (
                        <span
                          className="absolute top-2 right-2 h-2 w-2 rounded-full bg-primary"
                          aria-label="Contains active page"
                        />
                      )}
                      <span className="sr-only">{group.title}</span>
                    </button>
                  </div>

                  {/* Children visible in rail if group is expanded */}
                  {isExpanded && (
                    <div className="space-y-1 py-0.5 animate-in fade-in duration-200">
                      {group.items.map((item) => {
                        const isActive = isRouteActive(pathname, item.href);
                        return (
                          <div key={item.href} className="flex justify-center">
                            <Link
                              href={item.href}
                              aria-label={item.name}
                              aria-current={isActive ? "page" : undefined}
                              title={item.name}
                              onMouseEnter={(e) => showTooltip(item.name, e.currentTarget)}
                              onMouseLeave={hideTooltip}
                              onFocus={(e) => showTooltip(item.name, e.currentTarget)}
                              onBlur={hideTooltip}
                              className={`group flex items-center justify-center w-9 h-9 rounded-full transition-all border-0 shadow-none outline-none focus:outline-none focus:ring-0 focus-visible:outline-none focus-visible:ring-0 active:outline-none active:ring-0 ${
                                isActive
                                  ? "bg-m3-primary-container text-primary font-bold shadow-sm"
                                  : "text-muted hover:bg-m3-surface-container-low hover:text-primary"
                              }`}
                            >
                              <item.icon
                                className={`h-4.5 w-4.5 flex-shrink-0 transition-colors ${
                                  isActive ? "text-primary" : "text-muted group-hover:text-primary"
                                }`}
                                aria-hidden="true"
                              />
                              <span className="sr-only">{item.name}</span>
                            </Link>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  <div className="my-1.5 mx-auto w-6 border-t border-default/60" aria-hidden="true" />
                </div>
              ) : (
                // Expanded Sidebar: Accordion Parent Group Header & Animated Children
                <div key={group.id} className="space-y-1">
                  <button
                    onClick={() => toggleGroup(group.id)}
                    type="button"
                    aria-expanded={isExpanded}
                    aria-controls={`group-children-${group.id}`}
                    className={`w-full flex items-center justify-between px-3 py-2 text-xs font-bold uppercase tracking-wider rounded-xl transition-all border-0 shadow-none outline-none focus:outline-none focus:ring-0 focus-visible:outline-none focus-visible:ring-0 active:outline-none active:ring-0 select-none ${
                      hasActiveChild
                        ? "text-primary bg-m3-surface-container-low/70 font-extrabold"
                        : isExpanded
                        ? "text-primary bg-m3-surface-container-low/50 font-bold"
                        : "text-muted hover:text-primary hover:bg-m3-surface-container-low font-bold"
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <group.icon
                        className={`h-4 w-4 flex-shrink-0 ${hasActiveChild ? "text-primary" : "text-muted"}`}
                        aria-hidden="true"
                      />
                      <span className="truncate">{group.title}</span>
                      {hasActiveChild && (
                        <span
                          className="h-1.5 w-1.5 rounded-full bg-primary flex-shrink-0"
                          aria-label="Contains active page"
                        />
                      )}
                    </div>
                    <ChevronDown
                      className={`h-4 w-4 flex-shrink-0 text-muted transition-transform duration-200 ease-in-out motion-reduce:transition-none ${
                        isExpanded ? "rotate-0" : "-rotate-90"
                      }`}
                      aria-hidden="true"
                    />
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
                    <div className="overflow-hidden pl-3 space-y-1 pt-1">
                      {group.items.map((item) => {
                        const isActive = isRouteActive(pathname, item.href);
                        return (
                          <Link
                            key={item.href}
                            href={item.href}
                            className={`group flex items-center px-4 py-2 text-sm rounded-full transition-all border-0 shadow-none outline-none focus:outline-none focus:ring-0 focus-visible:outline-none focus-visible:ring-0 active:outline-none active:ring-0 ${
                              isActive
                                ? "bg-m3-primary-container text-primary font-bold"
                                : "text-muted hover:bg-m3-surface-container-low hover:text-primary font-medium"
                            }`}
                            aria-current={isActive ? "page" : undefined}
                          >
                            <item.icon
                              className={`mr-3 flex-shrink-0 h-4.5 w-4.5 transition-colors ${
                                isActive ? "text-primary" : "text-muted group-hover:text-primary"
                              }`}
                              aria-hidden="true"
                            />
                            <span className="truncate">{item.name}</span>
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
          <div className="flex-shrink-0 p-3 border-t border-default/30 flex justify-center">
            <button
              onClick={handleLogout}
              type="button"
              aria-label="Logout"
              title="Logout"
              onMouseEnter={(e) => showTooltip("Logout", e.currentTarget)}
              onMouseLeave={hideTooltip}
              onFocus={(e) => showTooltip("Logout", e.currentTarget)}
              onBlur={hideTooltip}
              className="flex items-center justify-center w-11 h-11 text-muted hover:text-error hover:bg-red-50 rounded-full transition-all border-0 shadow-none outline-none focus:outline-none focus:ring-0 focus-visible:outline-none focus-visible:ring-0 active:outline-none active:ring-0"
            >
              <LogOut className="h-5 w-5 flex-shrink-0" aria-hidden="true" />
              <span className="sr-only">Logout</span>
            </button>
          </div>
        ) : (
          <div className="flex-shrink-0 p-4 border-t border-default/30">
            <button
              onClick={handleLogout}
              type="button"
              className="w-full flex items-center px-4 py-3 text-sm font-semibold text-muted hover:text-error hover:bg-red-50 rounded-full transition-all border-0 shadow-none text-left outline-none focus:outline-none focus:ring-0 focus-visible:outline-none focus-visible:ring-0 active:outline-none active:ring-0"
              aria-label="Logout"
            >
              <LogOut className="inline-block h-5 w-5 mr-3" aria-hidden="true" />
              <span>Logout</span>
            </button>
          </div>
        )}
      </div>

      {/* Floating Tooltip for Icon-only Targets */}
      {isCollapsed && tooltip && (
        <div
          role="tooltip"
          className="pointer-events-none fixed z-50 px-2.5 py-1.5 text-xs font-semibold text-white bg-stone-900 rounded-md shadow-xl whitespace-nowrap animate-in fade-in duration-150"
          style={{
            left: "84px",
            top: `${tooltip.top}px`,
            transform: "translateY(-50%)",
          }}
        >
          {tooltip.text}
          <div
            className="absolute right-full top-1/2 -translate-y-1/2 border-4 border-transparent border-r-stone-900"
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
          className="fixed z-50 min-w-[190px] bg-stone-900 text-white rounded-xl shadow-2xl p-2 animate-in fade-in duration-150 border border-stone-800"
          style={{
            left: "84px",
            top: `${flyout.top}px`,
            transform: "translateY(-50%)",
          }}
        >
          {/* Arrow */}
          <div
            className="absolute right-full top-1/2 -translate-y-1/2 border-6 border-transparent border-r-stone-900"
            aria-hidden="true"
          />

          {/* Popover Header */}
          <div className="px-2.5 py-1.5 text-[11px] font-bold uppercase tracking-wider text-stone-400 border-b border-stone-800 flex items-center justify-between">
            <span>{flyout.group.title}</span>
            <span className="text-[10px] text-stone-500 font-normal">
              {isGroupExpanded(flyout.group.id) ? "Expanded" : "Click to open"}
            </span>
          </div>

          {/* Child Subpage Links */}
          <div className="pt-1.5 space-y-1">
            {flyout.group.items.map((child) => {
              const isActive = isRouteActive(pathname, child.href);
              return (
                <Link
                  key={child.href}
                  href={child.href}
                  onClick={handleDismissOverlays}
                  className={`flex items-center gap-2.5 px-2.5 py-2 text-xs rounded-lg transition-colors outline-none focus:outline-none focus:ring-0 focus-visible:outline-none focus-visible:ring-0 active:outline-none active:ring-0 ${
                    isActive
                      ? "bg-stone-800 text-white font-bold"
                      : "text-stone-300 hover:bg-stone-800/70 hover:text-white font-medium"
                  }`}
                >
                  <child.icon className="h-4 w-4 shrink-0 text-stone-400" aria-hidden="true" />
                  <span className="truncate">{child.name}</span>
                </Link>
              );
            })}
          </div>
        </div>
      )}
    </aside>
  );
}
