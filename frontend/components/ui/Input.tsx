import * as React from "react";

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className = "", label, error, id, ...props }, ref) => {
    const generatedId = React.useId();
    const inputId = id || generatedId;
    return (
      <div className="w-full flex flex-col gap-1.5">
        {label && (
          <label htmlFor={inputId} className="text-xs font-bold uppercase tracking-wider text-muted">
            {label}
          </label>
        )}
        <input
          id={inputId}
          ref={ref}
          className={`w-full rounded-2xl border-0 bg-m3-surface-container px-4 py-3 text-sm text-foreground placeholder:text-muted/50 focus:outline-none focus:ring-2 focus:ring-primary/20 shadow-none transition-all disabled:cursor-not-allowed disabled:opacity-50 ${
            error ? "bg-red-50 text-error focus:ring-error/30" : ""
          } ${className}`}
          {...props}
        />
        {error && <span className="text-xs font-medium text-error mt-0.5">{error}</span>}
      </div>
    );
  }
);
Input.displayName = "Input";

