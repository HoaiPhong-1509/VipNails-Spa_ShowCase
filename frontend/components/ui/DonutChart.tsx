"use client";

import * as React from "react";
import {
  DonutChart as ArcDonutChart,
  type DonutChartDatum,
  type DonutChartProps,
} from "../arc/donut-chart/donut-chart";

export type { DonutChartDatum, DonutChartProps };

export function DonutChart({ className, ...props }: DonutChartProps) {
  return (
    <ArcDonutChart
      {...props}
      className={["arc-ui", className].filter(Boolean).join(" ")}
    />
  );
}
