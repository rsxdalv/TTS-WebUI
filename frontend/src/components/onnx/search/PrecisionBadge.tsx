import { otherPrecisions, precisionMeaning } from "./precision";
import type { Entry } from "./types";

const shape = "ml-1.5 inline-block whitespace-nowrap rounded border px-1 align-middle font-mono text-[11px] leading-4";

const TONE: Record<string, string> = {
  int8: "border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-200",
  fp16: "border-violet-300 bg-violet-50 text-violet-900 dark:border-violet-800 dark:bg-violet-950 dark:text-violet-200",
  fp32: "border-gray-300 bg-gray-100 text-gray-800 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-200",
};
/** int4, q4, q8 and the rest. */
const OTHER_TONE = "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200";
const ELSEWHERE = "border-dashed border-gray-400 text-gray-600 dark:border-gray-600 dark:text-gray-400";

/**
 * The quantization (int8, fp16, fp32) of a model, beside its name. Filled: the build this row is (its size and
 * Install). On a stack, dashed: what its other builds come in.
 */
export const PrecisionBadge = ({ entry }: { entry: Entry }) => {
  const own = entry.precision;
  const others = otherPrecisions(entry);
  if (!own && !others.length) return null;
  return (
    <>
      {own && (
        <span className={`${shape} ${TONE[own] ?? OTHER_TONE}`} title={precisionMeaning(own)}>
          {own}
        </span>
      )}
      {others.map((p) => (
        <span key={p} className={`${shape} ${ELSEWHERE}`} title={`Another build comes in ${p}. ${precisionMeaning(p)}`}>
          <span className="sr-only">also </span>
          {p}
        </span>
      ))}
    </>
  );
};
