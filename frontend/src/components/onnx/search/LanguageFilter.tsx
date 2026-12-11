import { field } from "./styles";
import type { Facets } from "./types";

/** The language filter. `value` is what the catalog is asked for (lang=). `facets.languages` counts the choices. */
export const LanguageFilter = ({ value, onChange }: { value: string; onChange: (v: string) => void; facets: Facets | null }) => (
  <input className={`${field} w-24`} placeholder="lang: en" aria-label="Language" value={value} onChange={(e) => onChange(e.target.value)} />
);
