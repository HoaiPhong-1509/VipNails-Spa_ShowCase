"use client";

import * as React from "react";
import { Textarea as ArcTextarea } from "../arc/textarea/textarea";

export interface TextareaProps
  extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  description?: string;
  error?: string;
}

export const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(
  (
    { className = "", label, description, error, required, ...props },
    ref,
  ) => {
    const displayLabel = label
      ? required && !label.trim().endsWith("*")
        ? `${label} *`
        : label
      : undefined;

    return (
      <div className="arc-ui w-full">
        <ArcTextarea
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
Textarea.displayName = "Textarea";
