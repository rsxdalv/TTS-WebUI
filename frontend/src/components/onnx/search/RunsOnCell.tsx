import { muted } from "./styles";
import type { Entry } from "./types";

export const RUNS_ON_HEADER = "Runs on";

/** Whether the table has the column. Stub: always. */
export const showRunsOn = (_runnableOnly: boolean) => true;

/** The engine a model runs on, or that it cannot yet (why is the hover text). */
export const RunsOnCell = ({ entry: e }: { entry: Entry }) => (
  <td className="pr-3 whitespace-nowrap" title={e.run_note ?? ""}>
    {e.engine ?? <span className={muted}>not yet</span>}
  </td>
);
