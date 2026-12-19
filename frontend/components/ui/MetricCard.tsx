"use client";

import * as React from "react";
import {
  MetricCard as ArcMetricCard,
  type MetricCardProps,
} from "../arc/metric-card/metric-card";

export type { MetricCardProps };

export function MetricCard({ className, ...props }: MetricCardProps) {
  return (
    <ArcMetricCard
      {...props}
      className={["arc-ui", className].filter(Boolean).join(" ")}
    />
  );
}
