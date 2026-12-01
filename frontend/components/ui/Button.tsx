import * as React from "react";

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "ghost" | "danger";
  size?: "default" | "sm" | "lg";
  isLoading?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      className = "",
      variant = "primary",
      size = "default",
      isLoading,
      children,
      disabled,
      ...props
    },
    ref
  ) => {
    const baseStyles =
      "inline-flex items-center justify-center font-semibold transition-all focus:outline-none disabled:opacity-50 disabled:pointer-events-none active:scale-[0.98] cursor-pointer select-none";

    let variantStyles = "";
    if (variant === "primary") {
      variantStyles =
        "bg-blue-600 text-white hover:bg-blue-700 active:bg-blue-800 shadow-2xs border border-transparent";
    } else if (variant === "secondary") {
      variantStyles =
        "bg-white text-slate-700 hover:bg-slate-50 hover:text-slate-900 border border-slate-200 shadow-2xs";
    } else if (variant === "ghost") {
      variantStyles =
        "text-slate-600 hover:text-slate-900 hover:bg-slate-100 border border-transparent";
    } else if (variant === "danger") {
      variantStyles =
        "bg-rose-600 text-white hover:bg-rose-700 active:bg-rose-800 shadow-2xs border border-transparent";
    }

    let sizeStyles = "";
    if (size === "default") {
      sizeStyles = "px-4 py-2 rounded-lg text-xs sm:text-sm";
    } else if (size === "sm") {
      sizeStyles = "px-3 py-1.5 rounded-lg text-xs";
    } else if (size === "lg") {
      sizeStyles = "px-5 py-2.5 rounded-lg text-sm sm:text-base";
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
