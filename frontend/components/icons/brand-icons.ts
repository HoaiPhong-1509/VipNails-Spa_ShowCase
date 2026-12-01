import { createLucideIcon } from "lucide-react";

/**
 * Brand icons constructed via Lucide's official `createLucideIcon` builder.
 * Follows the exact Lucide 24x24 grid, 2px stroke, and LucideIcon component interface.
 */
export const Facebook = createLucideIcon("facebook", [
  [
    "path",
    {
      d: "M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z",
      key: "fb-path",
    },
  ],
]);

export const Instagram = createLucideIcon("instagram", [
  [
    "rect",
    {
      width: "20",
      height: "20",
      x: "2",
      y: "2",
      rx: "5",
      ry: "5",
      key: "ig-rect",
    },
  ],
  [
    "path",
    {
      d: "M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z",
      key: "ig-path",
    },
  ],
  [
    "line",
    {
      x1: "17.5",
      x2: "17.51",
      y1: "6.5",
      y2: "6.5",
      key: "ig-line",
    },
  ],
]);

