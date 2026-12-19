"use client";

import * as React from "react";
import {
  Checkbox as ArcCheckbox,
  type CheckboxProps as ArcCheckboxProps,
} from "../arc/checkbox/checkbox";

export type CheckboxProps = ArcCheckboxProps;

export const Checkbox = React.forwardRef<
  React.ElementRef<typeof ArcCheckbox>,
  CheckboxProps
>(function Checkbox({ className = "", ...props }, ref) {
  return (
    <span className="arc-ui inline-flex max-w-full align-top">
      <ArcCheckbox ref={ref} {...props} className={className} />
    </span>
  );
});
