import { errorColor, link, prose } from "./styles";
import type { Result } from "./types";

/**
 * For an empty answer while Runnable is on. Some filters can only match what it hides: Hugging Face models do not
 * run here, and most models that do run list no license.
 */
export const NothingRunnable = ({ onShowAll }: { onShowAll: () => void }) => (
  <p className={prose}>
    Nothing this app can run matches. Runnable hides every Hugging Face model, and many models that do run list no
    license.{" "}
    <button type="button" className={link} onClick={onShowAll}>
      Show all models
    </button>
  </p>
);

const count = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** "405 models (973 variants)": total counts rows, a stacked row holding more than one build. */
export const matchesText = ({ total, total_models }: Result) =>
  `${count(total, "model")}${total_models && total_models > total ? ` (${count(total_models, "variant")})` : ""}`;

/**
 * How many matched, and a source that failed. What else there is to say about the sources is in the ⓘ beside the
 * source filter (SourceInfo.tsx).
 */
export const ResultsSummary = ({ result }: { result: Result }) => (
  <div className={`${prose} flex flex-col gap-1`}>
    <p role="status">{matchesText(result)}</p>
    {result.sources
      .filter((s) => s.last_error)
      .map((s) => (
        <p key={s.name} className={errorColor}>
          {s.name}: {s.stale ? "stale, " : ""}
          {s.last_error}
        </p>
      ))}
  </div>
);
