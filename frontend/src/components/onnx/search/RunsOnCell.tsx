import { muted } from "./styles";
import type { Entry } from "./types";

export const RUNS_ON_HEADER = "Runs on";

/** The column is only there when some rows may not run; otherwise RunsOnNote says the engine once. */
export const showRunsOn = (runnableOnly: boolean) => !runnableOnly;

/** The engine a model runs on, or that it cannot run and why. */
export const RunsOnCell = ({ entry: e }: { entry: Entry }) =>
  e.engine ? (
    <td className="min-w-[6.5rem] pr-2 text-xs">{e.engine}</td>
  ) : (
    <td className="min-w-[6.5rem] max-w-[11rem] pr-2 text-xs" title={e.run_note ?? ""}>
      <div>Can’t run</div>
      {e.run_note && <div className={`${muted} line-clamp-2`}>{e.run_note}</div>}
    </td>
  );
