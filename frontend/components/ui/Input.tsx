import * as React from "react";

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className = "", label, error, id, required, ...props }, ref) => {
    const generatedId = React.useId();
    const inputId = id || generatedId;
    return (
      <div className="w-full flex flex-col gap-1.5">
        {label && (
          <label htmlFor={inputId} className="text-xs font-semibold text-slate-700 select-none flex items-center justify-between">
            <span>{label}</span>
            {required && <span className="text-rose-500 font-bold ml-1">*</span>}
          </label>
        )}
        <input
          id={inputId}
          ref={ref}
          required={required}
          className={`w-full rounded-lg bg-slate-50 border border-slate-200/80 px-3.5 py-2 text-sm text-slate-900 font-medium placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 transition-all disabled:cursor-not-allowed disabled:opacity-50 ${
            error ? "border-rose-300 bg-rose-50/50 text-rose-900 focus:ring-rose-500/20 focus:border-rose-500" : ""
          } ${className}`}
          {...props}
        />
        {error && <span className="text-xs font-medium text-rose-600 mt-0.5">{error}</span>}
      </div>
    );
  }
);
Input.displayName = "Input";

