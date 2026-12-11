import { options } from "./facetCounts";
import { field } from "./styles";
import type { FilterProps, SourceStatus } from "./types";

/** The source filter (origin=). `sources` is how each of the catalog's lists stands. */
export const SourceFilter = ({ filters, update, facets, showCounts }: FilterProps & { sources?: SourceStatus[] }) => (
  <select className={field} value={filters.origin} onChange={(e) => update({ origin: e.target.value })}>
    <option value="">any source</option>
    {options(facets?.origins, showCounts)}
  </select>
);
