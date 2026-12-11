import { options } from "./facetCounts";
import { TASK_LABEL } from "./labels";
import { field } from "./styles";
import type { FilterProps } from "./types";

/** The task filter (task=). */
export const TaskFilter = ({ filters, update, facets, showCounts }: FilterProps) => (
  <select className={field} value={filters.task} onChange={(e) => update({ task: e.target.value })}>
    <option value="">any task</option>
    {options(facets?.tasks, showCounts, TASK_LABEL)}
  </select>
);
