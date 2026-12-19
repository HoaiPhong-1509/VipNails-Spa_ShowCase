"use client";

import * as React from "react";
import {
  ThemeSwitch as ArcThemeSwitch,
  type Theme,
  type ThemeSwitchProps,
  type ThemeSwitchVariant,
} from "../arc/theme-switch/theme-switch";

export type { Theme, ThemeSwitchProps, ThemeSwitchVariant };

export function ThemeSwitch({ className, ...props }: ThemeSwitchProps) {
  return (
    <ArcThemeSwitch
      {...props}
      className={["arc-ui", className].filter(Boolean).join(" ")}
    />
  );
}
