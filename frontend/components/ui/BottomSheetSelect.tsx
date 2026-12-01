"use client";

import * as React from "react";
import { Select, SelectOption } from "./Select";

export function BottomSheetSelect({
  value,
  onChange,
  options,
  icon,
  className = "",
}: {
  value: string;
  onChange: (value: string) => void;
  options: SelectOption[];
  icon?: React.ElementType;
  className?: string;
}) {
  return (
    <Select
      value={value}
      onValueChange={onChange}
      options={options}
      icon={icon}
      className={className}
    />
  );
}
