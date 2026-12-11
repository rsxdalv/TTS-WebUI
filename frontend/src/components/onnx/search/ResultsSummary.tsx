import { errorColor, link, prose } from "./styles";
import type { Result } from "./types";

/**
 * For an empty answer while Runnable is on. Some filters can only match what it hides: what runs comes from
 * sherpa-onnx, which lists no license, so any license, or the Hugging Face source, finds nothing.
 */
export const NothingRunnable = ({ onShowAll }: { onShowAll: () => void }) => (
  <p className={prose}>
    Nothing this app can run matches. Runnable hides every Hugging Face model, and only those list a license.{" "}
    <button type="button" className={link} onClick={onShowAll}>
      Show all models
    </button>
  </p>
);

/** "26–50 of 312 matches", or just "7 matches" when they are all on the page. total counts rows, as the pager does. */
export const matchesText = ({ total, total_models, offset, items }: Result) => {
  const matches = `${total} match${total === 1 ? "" : "es"}`;
  const shown = items.length > 0 && items.length < total ? `${offset + 1}–${offset + items.length} of ` : "";
  // stacked rows hold more than one model
  const models = total_models && total_models > total ? ` (${total_models} models)` : "";
  return `${shown}${matches}${models}`;
};

/** How many matched, which of them are shown, from what, and what is wrong with a source. */
export const ResultsSummary = ({ result }: { result: Result }) => {
  const problems = result.sources.filter((s) => s.last_error || s.warning);
  return (
    <div className={`${prose} flex flex-col gap-1`}>
      <p>
        {matchesText(result)} · {result.sources.length} sources, {result.sources.reduce((n, s) => n + s.count, 0)} models
        listed
      </p>
      {problems.map((s) => (
        <p key={s.name} className={s.last_error ? errorColor : ""}>
          {s.name}: {s.last_error ? `${s.stale ? "stale, " : ""}${s.last_error}` : s.warning}
        </p>
      ))}
    </div>
  );
};
