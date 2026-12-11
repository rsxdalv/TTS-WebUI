import { taskName } from "./labels";
import type { Entry } from "./types";

export const TASK_HEADER = "Task";

/** The task's short code; hovering it says what it stands for. */
export const TaskCell = ({ entry }: { entry: Entry }) => (
  <td className="pr-3">{entry.task && <span title={taskName(entry.task)}>{entry.task}</span>}</td>
);
