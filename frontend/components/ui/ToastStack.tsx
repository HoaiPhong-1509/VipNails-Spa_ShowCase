"use client";

import * as React from "react";
import {
  ToastStack as ArcToastStack,
  ToastStackProvider,
  useToastStack,
  type ToastAction,
  type ToastOptions,
  type ToastStackApi,
  type ToastStackProps,
  type ToastStackProviderProps,
  type ToastType,
} from "../arc/toast-stack/toast-stack";

export { ToastStackProvider, useToastStack };
export type {
  ToastAction,
  ToastOptions,
  ToastStackApi,
  ToastStackProps,
  ToastStackProviderProps,
  ToastType,
};

export function ToastStack({ className, ...props }: ToastStackProps) {
  return (
    <ArcToastStack
      {...props}
      className={["arc-ui", className].filter(Boolean).join(" ")}
    />
  );
}
