"use client";

import { useSyncExternalStore } from "react";
import {
  ButtonGroup as ArcButtonGroup,
  type ButtonGroupProps as ArcButtonGroupProps,
  type ButtonGroupItem,
  type ButtonGroupVariant,
  type ButtonGroupSize,
  type ButtonGroupOrientation,
  type ButtonGroupTone,
} from "../arc/button-group/button-group";

export type {
  ButtonGroupItem,
  ButtonGroupVariant,
  ButtonGroupSize,
  ButtonGroupOrientation,
  ButtonGroupTone,
};

export interface ButtonGroupProps extends ArcButtonGroupProps {
  /** Collapses labeled items that supply an icon down to icon-only below this Tailwind breakpoint. */
  compactBelow?: "sm" | "md";
}

function makeMediaStore(query: string) {
  return {
    subscribe: (callback: () => void) => {
      if (typeof window === "undefined") return () => {};
      const mql = window.matchMedia(query);
      mql.addEventListener("change", callback);
      return () => mql.removeEventListener("change", callback);
    },
    getSnapshot: () =>
      typeof window !== "undefined" && window.matchMedia(query).matches,
    getServerSnapshot: () => false,
  };
}

const smCompactStore = makeMediaStore("(max-width: 639px)");
const mdCompactStore = makeMediaStore("(max-width: 767px)");

export function ButtonGroup({
  items,
  compactBelow,
  ...props
}: ButtonGroupProps) {
  const isSmCompact = useSyncExternalStore(
    smCompactStore.subscribe,
    smCompactStore.getSnapshot,
    smCompactStore.getServerSnapshot,
  );
  const isMdCompact = useSyncExternalStore(
    mdCompactStore.subscribe,
    mdCompactStore.getSnapshot,
    mdCompactStore.getServerSnapshot,
  );

  const compact =
    compactBelow === "sm"
      ? isSmCompact
      : compactBelow === "md"
        ? isMdCompact
        : false;

  const resolvedItems = compact
    ? items.map((item) =>
        item.icon ? { ...item, iconOnly: true } : item,
      )
    : items;

  return (
    <span className="arc-ui inline-flex max-w-full align-middle">
      <ArcButtonGroup {...props} items={resolvedItems} />
    </span>
  );
}
