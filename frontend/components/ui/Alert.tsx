import * as React from "react";
import { CheckCircle2, AlertCircle, Info, AlertTriangle, X } from "lucide-react";

export interface AlertProps {
  type?: "success" | "error" | "info" | "warning";
  title?: string;
  message?: string;
  suggestion?: string;
  children?: React.ReactNode;
  action?: React.ReactNode;
  onClose?: () => void;
  className?: string;
}

export const Alert: React.FC<AlertProps> = ({
  type = "info",
  title,
  message,
  suggestion,
  children,
  action,
  onClose,
  className = "",
}) => {
  let styles = "";
  let iconColor = "";
  let Icon = Info;

  if (type === "success") {
    styles = "bg-emerald-50/90 text-emerald-900 border border-emerald-200/80";
    iconColor = "text-emerald-600";
    Icon = CheckCircle2;
  } else if (type === "error") {
    styles = "bg-red-50/95 text-red-950 border border-red-200/90";
    iconColor = "text-red-600";
    Icon = AlertCircle;
  } else if (type === "warning") {
    styles = "bg-amber-50/90 text-amber-950 border border-amber-200/80";
    iconColor = "text-amber-600";
    Icon = AlertTriangle;
  } else {
    styles = "bg-m3-surface-container text-primary border border-border/40";
    iconColor = "text-primary";
    Icon = Info;
  }

  return (
    <div
      role="alert"
      aria-live="polite"
      className={`flex items-start gap-3 rounded-2xl shadow-none p-4 text-left transition-all ${styles} ${className}`}
    >
      <Icon className={`h-5 w-5 shrink-0 mt-0.5 ${iconColor}`} />
      <div className="flex-1 min-w-0">
        {title && (
          <h4 className="text-sm font-bold tracking-tight text-current leading-snug">
            {title}
          </h4>
        )}
        {message && (
          <p
            className={`text-xs sm:text-sm leading-relaxed ${
              title ? "mt-1 opacity-90 font-normal" : "font-semibold"
            }`}
          >
            {message}
          </p>
        )}
        {suggestion && (
          <p className="text-xs leading-relaxed mt-2 text-current/80 border-t border-current/15 pt-1.5 font-normal">
            <span className="font-semibold text-current/90">Tip: </span>
            {suggestion}
          </p>
        )}
        {children}
        {action && <div className="mt-2.5 pt-0.5">{action}</div>}
      </div>
      {onClose && (
        <button
          type="button"
          onClick={onClose}
          aria-label="Dismiss alert"
          className="shrink-0 p-1 -mr-1 -mt-1 rounded-lg text-current/60 hover:text-current hover:bg-black/5 active:scale-95 transition-all cursor-pointer focus:outline-none focus:ring-2 focus:ring-current/20"
        >
          <X className="h-4 w-4" />
        </button>
      )}
    </div>
  );
};

