import { TASK_LABEL } from "./labels";
import { LanguageFilter } from "./LanguageFilter";
import { LicenseFilter } from "./LicenseFilter";
import { RunnableFilter } from "./RunnableFilter";
import { SizeFilter } from "./SizeFilter";
import { button, checkbox, checkboxLabel, field, muted } from "./styles";
import type { Facets, Filters as FilterValues } from "./types";

// The catalog counts every model it lists. With Runnable on most of them are hidden, so the counts are left out.
const options = (counts: Record<string, number> | undefined, showCounts: boolean, label?: Record<string, string>) =>
  Object.entries(counts ?? {})
    .filter(([name]) => name)
    .sort()
    .map(([name, n]) => (
      <option key={name} value={name}>
        {label?.[name] ? `${name}: ${label[name]}` : name}
        {showCounts ? ` (${n})` : ""}
      </option>
    ));

export const Filters = ({
  filters,
  update,
  facets,
  server,
  onServer,
  onRefresh,
}: {
  filters: FilterValues;
  update: (patch: Partial<FilterValues>) => void;
  facets: Facets | null;
  server: string;
  onServer: (server: string) => void;
  onRefresh: () => void;
}) => (
  <div className="flex flex-col gap-3">
    <div className="flex flex-wrap gap-2 items-center">
      <input
        className={`${field} min-w-64 flex-1`}
        placeholder="search: whisper tiny, piper, musicgen"
        value={filters.q}
        onChange={(e) => update({ q: e.target.value })}
      />
      <select className={field} value={filters.task} onChange={(e) => update({ task: e.target.value })}>
        <option value="">any task</option>
        {options(facets?.tasks, !filters.runnable, TASK_LABEL)}
      </select>
      <select className={field} value={filters.origin} onChange={(e) => update({ origin: e.target.value })}>
        <option value="">any source</option>
        {options(facets?.origins, !filters.runnable)}
      </select>
      <select className={`${field} max-w-48`} value={filters.family} onChange={(e) => update({ family: e.target.value })}>
        <option value="">any family</option>
        {options(facets?.families, !filters.runnable)}
      </select>
      <LanguageFilter value={filters.lang} onChange={(lang) => update({ lang })} facets={facets} showCounts={!filters.runnable} />
      <LicenseFilter value={filters.license} onChange={(license) => update({ license })} facets={facets} showCounts={!filters.runnable} />
    </div>

    <SizeFilter min={filters.minMb} max={filters.maxMb} onChange={(minMb, maxMb) => update({ minMb, maxMb })} />

    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <RunnableFilter checked={filters.runnable} onChange={(runnable) => update({ runnable })} />
      <label className={checkboxLabel} title="Also ask Hugging Face's own search for the typed words (3 letters or more), beyond the most downloaded models">
        <input type="checkbox" className={checkbox} checked={filters.live} onChange={(e) => update({ live: e.target.checked })} />
        Live Hugging Face search
      </label>
      <div className="ml-auto flex items-center gap-2">
        <select className={field} aria-label="Sort by" value={filters.sort} onChange={(e) => update({ sort: e.target.value })}>
          <option value="downloads">most downloaded</option>
          <option value="likes">most liked</option>
          <option value="name">name</option>
          <option value="size">smallest first</option>
          <option value="-size">largest first</option>
          <option value="updated">newest</option>
        </select>
        <button className={`${button} h-8`} onClick={onRefresh} title="Ask the sources for the lists now">
          Refresh
        </button>
      </div>
    </div>

    <label className={`flex flex-wrap items-center gap-2 text-sm ${muted}`}>
      Catalog (this app's own, or a standalone onnx-models server's address)
      <input className={`${field} w-80`} value={server} onChange={(e) => onServer(e.target.value)} />
    </label>
  </div>
);
