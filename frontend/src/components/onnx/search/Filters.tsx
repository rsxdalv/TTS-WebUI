import { TASK_LABEL } from "./labels";
import { LanguageFilter } from "./LanguageFilter";
import { LicenseFilter } from "./LicenseFilter";
import { RunnableFilter } from "./RunnableFilter";
import { SizeFilter } from "./SizeFilter";
import { button, field } from "./styles";
import type { Facets, Filters as FilterValues } from "./types";

const options = (counts: Record<string, number> | undefined, label?: Record<string, string>) =>
  Object.entries(counts ?? {})
    .filter(([name]) => name)
    .sort()
    .map(([name, n]) => (
      <option key={name} value={name}>
        {label?.[name] ? `${name}: ${label[name]}` : name} ({n})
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
  <>
    <div className="flex flex-wrap gap-2 items-center">
      <input
        className={`${field} w-64`}
        placeholder="search: whisper tiny, piper, musicgen"
        value={filters.q}
        onChange={(e) => update({ q: e.target.value })}
      />
      <select className={field} value={filters.task} onChange={(e) => update({ task: e.target.value })}>
        <option value="">any task</option>
        {options(facets?.tasks, TASK_LABEL)}
      </select>
      <select className={field} value={filters.origin} onChange={(e) => update({ origin: e.target.value })}>
        <option value="">any source</option>
        {options(facets?.origins)}
      </select>
      <select className={field} value={filters.family} onChange={(e) => update({ family: e.target.value })}>
        <option value="">any family</option>
        {options(facets?.families)}
      </select>
      <LanguageFilter value={filters.lang} onChange={(lang) => update({ lang })} facets={facets} />
      <LicenseFilter value={filters.license} onChange={(license) => update({ license })} facets={facets} />
      <SizeFilter min={filters.minMb} max={filters.maxMb} onChange={(minMb, maxMb) => update({ minMb, maxMb })} />
      <RunnableFilter checked={filters.runnable} onChange={(runnable) => update({ runnable })} />
      <select className={field} value={filters.sort} onChange={(e) => update({ sort: e.target.value })}>
        <option value="downloads">most downloaded</option>
        <option value="likes">most liked</option>
        <option value="name">name</option>
        <option value="size">smallest first</option>
        <option value="-size">largest first</option>
        <option value="updated">newest</option>
      </select>
      <label className="text-sm flex gap-1 items-center" title="Also ask Hugging Face's own search for the typed words (3 letters or more), beyond the most downloaded models">
        <input type="checkbox" checked={filters.live} onChange={(e) => update({ live: e.target.checked })} />
        Live Hugging Face search
      </label>
      <button className={button} onClick={onRefresh} title="Ask the sources for the lists now">
        Refresh
      </button>
    </div>

    <label className="text-sm flex gap-2 items-center">
      Catalog (this app's own, or a standalone onnx-models server's address)
      <input className={`${field} w-80`} value={server} onChange={(e) => onServer(e.target.value)} />
    </label>
  </>
);
