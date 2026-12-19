"use client";

import {
  Progress as ArcProgress,
  type ProgressProps,
} from "../arc/progress/progress";

export type { ProgressProps };

export function Progress({ className = "", ...props }: ProgressProps) {
  return (
    <ArcProgress
      {...props}
      className={["arc-ui", className].filter(Boolean).join(" ")}
    />
  );
}
