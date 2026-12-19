"use client";

import * as React from "react";
import { flushSync } from "react-dom";
import type { Theme } from "../ui/ThemeSwitch";

const ADMIN_THEME_STORAGE_KEY = "vip-admin-theme";

interface AdminThemeContextValue {
  theme: Theme;
  setTheme: (next: Theme) => void;
  toggleTheme: () => void;
}

const AdminThemeContext = React.createContext<AdminThemeContextValue>({
  theme: "light",
  setTheme: () => {},
  toggleTheme: () => {},
});

const listeners = new Set<() => void>();

function readStoredTheme(): Theme {
  if (typeof window === "undefined") return "light";
  try {
    return window.localStorage.getItem(ADMIN_THEME_STORAGE_KEY) === "dark"
      ? "dark"
      : "light";
  } catch {
    return "light";
  }
}

function getServerSnapshot(): Theme {
  return "light";
}

function emitThemeChange() {
  for (const listener of listeners) {
    listener();
  }
}

function subscribeTheme(listener: () => void): () => void {
  listeners.add(listener);

  if (typeof window === "undefined") {
    return () => {
      listeners.delete(listener);
    };
  }

  const handleStorage = (event: StorageEvent) => {
    if (event.key === ADMIN_THEME_STORAGE_KEY) {
      listener();
    }
  };
  window.addEventListener("storage", handleStorage);

  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", handleStorage);
  };
}

function applyThemeToDom(theme: Theme) {
  if (typeof document === "undefined") return;
  document.documentElement.setAttribute("data-admin-theme", theme);
}

export function AdminThemeProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const theme = React.useSyncExternalStore(
    subscribeTheme,
    readStoredTheme,
    getServerSnapshot,
  );

  React.useEffect(() => {
    applyThemeToDom(theme);
  }, [theme]);

  React.useEffect(() => {
    return () => {
      if (typeof document !== "undefined") {
        document.documentElement.removeAttribute("data-admin-theme");
      }
    };
  }, []);

  const setTheme = React.useCallback((next: Theme) => {
    const commit = () => {
      try {
        window.localStorage.setItem(ADMIN_THEME_STORAGE_KEY, next);
      } catch {}
      applyThemeToDom(next);
      emitThemeChange();
    };

    if (typeof document === "undefined" || typeof window === "undefined") {
      return;
    }

    const docWithTransition = document as Document & {
      startViewTransition?: (cb: () => void) => { finished: Promise<void> };
    };
    const prefersReduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;

    if (!prefersReduced && typeof docWithTransition.startViewTransition === "function") {
      try {
        docWithTransition.startViewTransition(() => {
          flushSync(commit);
        });
        return;
      } catch {
        // Fallback cleanly to synchronous update if ViewTransition cannot run.
      }
    }

    commit();
  }, []);

  const toggleTheme = React.useCallback(() => {
    setTheme(theme === "dark" ? "light" : "dark");
  }, [setTheme, theme]);

  const value = React.useMemo(
    () => ({ theme, setTheme, toggleTheme }),
    [theme, setTheme, toggleTheme],
  );

  return (
    <AdminThemeContext.Provider value={value}>
      {children}
    </AdminThemeContext.Provider>
  );
}

export function useAdminTheme(): AdminThemeContextValue {
  return React.useContext(AdminThemeContext);
}
