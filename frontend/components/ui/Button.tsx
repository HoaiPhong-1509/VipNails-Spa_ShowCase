import * as React from "react";

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "ghost" | "danger";
  size?: "default" | "sm" | "lg";
  isLoading?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className = "", variant = "primary", size = "default", isLoading, children, disabled, ...props }, ref) => {
    const baseStyles = "inline-flex items-center justify-center font-bold transition-all focus:outline-none focus:ring-2 focus:ring-primary/20 disabled:opacity-50 disabled:pointer-events-none active:scale-[0.98] border-0 shadow-none";
    
    let variantStyles = "";
    if (variant === "primary") {
      variantStyles = "bg-primary text-white hover:bg-primary-hover";
    } else if (variant === "secondary") {
      variantStyles = "bg-m3-surface-container text-primary hover:bg-m3-surface-container-high";
    } else if (variant === "ghost") {
      variantStyles = "text-muted hover:text-primary hover:bg-m3-surface-container-low";
    } else if (variant === "danger") {
      variantStyles = "bg-red-50 text-error hover:bg-red-100";
    }

    let sizeStyles = "";
    if (size === "default") {
      sizeStyles = "px-6 py-2.5 rounded-full text-sm";
    } else if (size === "sm") {
      sizeStyles = "px-4 py-1.5 rounded-full text-xs";
    } else if (size === "lg") {
      sizeStyles = "px-8 py-3.5 rounded-full text-base";
    }

    return (
      <button
        ref={ref}
        disabled={disabled || isLoading}
        className={`${baseStyles} ${variantStyles} ${sizeStyles} ${className}`}
        {...props}
      >
        {isLoading ? (
          <span className="mr-2 inline-block h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
        ) : null}
        {children}
      </button>
    );
  }
);
Button.displayName = "Button";

