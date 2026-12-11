import { formatDay, formatMonth } from "./date";
import type { Entry } from "./types";

/** The column's heading; "" = there is no such column. */
export const DATE_HEADER: string = "Updated";

/** When the model was last updated: month and year, the full day in the tooltip. */
export const DateCell = ({ entry: e }: { entry: Entry }) => {
  const month = formatMonth(e.updated);
  return (
    <td className="pr-3 whitespace-nowrap tabular-nums" title={month ? `Updated ${formatDay(e.updated)}` : "No date listed"}>
      {month ? <time dateTime={e.updated}>{month}</time> : "?"}
    </td>
  );
};
