/** Which filters are set, in words, and what removes each. */
import { initialFilters } from "./filterState";
import { taskName } from "./labels";
import { languageName } from "./languages";
import { licenseName } from "./licenses";
import type { Filters } from "./types";

export type ActiveFilter = {
  key: string;
  label: string;
  /** The change that takes this filter off. */
  clear: Partial<Filters>;
};

/**
 * The fields that narrow the results. Not here: the order, how results are stacked, the live search, and
 * "Runnable", which has its own checkbox and is on as the page opens.
 */
const NARROWING = ["q", "task", "origin", "family", "lang", "license", "licenseKnown", "precision", "streaming", "minMb", "maxMb"] as const;

const sizeLabel = (min: number, max: number) => {
  if (min > 0 && max > 0) return `Size: ${min}–${max} MB`;
  return min > 0 ? `Size: over ${min} MB` : `Size: under ${max} MB`;
};

export const activeFilters = (f: Filters): ActiveFilter[] => {
  const chips: ActiveFilter[] = [];
  const add = (key: keyof Filters, label: string) => chips.push({ key, label, clear: { [key]: initialFilters[key] } });
  const q = f.q.trim();
  if (q) add("q", `Search: ${q}`);
  if (f.task) add("task", `Task: ${taskName(f.task)}`);
  if (f.origin) add("origin", `Source: ${f.origin}`);
  if (f.family) add("family", `Family: ${f.family}`);
  if (f.lang.trim()) add("lang", `Language: ${languageName(f.lang.trim())}`);
  if (f.license.trim()) add("license", `License: ${licenseName(f.license.trim())}`);
  if (f.licenseKnown) add("licenseKnown", "Known license only");
  if (f.streaming) add("streaming", f.streaming === "streaming" ? "Streaming" : f.streaming === "offline" ? "Offline" : f.streaming);
  if (f.precision) add("precision", f.precision === "default" ? "No quantization mark" : `Quantization: ${f.precision}`);
  const min = Number(f.minMb);
  const max = Number(f.maxMb);
  if (min > 0 || max > 0) chips.push({ key: "size", label: sizeLabel(min, max), clear: { minMb: "", maxMb: "" } });
  return chips;
};

/** Clear all: every narrowing filter back to how the page opens. */
export const clearAll = (): Partial<Filters> => Object.fromEntries(NARROWING.map((k) => [k, initialFilters[k]]));
