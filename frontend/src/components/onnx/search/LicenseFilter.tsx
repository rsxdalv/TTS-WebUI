import React from "react";
import { XIcon } from "lucide-react";
import { licenseName } from "./licenses";
import { clearButton, field } from "./styles";
import type { Facets } from "./types";

/** The license choices of the catalog, the most common first, each with its name and how many models have it. */
export const licenseChoices = (counts: Record<string, number> | undefined) =>
  Object.entries(counts ?? {})
    .filter(([id]) => id)
    .sort(([a, n], [b, m]) => m - n || a.localeCompare(b))
    .map(([id, n]) => ({ id, label: `${licenseName(id)} (${n})` }));

/** The license filter. `value` is what the catalog is asked for (license=, a part of the id). `facets.licenses` counts the choices. */
export const LicenseFilter = ({
  value,
  onChange,
  facets,
  showCounts = true,
}: {
  value: string;
  onChange: (v: string) => void;
  facets: Facets | null;
  showCounts?: boolean;
}) => {
  const list = React.useId();
  return (
    <span className="relative inline-flex items-center">
      <input
        className={`${field} w-44 pr-7`}
        list={list}
        placeholder="any license"
        aria-label="License"
        title="Pick a license, or type part of one: apache, cc-by"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      {value && (
        <button type="button" className={clearButton} aria-label="Clear license" title="Clear" onClick={() => onChange("")}>
          <XIcon className="h-3.5 w-3.5" />
        </button>
      )}
      <datalist id={list}>
        {licenseChoices(facets?.licenses).map((c) => (
          <option key={c.id} value={c.id}>
            {showCounts ? c.label : c.label.replace(/ \(\d+\)$/, "")}
          </option>
        ))}
      </datalist>
    </span>
  );
};
