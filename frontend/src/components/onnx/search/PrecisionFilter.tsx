import { byPrecision } from "./precision";
import { field } from "./styles";
import type { FilterProps } from "./types";

/** What to offer before the catalog has answered with its counts. */
const USUAL = ["int8", "fp16", "fp32", "default"];

/** The quantization filter (filters.precision). "default": models whose name states none. */
export const PrecisionFilter = ({ filters, update, facets, showCounts }: FilterProps) => {
  const counts = facets?.precisions;
  const listed = counts ? Object.keys(counts) : USUAL;
  // a choice from a bookmark, or one the other filters left nothing of, stays selectable
  const choices = [...new Set([...listed, filters.precision].filter(Boolean))];
  choices.sort((a, b) => Number(a === "default") - Number(b === "default") || byPrecision(a, b));
  return (
    <select
      className={field}
      aria-label="Quantization"
      value={filters.precision}
      onChange={(e) => update({ precision: e.target.value })}
    >
      <option value="">any quantization</option>
      {choices.map((p) => (
        <option key={p} value={p}>
          {p === "default" ? "none stated" : p}
          {showCounts && counts ? ` (${counts[p] ?? 0})` : ""}
        </option>
      ))}
    </select>
  );
};
