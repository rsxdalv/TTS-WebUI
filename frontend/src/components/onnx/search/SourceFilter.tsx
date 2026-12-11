import { options } from "./facetCounts";
import { SourceInfo } from "./SourceInfo";
import { field } from "./styles";
import type { FilterProps, SourceStatus } from "./types";

/** The source filter (origin=). `sources` is how each of the catalog's lists stands, told by the ⓘ beside it. */
export const SourceFilter = ({ filters, update, facets, showCounts, sources }: FilterProps & { sources?: SourceStatus[] }) => (
  <span className="inline-flex items-center gap-0.5">
    <select className={field} aria-label="Source" value={filters.origin} onChange={(e) => update({ origin: e.target.value })}>
      <option value="">any source</option>
      {options(facets?.origins, showCounts)}
    </select>
    <SourceInfo sources={sources} />
  </span>
);
