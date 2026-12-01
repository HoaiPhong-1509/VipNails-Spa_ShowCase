"use client";

import * as React from "react";
import { formatInTimeZone, toZonedTime } from "date-fns-tz";
import { addDays, parseISO } from "date-fns";
import { fetchApi } from "../../lib/api-client";

export const DEFAULT_SALON_TIMEZONE = "America/New_York";

export interface SalonTimezoneContextValue {
  timezone: string;
  isLoading: boolean;
  todayStr: string;
  tomorrowStr: string;
  refreshTimezone: () => Promise<void>;
  setSalonTimezone: (tz: string) => void;
  formatTime: (dateOrIso: string | Date | null | undefined, pattern?: string) => string;
  formatDate: (dateOrIso: string | Date | null | undefined, pattern?: string) => string;
  formatDateTime: (dateOrIso: string | Date | null | undefined, pattern?: string) => string;
}

const SalonTimezoneContext = React.createContext<SalonTimezoneContextValue | null>(null);

function safeParseDate(val: string | Date | null | undefined): Date | null {
  if (!val) return null;
  if (val instanceof Date) return isNaN(val.getTime()) ? null : val;
  try {
    const parsed = parseISO(val);
    return isNaN(parsed.getTime()) ? null : parsed;
  } catch {
    return null;
  }
}

export function SalonTimezoneProvider({ children }: { children: React.ReactNode }) {
  const [timezone, setTimezoneState] = React.useState<string>(DEFAULT_SALON_TIMEZONE);
  const [isLoading, setIsLoading] = React.useState<boolean>(true);

  const refreshTimezone = React.useCallback(async () => {
    try {
      const res = await fetchApi<{ settings?: { timezone?: string } }>("/api/public/business");
      if (res?.settings?.timezone) {
        setTimezoneState(res.settings.timezone);
      }
    } catch {
      // Fallback silently to default timezone
    } finally {
      setIsLoading(false);
    }
  }, []);

  React.useEffect(() => {
    let isMounted = true;
    fetchApi<{ settings?: { timezone?: string } }>("/api/public/business")
      .then((res) => {
        if (isMounted && res?.settings?.timezone) {
          setTimezoneState(res.settings.timezone);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (isMounted) {
          setIsLoading(false);
        }
      });

    const handleTimezoneUpdate = (e: Event) => {
      const customEvent = e as CustomEvent<{ timezone?: string }>;
      if (customEvent.detail?.timezone) {
        setTimezoneState(customEvent.detail.timezone);
      } else {
        refreshTimezone();
      }
    };

    window.addEventListener("vip-salon-timezone-updated", handleTimezoneUpdate);
    return () => {
      isMounted = false;
      window.removeEventListener("vip-salon-timezone-updated", handleTimezoneUpdate);
    };
  }, [refreshTimezone]);

  const setSalonTimezone = React.useCallback((tz: string) => {
    setTimezoneState(tz);
    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("vip-salon-timezone-updated", { detail: { timezone: tz } })
      );
    }
  }, []);

  const todayStr = React.useMemo(() => {
    try {
      return formatInTimeZone(new Date(), timezone, "yyyy-MM-dd");
    } catch {
      return new Date().toISOString().slice(0, 10);
    }
  }, [timezone]);

  const tomorrowStr = React.useMemo(() => {
    try {
      const nowZoned = toZonedTime(new Date(), timezone);
      const tomorrowZoned = addDays(nowZoned, 1);
      return formatInTimeZone(tomorrowZoned, timezone, "yyyy-MM-dd");
    } catch {
      const d = new Date();
      d.setDate(d.getDate() + 1);
      return d.toISOString().slice(0, 10);
    }
  }, [timezone]);

  const formatTime = React.useCallback(
    (dateOrIso: string | Date | null | undefined, pattern = "h:mm a"): string => {
      const d = safeParseDate(dateOrIso);
      if (!d) return "—";
      try {
        return formatInTimeZone(d, timezone, pattern);
      } catch {
        return "—";
      }
    },
    [timezone]
  );

  const formatDate = React.useCallback(
    (dateOrIso: string | Date | null | undefined, pattern = "MMM d, yyyy"): string => {
      const d = safeParseDate(dateOrIso);
      if (!d) return "—";
      try {
        return formatInTimeZone(d, timezone, pattern);
      } catch {
        return "—";
      }
    },
    [timezone]
  );

  const formatDateTime = React.useCallback(
    (
      dateOrIso: string | Date | null | undefined,
      pattern = "MMM d, yyyy 'at' h:mm a"
    ): string => {
      const d = safeParseDate(dateOrIso);
      if (!d) return "—";
      try {
        return formatInTimeZone(d, timezone, pattern);
      } catch {
        return "—";
      }
    },
    [timezone]
  );

  const contextValue = React.useMemo<SalonTimezoneContextValue>(
    () => ({
      timezone,
      isLoading,
      todayStr,
      tomorrowStr,
      refreshTimezone,
      setSalonTimezone,
      formatTime,
      formatDate,
      formatDateTime,
    }),
    [
      timezone,
      isLoading,
      todayStr,
      tomorrowStr,
      refreshTimezone,
      setSalonTimezone,
      formatTime,
      formatDate,
      formatDateTime,
    ]
  );

  return (
    <SalonTimezoneContext.Provider value={contextValue}>
      {children}
    </SalonTimezoneContext.Provider>
  );
}

const FALLBACK_CONTEXT_VALUE: SalonTimezoneContextValue = {
  timezone: DEFAULT_SALON_TIMEZONE,
  isLoading: false,
  todayStr: new Date().toISOString().slice(0, 10),
  tomorrowStr: new Date(Date.now() + 86400000).toISOString().slice(0, 10),
  refreshTimezone: async () => {},
  setSalonTimezone: () => {},
  formatTime: (val, pattern = "h:mm a") => {
    const d = safeParseDate(val);
    if (!d) return "—";
    try {
      return formatInTimeZone(d, DEFAULT_SALON_TIMEZONE, pattern);
    } catch {
      return "—";
    }
  },
  formatDate: (val, pattern = "MMM d, yyyy") => {
    const d = safeParseDate(val);
    if (!d) return "—";
    try {
      return formatInTimeZone(d, DEFAULT_SALON_TIMEZONE, pattern);
    } catch {
      return "—";
    }
  },
  formatDateTime: (val, pattern = "MMM d, yyyy 'at' h:mm a") => {
    const d = safeParseDate(val);
    if (!d) return "—";
    try {
      return formatInTimeZone(d, DEFAULT_SALON_TIMEZONE, pattern);
    } catch {
      return "—";
    }
  },
};

export function useSalonTimezone(): SalonTimezoneContextValue {
  const context = React.useContext(SalonTimezoneContext);
  return context ?? FALLBACK_CONTEXT_VALUE;
}
