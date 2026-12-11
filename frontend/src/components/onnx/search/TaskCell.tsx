import { TaskChip } from "./TaskChip";
import type { Entry } from "./types";

export const TASK_HEADER = "Task";

/** The task as a chip with its icon and colour. */
export const TaskCell = ({ entry }: { entry: Entry }) => <td className="pr-3">{entry.task && <TaskChip task={entry.task} />}</td>;
