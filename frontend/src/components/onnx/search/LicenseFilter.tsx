import { field } from "./styles";
import type { Facets } from "./types";

/** The license filter. `value` is what the catalog is asked for (license=, a part of the id). `facets.licenses` counts the choices. */
export const LicenseFilter = ({ value, onChange }: { value: string; onChange: (v: string) => void; facets: Facets | null }) => (
  <input className={`${field} w-28`} placeholder="license: apache" aria-label="License" value={value} onChange={(e) => onChange(e.target.value)} />
);
