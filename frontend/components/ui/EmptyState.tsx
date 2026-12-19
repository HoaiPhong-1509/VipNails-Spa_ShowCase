"use client";

import {
  EmptyState as ArcEmptyState,
  type EmptyStateProps,
} from "../arc/empty-state/empty-state";

export type { EmptyStateProps };

export function EmptyState({ className = "", ...props }: EmptyStateProps) {
  return (
    <ArcEmptyState
      {...props}
      className={["arc-ui", className].filter(Boolean).join(" ")}
    />
  );
}
