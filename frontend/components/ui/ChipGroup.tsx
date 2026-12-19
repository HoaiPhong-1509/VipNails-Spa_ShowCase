"use client";

import {
  ChipGroup as ArcChipGroup,
  type ChipGroupProps,
  type ChipOption,
} from "../arc/chip-group/chip-group";
import styles from "./ChipGroup.module.css";

export type { ChipGroupProps, ChipOption };

export function ChipGroup({ className = "", ...props }: ChipGroupProps) {
  return (
    <ArcChipGroup
      {...props}
      className={["arc-ui", styles.root, className].filter(Boolean).join(" ")}
    />
  );
}
