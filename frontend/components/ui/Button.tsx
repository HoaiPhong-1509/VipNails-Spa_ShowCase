"use client";

import * as React from "react";
import {
  Button as ArcButton,
  type ButtonProps as ArcButtonProps,
} from "../arc/button/button";
import styles from "./Button.module.css";

export interface ButtonProps
  extends Omit<
    React.ButtonHTMLAttributes<HTMLButtonElement>,
    "onDrag" | "onDragEnd" | "onDragStart" | "onAnimationStart"
  > {
  variant?: "primary" | "secondary" | "ghost" | "danger" | "brand" | "accent";
  /** `default` maps to UIArc's `md`; `xl` is an app-only kiosk touch size. */
  size?: "default" | "sm" | "lg" | "xl";
  isLoading?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      className = "",
      variant = "primary",
      size = "default",
      type,
      disabled,
      isLoading,
      ...props
    },
    ref,
  ) => {
    const arcVariant: ArcButtonProps["variant"] =
      variant === "brand" || variant === "accent" ? "primary" : variant;
    const arcSize: ArcButtonProps["size"] =
      size === "default" || size === "xl" ? "md" : size;
    const classes = [
      "arc-ui",
      variant === "brand" ? styles.brand : "",
      variant === "accent" ? styles.accent : "",
      size === "xl" ? styles.xl : "",
      className,
    ]
      .filter(Boolean)
      .join(" ");
    // Disable native submit buttons while loading so Enter-to-submit cannot fire duplicate requests.
    const effectiveDisabled =
      Boolean(disabled) || (type === "submit" && Boolean(isLoading));

    return (
      <ArcButton
        ref={ref}
        type={type}
        variant={arcVariant}
        size={arcSize}
        disabled={effectiveDisabled}
        loading={isLoading}
        className={classes}
        {...props}
      />
    );
  },
);
Button.displayName = "Button";
