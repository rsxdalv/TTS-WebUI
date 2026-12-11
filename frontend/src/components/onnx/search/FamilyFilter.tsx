import { options } from "./facetCounts";
import { field } from "./styles";
import type { FilterProps } from "./types";

/** The family filter (family=). */
export const FamilyFilter = ({ filters, update, facets, showCounts }: FilterProps) => (
  <select className={`${field} max-w-48`} value={filters.family} onChange={(e) => update({ family: e.target.value })}>
    <option value="">any family</option>
    {options(facets?.families, showCounts)}
  </select>
);
