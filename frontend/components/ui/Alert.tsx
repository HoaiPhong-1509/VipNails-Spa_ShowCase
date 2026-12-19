"use client";

import * as React from "react";
import {
  Alert as ArcAlert,
  type AlertTone,
} from "../arc/alert/alert";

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
  const tone: AlertTone = type === "error" ? "danger" : type;
  const alertTitle = title || message || "Alert";
  const hasDetails = Boolean(
    (title && message) || suggestion || children || action,
  );

  return (
    <ArcAlert
      tone={tone}
      title={alertTitle}
      onDismiss={onClose}
      className={["arc-ui", className].filter(Boolean).join(" ")}
    >
      {hasDetails ? (
        <>
          {title && message ? <span className="block">{message}</span> : null}
          {suggestion ? (
            <span className="mt-2 block border-t border-current/15 pt-1.5">
              Tip: {suggestion}
            </span>
          ) : null}
          {children}
          {action ? <span className="mt-2.5 block">{action}</span> : null}
        </>
      ) : undefined}
    </ArcAlert>
  );
};
