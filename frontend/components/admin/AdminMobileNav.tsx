"use client";

import * as React from "react";
import Link from "next/link";
import Image from "next/image";
import { Menu, X, LogOut, ChevronDown } from "lucide-react";
import { useAdminNav, isRouteActive, groupHasActiveChild } from "./admin-nav";
import { useAdminSidebar } from "./AdminSidebarContext";

export function AdminMobileNav() {
  const [isOpen, setIsOpen] = React.useState(false);
  const { pathname, overviewItem, visibleGroups, handleLogout } = useAdminNav();
  const { toggleGroup, isGroupExpanded } = useAdminSidebar();

  return (
    <div className="md:hidden">
      {/* Mobile Top Bar */}
      <div className="flex items-center justify-between h-16 px-4 bg-white border-0 shadow-none">
        <Image
          src="/logo-ngang.png"
          alt="VIP NAILS"
          width={140}
          height={35}
          className="h-8 w-auto object-contain"
          priority
        />
        <button
          onClick={() => setIsOpen(!isOpen)}
          type="button"
          className="p-2.5 text-muted hover:text-primary hover:bg-m3-surface-container rounded-full outline-none focus:outline-none focus:ring-0 focus-visible:outline-none focus-visible:ring-0 active:outline-none active:ring-0 border-0 shadow-none transition-all"
          aria-label={isOpen ? "Close sidebar" : "Open sidebar"}
          aria-expanded={isOpen}
        >
          {isOpen ? <X className="h-6 w-6" aria-hidden="true" /> : <Menu className="h-6 w-6" aria-hidden="true" />}
        </button>
      </div>

      {/* Mobile Drawer */}
      {isOpen && (
        <div
          className="relative z-50 md:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Admin Navigation Menu"
        >
          <div
            className="fixed inset-0 bg-stone-900/60 backdrop-blur-sm animate-in fade-in duration-200"
            onClick={() => setIsOpen(false)}
            aria-hidden="true"
          />

          <div className="fixed inset-y-0 left-0 flex w-full max-w-xs flex-col bg-white pb-4 rounded-r-[32px] shadow-2xl border-0 animate-in slide-in-from-left duration-300">
            {/* Drawer Header */}
            <div className="flex items-center justify-between px-6 pt-6 pb-2">
              <Image
                src="/logo-ngang.png"
                alt="VIP NAILS"
                width={140}
                height={35}
                className="h-8 w-auto object-contain"
                priority
              />
              <button
                onClick={() => setIsOpen(false)}
                type="button"
                className="p-2 text-muted hover:text-primary hover:bg-m3-surface-container rounded-full transition-all border-0 shadow-none outline-none focus:outline-none focus:ring-0 focus-visible:outline-none focus-visible:ring-0 active:outline-none active:ring-0"
                aria-label="Close sidebar"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            {/* Navigation Body */}
            <div className="mt-4 flex-1 h-0 overflow-y-auto px-4">
              <nav className="space-y-3" aria-label="Mobile Admin Navigation">
                {/* Standalone Overview Item */}
                <Link
                  href={overviewItem.href}
                  onClick={() => setIsOpen(false)}
                  className={`group flex items-center px-4 py-2.5 text-sm rounded-full transition-all border-0 shadow-none outline-none focus:outline-none focus:ring-0 focus-visible:outline-none focus-visible:ring-0 active:outline-none active:ring-0 ${
                    isRouteActive(pathname, overviewItem.href)
                      ? "bg-m3-primary-container text-primary font-bold"
                      : "text-muted hover:bg-m3-surface-container-low hover:text-primary font-medium"
                  }`}
                  aria-current={isRouteActive(pathname, overviewItem.href) ? "page" : undefined}
                >
                  <overviewItem.icon
                    className={`mr-3 flex-shrink-0 h-5 w-5 transition-colors ${
                      isRouteActive(pathname, overviewItem.href)
                        ? "text-primary"
                        : "text-muted group-hover:text-primary"
                    }`}
                    aria-hidden="true"
                  />
                  <span>{overviewItem.name}</span>
                </Link>

                <div className="my-1 border-t border-default/40" aria-hidden="true" />

                {/* Four Collapsible Parent Groups */}
                {visibleGroups.map((group) => {
                  const isExpanded = isGroupExpanded(group.id);
                  const hasActiveChild = groupHasActiveChild(group, pathname);

                  return (
                    <div key={group.id} className="space-y-1">
                      <button
                        onClick={() => toggleGroup(group.id)}
                        type="button"
                        aria-expanded={isExpanded}
                        aria-controls={`mobile-group-${group.id}`}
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

                      {/* Expandable Children */}
                      <div
                        id={`mobile-group-${group.id}`}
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
                                onClick={() => setIsOpen(false)}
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
                                <span>{item.name}</span>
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

            {/* Logout Action (Separated at bottom) */}
            <div className="flex-shrink-0 p-4 border-t border-default/30">
              <button
                onClick={async () => {
                  setIsOpen(false);
                  await handleLogout();
                }}
                type="button"
                className="flex w-full items-center px-4 py-3 text-sm font-semibold text-muted hover:text-error hover:bg-red-50 rounded-full transition-all border-0 shadow-none text-left outline-none focus:outline-none focus:ring-0 focus-visible:outline-none focus-visible:ring-0 active:outline-none active:ring-0"
                aria-label="Logout"
              >
                <LogOut className="mr-3 h-5 w-5" aria-hidden="true" />
                <span>Logout</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
