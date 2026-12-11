import { taskChoices, taskTitle } from "./labels";
import { chipPlain } from "./styles";
import { TaskChipContent, taskChipClass } from "./TaskChip";
import type { FilterProps } from "./types";

const focus = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600";
const on = "ring-2 ring-sky-700 ring-offset-1 ring-offset-white dark:ring-sky-300 dark:ring-offset-gray-900";
const anyChip =
  `${chipPlain} py-0.5 font-medium`;

/**
 * The task filter (task=): one chip per task, on its own line.
 * Clicking the selected chip again, or "Any task", clears it.
 */
export const TaskFilter = ({ filters, update, facets, showCounts }: FilterProps) => (
  <div role="group" aria-label="Task" className="flex flex-wrap items-center gap-1.5">
    <button type="button" aria-pressed={!filters.task} className={`${anyChip} ${focus} ${filters.task ? "" : on}`} onClick={() => update({ task: "" })}>
      Any task
    </button>
    {taskChoices(facets?.tasks, filters.task).map((task) => {
      const selected = filters.task === task;
      const count = facets?.tasks[task];
      return (
        <button
          key={task}
          type="button"
          aria-pressed={selected}
          title={taskTitle(task)}
          className={`${taskChipClass(task)} py-0.5 ${focus} hover:brightness-95 dark:hover:brightness-125 ${selected ? on : ""}`}
          onClick={() => update({ task: selected ? "" : task })}
        >
          <TaskChipContent task={task} />
          {showCounts && count !== undefined && <span className="tabular-nums opacity-75">{count}</span>}
        </button>
      );
    })}
  </div>
);
