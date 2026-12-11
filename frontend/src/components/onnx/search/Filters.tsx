import { ActiveFilters } from "./ActiveFilters";
import { CatalogServerField } from "./CatalogServerField";
import { showCounts } from "./facetCounts";
import { FamilyFilter } from "./FamilyFilter";
import { LanguageFilter } from "./LanguageFilter";
import { LicenseFilter } from "./LicenseFilter";
import { LicenseKnownFilter } from "./LicenseKnownFilter";
import { PrecisionFilter } from "./PrecisionFilter";
import { RunnableFilter } from "./RunnableFilter";
import { SizeFilter } from "./SizeFilter";
import { SortSelect } from "./SortSelect";
import { SourceFilter } from "./SourceFilter";
import { StreamingFilter } from "./StreamingFilter";
import { button, checkbox, checkboxLabel, field } from "./styles";
import { TaskFilter } from "./TaskFilter";
import type { Facets, Filters as FilterValues, SourceStatus } from "./types";

/** The filter bar: where each filter sits. Each filter is in its own file. */
export const Filters = ({
  filters,
  update,
  facets,
  sources,
  server,
  onServer,
  onRefresh,
}: {
  filters: FilterValues;
  update: (patch: Partial<FilterValues>) => void;
  facets: Facets | null;
  sources?: SourceStatus[];
  server: string;
  onServer: (server: string) => void;
  onRefresh: () => void;
}) => {
  const counts = showCounts(filters);
  const props = { filters, update, facets, showCounts: counts };
  return (
    <div className="flex flex-col gap-3">
      {/* what to look for */}
      <div className="flex items-center gap-2">
        <input
          className={`${field} min-w-0 flex-1`}
          placeholder="search: whisper tiny, piper, musicgen"
          value={filters.q}
          onChange={(e) => update({ q: e.target.value })}
        />
        <SortSelect value={filters.sort} onChange={(sort) => update({ sort })} />
        <button className={`${button} h-8`} onClick={onRefresh} title="Ask the sources for the lists now">
          Refresh
        </button>
      </div>

      <TaskFilter {...props} />

      {/* narrowing it down: the lists, then the size */}
      <div className="flex flex-wrap items-center gap-2">
        <LanguageFilter value={filters.lang} onChange={(lang) => update({ lang })} facets={facets} showCounts={counts} />
        <StreamingFilter {...props} />
        <PrecisionFilter {...props} />
        <FamilyFilter {...props} />
        <LicenseFilter value={filters.license} onChange={(license) => update({ license })} facets={facets} showCounts={counts} />
        <SourceFilter {...props} sources={sources} />
      </div>

      <SizeFilter min={filters.minMb} max={filters.maxMb} onChange={(minMb, maxMb) => update({ minMb, maxMb })} />

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <RunnableFilter checked={filters.runnable} onChange={(runnable) => update({ runnable })} />
        <LicenseKnownFilter {...props} />
        <label className={checkboxLabel} title="Also ask Hugging Face's own search for the typed words (3 letters or more), beyond the most downloaded models">
          <input type="checkbox" className={checkbox} checked={filters.live} onChange={(e) => update({ live: e.target.checked })} />
          Live Hugging Face search
        </label>
      </div>

      <CatalogServerField server={server} onServer={onServer} />
      <ActiveFilters filters={filters} update={update} />
    </div>
  );
};
