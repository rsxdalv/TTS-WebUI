import { field } from "./styles";

/** The size filter. `min` and `max` are megabytes as text, "" = no bound; both are sent to the catalog (min_mb=, max_mb=). */
export const SizeFilter = ({ min, max, onChange }: { min: string; max: string; onChange: (min: string, max: string) => void }) => (
  <input
    className={`${field} w-24`}
    placeholder="max MB"
    aria-label="Largest size in MB"
    inputMode="decimal"
    value={max}
    onChange={(e) => onChange(min, e.target.value)}
  />
);
