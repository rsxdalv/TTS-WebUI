import { options } from "./facetCounts";
import { field } from "./styles";
import type { FilterProps } from "./types";

/** The family filter (family=). */
export const FamilyFilter = ({ filters, update, facets, showCounts }: FilterProps) => (
  <select className={`${field} max-w-48`} aria-label="Family" value={filters.family} onChange={(e) => update({ family: e.target.value })}>
    <option value="">any family</option>
    {/* a family from the page URL is shown before the counts are in */}
    {filters.family && facets?.families[filters.family] === undefined && <option value={filters.family}>{filters.family}</option>}
    {options(facets?.families, showCounts)}
  </select>
);
