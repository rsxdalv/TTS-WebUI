import type { Entry } from "./types";

/** What each quantization means, for the badge's hover text. */
const MEANING: Record<string, string> = {
  int8: "8-bit integer weights: a small file, usually faster on a CPU",
  uint8: "8-bit unsigned integer weights: a small file",
  int4: "4-bit integer weights: a very small file",
  q4: "4-bit quantized weights",
  q8: "8-bit quantized weights",
  q4f16: "4-bit quantized weights, 16-bit floating point for the rest",
  bnb4: "4-bit quantized weights (bitsandbytes)",
  quantized: "Quantized; the name does not say to what",
  fp16: "16-bit floating point weights: about half the size of fp32",
  fp32: "32-bit floating point weights: full precision, the largest file",
};

/** The usual ones first, the rest after them by name. */
const ORDER = ["int8", "fp16", "fp32"];
const rank = (p: string) => (ORDER.includes(p) ? ORDER.indexOf(p) : ORDER.length);
export const byPrecision = (a: string, b: string) => rank(a) - rank(b) || a.localeCompare(b);

export const precisionMeaning = (p: string) => MEANING[p] ?? "Quantization";

/** The other quantizations of a stack's builds: the ones the shown build is not. */
export const otherPrecisions = (e: Entry): string[] =>
  [...new Set((e.variants ?? []).map((v) => v.precision))].filter((p) => p && p !== e.precision).sort(byPrecision);

/** The build's marks as the Name column writes them (entry.variant_label), without the precision its badge shows. */
export const marksOf = (e: Entry): string =>
  (e.variant_label ?? "")
    .split(", ")
    .filter((mark) => mark !== e.precision)
    .join(", ");
