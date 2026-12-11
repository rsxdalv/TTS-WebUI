import { XIcon } from "lucide-react";
import { activeFilters, clearAll } from "./filterChips";
import { link, pill } from "./styles";
import type { Filters } from "./types";

/** The filters that are set, as chips that remove them, with Clear all. Nothing when none is set. */
export const ActiveFilters = ({ filters, update }: { filters: Filters; update: (patch: Partial<Filters>) => void }) => {
  const chips = activeFilters(filters);
  if (chips.length === 0) return null;
  return (
    <div role="group" aria-label="Active filters" className="flex flex-wrap items-center gap-1.5">
      {chips.map((c) => (
        <button
          key={c.key}
          type="button"
          className={`${pill} inline-flex max-w-full items-center gap-1`}
          aria-label={`Remove filter ${c.label}`}
          title="Remove this filter"
          onClick={() => update(c.clear)}
        >
          <span className="truncate">{c.label}</span>
          <XIcon className="h-3.5 w-3.5 shrink-0" aria-hidden />
        </button>
      ))}
      <button type="button" className={`${link} ml-1 text-sm`} onClick={() => update(clearAll())}>
        Clear all
      </button>
    </div>
  );
};
