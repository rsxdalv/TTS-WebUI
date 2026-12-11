import { muted } from "./styles";
import type { Entry } from "./types";

export const RUNS_ON_HEADER = "Runs on";

/** The column is only there when some rows may not run; otherwise RunsOnNote says the engine once. */
export const showRunsOn = (runnableOnly: boolean) => !runnableOnly;

/** The engine a model runs on, or that it cannot run and why. */
export const RunsOnCell = ({ entry: e }: { entry: Entry }) =>
  e.engine ? (
    <td className="pr-3 whitespace-nowrap">{e.engine}</td>
  ) : (
    <td className="pr-3 min-w-[12rem] max-w-[18rem]" title={e.run_note ?? ""}>
      <div>Can’t run</div>
      {e.run_note && <div className={`${muted} text-xs line-clamp-2`}>{e.run_note}</div>}
    </td>
  );
