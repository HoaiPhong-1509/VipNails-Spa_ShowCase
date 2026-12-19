"use client";

import * as React from "react";
import { Input as ArcInput } from "../arc/input/input";

export interface InputProps
  extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  description?: string;
  error?: string;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  (
    { className = "", label, description, error, required, ...props },
    ref,
  ) => {
    // Preserve the existing required marker while UIArc owns the field shell.
    const displayLabel = label
      ? required && !label.trim().endsWith("*")
        ? `${label} *`
        : label
      : undefined;

    return (
      <div className="arc-ui w-full">
        <ArcInput
          ref={ref}
          label={displayLabel}
          description={description}
          error={error}
          required={required}
          className={className}
          {...props}
        />
      </div>
    );
  },
);
Input.displayName = "Input";
