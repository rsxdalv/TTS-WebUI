import { field, muted } from "./styles";

/** Cut points in MB that split the sized (sherpa-onnx) models into useful shares: most are under 200. */
const PRESETS = [
  { label: "Any size", min: "", max: "" },
  { label: "Under 50 MB", min: "", max: "50" },
  { label: "50–200 MB", min: "50", max: "200" },
  { label: "200–500 MB", min: "200", max: "500" },
  { label: "Over 500 MB", min: "500", max: "" },
];

const pill = "rounded-full border px-2.5 py-0.5 text-sm";
const pillOff = "hover:bg-gray-100 dark:hover:bg-gray-800";
const pillOn = "border-sky-600 bg-sky-600 text-white";

/** The size filter. `min` and `max` are megabytes as text, "" = no bound; both are sent to the catalog (min_mb=, max_mb=). */
export const SizeFilter = ({ min, max, onChange }: { min: string; max: string; onChange: (min: string, max: string) => void }) => {
  const bounded = Number(min) > 0 || Number(max) > 0;
  const backwards = Number(min) > 0 && Number(max) > 0 && Number(min) > Number(max);
  const bound = (value: string, placeholder: string, label: string, set: (v: string) => void) => (
    <input
      className={`${field} w-20 text-sm`}
      placeholder={placeholder}
      aria-label={label}
      inputMode="numeric"
      value={value}
      // whole megabytes only: anything else is a 400 from the catalog
      onChange={(e) => set(e.target.value.replace(/\D/g, ""))}
    />
  );
  return (
    <div role="group" aria-label="Size" className="flex basis-full flex-wrap items-center gap-1.5">
      <span className="text-sm">Size</span>
      {PRESETS.map((p) => {
        const on = p.min === min && p.max === max;
        return (
          <button key={p.label} type="button" aria-pressed={on} className={`${pill} ${on ? pillOn : pillOff}`} onClick={() => onChange(p.min, p.max)}>
            {p.label}
          </button>
        );
      })}
      {bound(min, "min MB", "Smallest size in MB", (v) => onChange(v, max))}
      <span className={muted}>–</span>
      {bound(max, "max MB", "Largest size in MB", (v) => onChange(min, v))}
      {backwards ? (
        <span className="text-sm text-red-600">The minimum is larger than the maximum.</span>
      ) : bounded ? (
        <span className={`text-sm ${muted}`}>Models with no listed size (Hugging Face) are hidden.</span>
      ) : null}
    </div>
  );
};
