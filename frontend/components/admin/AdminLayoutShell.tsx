"use client";

import * as React from "react";
import { AdminSidebarProvider, useAdminSidebar } from "./AdminSidebarContext";
import { AdminSidebar } from "./AdminSidebar";
import { AdminMobileNav } from "./AdminMobileNav";

function DashboardLayoutContent({ children }: { children: React.ReactNode }) {
  const { isCollapsed, isMounted } = useAdminSidebar();

  return (
    <div className="min-h-screen bg-[#FAF5F7] flex flex-col md:flex-row">
      <AdminMobileNav />
      <AdminSidebar />

      {/* Main Content with dynamic margin responding to sidebar width */}
      <div
        className={`flex-1 flex flex-col ${
          isMounted ? "transition-[margin-left] duration-300 ease-in-out motion-reduce:transition-none" : ""
        } ${isCollapsed ? "md:ml-20" : "md:ml-64"}`}
      >
        <main className="flex-1 p-4 sm:p-6 lg:p-8 overflow-y-auto">
          <div className="max-w-7xl mx-auto">
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}

export function AdminLayoutShell({ children }: { children: React.ReactNode }) {
  return (
    <AdminSidebarProvider>
      <DashboardLayoutContent>{children}</DashboardLayoutContent>
    </AdminSidebarProvider>
  );
}
