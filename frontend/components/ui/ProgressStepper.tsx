"use client";

import {
  Stepper as ArcStepper,
  type StepperProps,
  type StepperStep,
} from "../arc/stepper/stepper";

export type { StepperProps, StepperStep };

export function ProgressStepper({ className = "", ...props }: StepperProps) {
  return (
    <ArcStepper
      {...props}
      className={["arc-ui", className].filter(Boolean).join(" ")}
    />
  );
}
