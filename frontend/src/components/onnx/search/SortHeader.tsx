import React from "react";

/**
 * A column heading of the results. `column` is the sort key of the column (name, size, downloads, updated);
 * without one it cannot be sorted by. Stub: plain text, `sort` and `onSort` unused.
 */
export const SortHeader = ({
  children,
  className = "pr-3",
}: {
  column?: string;
  sort: string;
  onSort: (sort: string) => void;
  className?: string;
  children?: React.ReactNode;
}) => <th className={className}>{children}</th>;
