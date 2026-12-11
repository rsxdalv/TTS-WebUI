import type { Filters } from "./types";

// The catalog counts every model it lists. With Runnable on most of them are hidden, so the counts are left out.
export const showCounts = (filters: Filters) => !filters.runnable;

/** The <option>s of a select from the catalog's counts, by name. */
export const options = (counts: Record<string, number> | undefined, withCounts: boolean, label?: Record<string, string>) =>
  Object.entries(counts ?? {})
    .filter(([name]) => name)
    .sort()
    .map(([name, n]) => (
      <option key={name} value={name}>
        {label?.[name] ? `${name}: ${label[name]}` : name}
        {withCounts ? ` (${n})` : ""}
      </option>
    ));
