"use client";

import * as React from "react";
import { usePathname } from "next/navigation";
import { getGroupIdForPath } from "./admin-nav";

const STORAGE_KEY_SIDEBAR = "vip_admin_sidebar_collapsed";
const STORAGE_KEY_GROUPS = "vip_admin_expanded_groups";

const emptySubscribe = () => () => {};

export function useIsMounted(): boolean {
  return React.useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );
}

// Client-side external store for sidebar collapsed state
let clientCollapsedState = false;
let sidebarInitialized = false;
const sidebarListeners = new Set<() => void>();

function getClientCollapsed(): boolean {
  if (typeof window !== "undefined" && !sidebarInitialized) {
    sidebarInitialized = true;
    try {
      clientCollapsedState = localStorage.getItem(STORAGE_KEY_SIDEBAR) === "true";
    } catch {}
  }
  return clientCollapsedState;
}

function getServerCollapsed(): boolean {
  return false;
}

function subscribeSidebar(listener: () => void) {
  sidebarListeners.add(listener);
  return () => {
    sidebarListeners.delete(listener);
  };
}

function notifySidebar() {
  for (const listener of sidebarListeners) {
    listener();
  }
}

// Client-side external store for group expansion states
const DEFAULT_GROUPS: Record<string, boolean> = {
  workspace: false,
  customers: false,
  business: false,
  operations: false,
  administration: false,
};

let clientGroupsState: Record<string, boolean> = { ...DEFAULT_GROUPS };
let groupsInitialized = false;
const groupListeners = new Set<() => void>();

function getClientGroups(): Record<string, boolean> {
  if (typeof window !== "undefined" && !groupsInitialized) {
    groupsInitialized = true;
    try {
      const stored = localStorage.getItem(STORAGE_KEY_GROUPS);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (typeof parsed === "object" && parsed !== null) {
          clientGroupsState = { ...DEFAULT_GROUPS, ...parsed };
        }
      }
    } catch {}

    // Priority: Auto-expand parent group on initial load if on a child route
    try {
      const activeGroup = getGroupIdForPath(window.location.pathname);
      if (activeGroup) {
        clientGroupsState[activeGroup] = true;
      }
    } catch {}
  }
  return clientGroupsState;
}

function getServerGroups(): Record<string, boolean> {
  return DEFAULT_GROUPS;
}

function subscribeGroups(listener: () => void) {
  groupListeners.add(listener);
  return () => {
    groupListeners.delete(listener);
  };
}

function notifyGroups() {
  for (const listener of groupListeners) {
    listener();
  }
}

interface AdminSidebarContextValue {
  isCollapsed: boolean;
  isMounted: boolean;
  toggleSidebar: () => void;
  setCollapsed: (collapsed: boolean) => void;

  expandedGroups: Record<string, boolean>;
  toggleGroup: (groupId: string) => void;
  isGroupExpanded: (groupId: string) => boolean;
  setGroupExpanded: (groupId: string, expanded: boolean) => void;
}

const AdminSidebarContext = React.createContext<AdminSidebarContextValue | undefined>(undefined);

export function AdminSidebarProvider({ children }: { children: React.ReactNode }) {
  const isMounted = useIsMounted();
  const pathname = usePathname();

  const isCollapsed = React.useSyncExternalStore(
    subscribeSidebar,
    getClientCollapsed,
    getServerCollapsed,
  );

  const expandedGroups = React.useSyncExternalStore(
    subscribeGroups,
    getClientGroups,
    getServerGroups,
  );

  // Auto-expand parent group on navigation to a child route
  const lastPathnameRef = React.useRef(pathname);
  React.useEffect(() => {
    if (pathname !== lastPathnameRef.current) {
      lastPathnameRef.current = pathname;
      const activeGroupId = getGroupIdForPath(pathname);
      if (activeGroupId && !clientGroupsState[activeGroupId]) {
        clientGroupsState = { ...clientGroupsState, [activeGroupId]: true };
        try {
          localStorage.setItem(STORAGE_KEY_GROUPS, JSON.stringify(clientGroupsState));
        } catch {}
        notifyGroups();
      }
    }
  }, [pathname]);

  const setCollapsed = React.useCallback((collapsed: boolean) => {
    clientCollapsedState = collapsed;
    try {
      localStorage.setItem(STORAGE_KEY_SIDEBAR, String(collapsed));
    } catch {}
    notifySidebar();
  }, []);

  const toggleSidebar = React.useCallback(() => {
    setCollapsed(!clientCollapsedState);
  }, [setCollapsed]);

  const setGroupExpanded = React.useCallback((groupId: string, expanded: boolean) => {
    clientGroupsState = { ...clientGroupsState, [groupId]: expanded };
    try {
      localStorage.setItem(STORAGE_KEY_GROUPS, JSON.stringify(clientGroupsState));
    } catch {}
    notifyGroups();
  }, []);

  const toggleGroup = React.useCallback((groupId: string) => {
    const nextState = !clientGroupsState[groupId];
    setGroupExpanded(groupId, nextState);
  }, [setGroupExpanded]);

  const isGroupExpanded = React.useCallback(
    (groupId: string) => !!expandedGroups[groupId],
    [expandedGroups],
  );

  return (
    <AdminSidebarContext.Provider
      value={{
        isCollapsed,
        isMounted,
        toggleSidebar,
        setCollapsed,
        expandedGroups,
        toggleGroup,
        isGroupExpanded,
        setGroupExpanded,
      }}
    >
      {children}
    </AdminSidebarContext.Provider>
  );
}

export function useAdminSidebar(): AdminSidebarContextValue {
  const context = React.useContext(AdminSidebarContext);
  if (!context) {
    throw new Error("useAdminSidebar must be used within an AdminSidebarProvider");
  }
  return context;
}
