"use client";

import {
  Slider as ArcSlider,
  type SliderProps,
  type SliderValue,
  type SliderMark,
} from "../arc/slider/slider";

export type { SliderProps, SliderValue, SliderMark };

export function Slider<T extends SliderValue = number>({
  className = "",
  ...props
}: SliderProps<T>) {
  return (
    <ArcSlider
      {...props}
      className={["arc-ui", className].filter(Boolean).join(" ")}
    />
  );
}
