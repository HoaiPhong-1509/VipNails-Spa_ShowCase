"use client";

import * as React from "react";
import { AdminSidebarProvider, useAdminSidebar } from "./AdminSidebarContext";
import { AdminThemeProvider } from "./AdminThemeContext";
import { SalonTimezoneProvider } from "./SalonTimezoneContext";
import { NotificationProvider } from "./notifications/NotificationContext";
import { OperationalRealtimeProvider } from "./OperationalRealtimeContext";
import { AdminSidebar } from "./AdminSidebar";
import { AdminMobileNav } from "./AdminMobileNav";
import { AdminTopBar } from "./AdminTopBar";

function DashboardLayoutContent({ children }: { children: React.ReactNode }) {
  const { isCollapsed, isMounted } = useAdminSidebar();

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col md:flex-row">
      <AdminMobileNav />
      <AdminSidebar />

      {/* Main Content with dynamic margin responding to sidebar width */}
      <div
        className={`flex-1 flex flex-col min-w-0 ${isMounted ? "transition-[margin-left] duration-300 ease-in-out motion-reduce:transition-none" : ""
          } ${isCollapsed ? "md:ml-20" : "md:ml-64"}`}
      >
        <AdminTopBar />
        <main className="flex-1 p-4 pb-20 sm:p-5 sm:pb-20 lg:p-6 overflow-y-auto">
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
    <AdminThemeProvider>
      <SalonTimezoneProvider>
        <AdminSidebarProvider>
          <OperationalRealtimeProvider>
            <NotificationProvider>
              <DashboardLayoutContent>{children}</DashboardLayoutContent>
            </NotificationProvider>
          </OperationalRealtimeProvider>
        </AdminSidebarProvider>
      </SalonTimezoneProvider>
    </AdminThemeProvider>
  );
}
