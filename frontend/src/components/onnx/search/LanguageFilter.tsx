import React from "react";
import { XIcon } from "lucide-react";
import { languageName } from "./languages";
import { clearButton, field } from "./styles";
import type { Facets } from "./types";

/**
 * The language choices of the catalog, the most common first, each with its full name and how many models have it.
 * A word the catalog read as a language that is none ("asr") is left out, and two codes of one language (de, deu)
 * are one choice, under the shorter code.
 */
export const languageChoices = (counts: Record<string, number> | undefined) => {
  const byName = new Map<string, { code: string; n: number }>();
  for (const [code, n] of Object.entries(counts ?? {})) {
    if (!code) continue;
    const name = languageName(code);
    if (name === code) continue;
    const seen = byName.get(name);
    byName.set(name, { code: seen && seen.code.length <= code.length ? seen.code : code, n: n + (seen?.n ?? 0) });
  }
  return [...byName]
    .sort(([a, x], [b, y]) => y.n - x.n || a.localeCompare(b))
    .map(([name, { code, n }]) => ({ code, label: `${name} (${n})` }));
};

/** The language filter. `value` is what the catalog is asked for (lang=: a code, en_US, or a name). `facets.languages` counts the choices. */
export const LanguageFilter = ({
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
        placeholder="any language"
        aria-label="Language"
        title="Pick a language, or type one: german, de, en_US, multilingual"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      {value && (
        <button type="button" className={clearButton} aria-label="Clear language" title="Clear" onClick={() => onChange("")}>
          <XIcon className="h-3.5 w-3.5" />
        </button>
      )}
      <datalist id={list}>
        {languageChoices(facets?.languages).map((c) => (
          <option key={c.code} value={c.code}>
            {showCounts ? c.label : c.label.replace(/ \(\d+\)$/, "")}
          </option>
        ))}
      </datalist>
    </span>
  );
};
