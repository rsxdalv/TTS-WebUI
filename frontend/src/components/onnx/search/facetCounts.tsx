import type { Filters } from "./types";

// The catalog counts for the filters that are set (useFacets.ts), so a count is what picking the choice would give.
export const showCounts = (_: Filters) => true;

/** The <option>s of a select from the catalog's counts, by name: "stt (212)". */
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
