"use client";

import {
  CopyButton as ArcCopyButton,
  type CopyButtonProps,
} from "../arc/copy-button/copy-button";

export type { CopyButtonProps };

export function CopyButton({ className = "", ...props }: CopyButtonProps) {
  return (
    <ArcCopyButton
      {...props}
      className={["arc-ui", className].filter(Boolean).join(" ")}
    />
  );
}
