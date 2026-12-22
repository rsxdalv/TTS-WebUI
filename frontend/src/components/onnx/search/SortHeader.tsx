import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import React from "react";

type Direction = "ascending" | "descending";

/** What a column's first click sorts by (first), what the next one flips to (second), and which way each reads. */
const COLUMNS: Record<string, { first: [sort: string, Direction]; second: [sort: string, Direction] }> = {
  name: { first: ["name", "ascending"], second: ["-name", "descending"] },
  size: { first: ["size", "ascending"], second: ["-size", "descending"] },
  downloads: { first: ["downloads", "descending"], second: ["-downloads", "ascending"] },
  updated: { first: ["updated", "descending"], second: ["-updated", "ascending"] },
};

/** Which way `column` is sorted under `sort`, if it is the sorted one. */
export const sortDirection = (column: string, sort: string): Direction | undefined => {
  const c = COLUMNS[column];
  return c && [c.first, c.second].find(([key]) => key === sort)?.[1];
};

/** The sort= a click on `column` asks for: its natural order first, then the reverse and back. */
export const nextSort = (column: string, sort: string): string => {
  const c = COLUMNS[column];
  if (!c) return sort;
  return sort === c.first[0] ? c.second[0] : c.first[0];
};

/**
 * A column heading of the results. `column` is the sort key of the column (name, size, downloads, updated);
 * without one it cannot be sorted by.
 */
export const SortHeader = ({
  column,
  sort,
  onSort,
  children,
  className = "pr-3",
}: {
  column?: string;
  sort: string;
  onSort: (sort: string) => void;
  className?: string;
  children?: React.ReactNode;
}) => {
  if (!column || !COLUMNS[column]) return <th className={className}>{children}</th>;
  const direction = sortDirection(column, sort);
  const Icon = direction === "ascending" ? ArrowUp : direction === "descending" ? ArrowDown : ArrowUpDown;
  return (
    <th className={className} aria-sort={direction}>
      <button
        type="button"
        className="group inline-flex items-center gap-1 whitespace-nowrap rounded-sm font-[inherit] hover:text-gray-900 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-sky-600 dark:hover:text-gray-100"
        title="Sort by this column"
        onClick={() => onSort(nextSort(column, sort))}
      >
        {children}
        <Icon aria-hidden className={`h-3.5 w-3.5 ${direction ? "" : "opacity-40 group-hover:opacity-100"}`} />
      </button>
    </th>
  );
};
