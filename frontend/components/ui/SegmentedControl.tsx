"use client";

import ArcSegmentedControl, {
  type SegmentedControlProps,
  type Segment,
} from "../arc/segmented-control/segmented-control";

export type { SegmentedControlProps, Segment };

export function SegmentedControl({
  className = "",
  ...props
}: SegmentedControlProps) {
  return (
    <ArcSegmentedControl
      {...props}
      className={["arc-ui", className].filter(Boolean).join(" ")}
    />
  );
}
