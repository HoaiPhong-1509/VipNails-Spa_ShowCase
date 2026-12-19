"use client";

import * as React from "react";
import {
  SearchField as ArcSearchField,
  type SearchFieldProps as ArcSearchFieldProps,
} from "../arc/search-field/search-field";

export interface SearchFieldProps extends ArcSearchFieldProps {
  wrapperClassName?: string;
}

export const SearchField = React.forwardRef<HTMLInputElement, SearchFieldProps>(
  ({ wrapperClassName = "", className = "", ...props }, ref) => {
    return (
      <div
        className={["arc-ui w-full min-w-0", wrapperClassName]
          .filter(Boolean)
          .join(" ")}
      >
        <ArcSearchField ref={ref} className={className} {...props} />
      </div>
    );
  },
);
SearchField.displayName = "SearchField";
