"use client";

import * as React from "react";
import {
  RadioCards as ArcRadioCards,
  type RadioCardsProps,
  type RadioCardOption,
} from "../arc/radio-cards/radio-cards";

export type { RadioCardsProps, RadioCardOption };

export const RadioCards = React.forwardRef<HTMLDivElement, RadioCardsProps>(
  function RadioCards({ className = "", ...props }, ref) {
    return (
      <ArcRadioCards
        ref={ref}
        {...props}
        className={["arc-ui", className].filter(Boolean).join(" ")}
      />
    );
  },
);
