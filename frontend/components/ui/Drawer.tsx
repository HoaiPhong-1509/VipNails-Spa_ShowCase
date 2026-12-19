"use client";

import * as React from "react";
import {
  Drawer,
  DrawerTrigger,
  DrawerClose,
  DrawerContent as ArcDrawerContent,
  useDrawerItem,
  type DrawerContentProps,
} from "../arc/drawer/drawer";

export { Drawer, DrawerTrigger, DrawerClose, useDrawerItem };
export type { DrawerContentProps };

export function DrawerContent({ className, ...props }: DrawerContentProps) {
  return (
    <ArcDrawerContent
      {...props}
      className={["arc-ui arc-ui-ops", className].filter(Boolean).join(" ")}
    />
  );
}
