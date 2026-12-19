"use client";

import {
  Badge as ArcBadge,
  type BadgeProps,
  type BadgeTone,
  type BadgeSize,
  type BadgeColor,
} from "../arc/badge/badge";

export type { BadgeProps, BadgeTone, BadgeSize, BadgeColor };

export function Badge({ className = "", ...props }: BadgeProps) {
  return (
    <ArcBadge
      {...props}
      className={["arc-ui", className].filter(Boolean).join(" ")}
    />
  );
}
