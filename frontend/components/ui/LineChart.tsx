"use client";

import * as React from "react";
import {
  LineChart as ArcLineChart,
  type LineChartDatum,
  type LineChartProps,
  type LineChartSeries,
} from "../arc/line-chart/line-chart";

export type { LineChartDatum, LineChartProps, LineChartSeries };

export function LineChart({ className, ...props }: LineChartProps) {
  return (
    <ArcLineChart
      {...props}
      className={["arc-ui", className].filter(Boolean).join(" ")}
    />
  );
}
