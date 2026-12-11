import { errorColor, prose } from "./styles";
import type { Result } from "./types";

/** How many matched, from what, and what is wrong with a source. */
export const ResultsSummary = ({ result }: { result: Result }) => {
  const problems = result.sources.filter((s) => s.last_error || s.warning);
  return (
    <div className={`${prose} flex flex-col gap-1`}>
      <p>
        {result.total} match{result.total === 1 ? "" : "es"}
        {result.total > result.items.length ? `, first ${result.items.length} shown` : ""} · {result.sources.length}{" "}
        sources, {result.sources.reduce((n, s) => n + s.count, 0)} models listed
      </p>
      {problems.map((s) => (
        <p key={s.name} className={s.last_error ? errorColor : ""}>
          {s.name}: {s.last_error ? `${s.stale ? "stale, " : ""}${s.last_error}` : s.warning}
        </p>
      ))}
    </div>
  );
};
