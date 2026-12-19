"use client";

import * as React from "react";
import { Volume2, VolumeX } from "lucide-react";
import { useOperationalRealtime } from "../OperationalRealtimeContext";

interface CategoryVisualMeta {
  label: string;
  badgeClassName: string;
}

const CATEGORY_META_MAP: Record<string, CategoryVisualMeta> = {
  SECURITY: {
    label: "Security",
    badgeClassName: "text-rose-700 bg-rose-50",
  },
  SYSTEM: {
    label: "System",
    badgeClassName: "text-purple-700 bg-purple-50",
  },
  APPOINTMENT: {
    label: "Appointment",
    badgeClassName: "text-blue-700 bg-blue-50",
  },
};

export function getCategoryVisualMeta(category: string): CategoryVisualMeta {
  return CATEGORY_META_MAP[category] ?? CATEGORY_META_MAP.APPOINTMENT;
}

export function mapNotificationTone(category: string): "info" | "warning" | "danger" {
  if (category === "SECURITY") return "danger";
  if (category === "SYSTEM") return "warning";
  return "info";
}

export function NotificationCategoryBadge({
  category,
  compact = false,
}: {
  category: string;
  compact?: boolean;
}) {
  const meta = getCategoryVisualMeta(category);
  const sizing = compact ? "text-[10px] px-1.5 py-0.5 rounded-md" : "text-[11px] px-2 py-0.5 rounded-full";

  return (
    <span className={`inline-flex items-center font-semibold ${sizing} ${meta.badgeClassName}`}>
      {meta.label}
    </span>
  );
}

export function formatRelativeNotificationTime(isoString: string): string {
  try {
    const timestamp = new Date(isoString).getTime();
    if (Number.isNaN(timestamp)) return isoString;
    const diffSeconds = Math.floor((Date.now() - timestamp) / 1000);
    if (diffSeconds < 60) return "Just now";
    const diffMinutes = Math.floor(diffSeconds / 60);
    if (diffMinutes < 60) return `${diffMinutes}m ago`;
    const diffHours = Math.floor(diffMinutes / 60);
    if (diffHours < 24) return `${diffHours}h ago`;
    const diffDays = Math.floor(diffHours / 24);
    if (diffDays < 7) return `${diffDays}d ago`;
    return new Date(isoString).toLocaleDateString();
  } catch {
    return isoString;
  }
}

export function formatFullNotificationTime(isoString: string): string {
  try {
    const date = new Date(isoString);
    if (Number.isNaN(date.getTime())) return isoString;
    return date.toLocaleString();
  } catch {
    return isoString;
  }
}

export function NotificationSoundToggleButton({
  compact = false,
}: {
  compact?: boolean;
}) {
  const { audioEnabled, toggleAudio } = useOperationalRealtime();

  return (
    <button
      type="button"
      onClick={toggleAudio}
      aria-pressed={audioEnabled}
      aria-label="Sound notifications"
      title={audioEnabled ? "Sound on" : "Sound off"}
      className={`inline-flex items-center gap-1.5 rounded-lg font-medium border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
        compact ? "px-2.5 py-1 text-[11px]" : "px-3 py-1.5 text-xs font-semibold"
      } ${
        audioEnabled
          ? "bg-blue-50 text-blue-700 border-blue-200 hover:bg-blue-100"
          : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
      }`}
    >
      {audioEnabled ? (
        <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
      ) : (
        <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />
      )}
      <span>{audioEnabled ? "Sound on" : "Sound off"}</span>
    </button>
  );
}
