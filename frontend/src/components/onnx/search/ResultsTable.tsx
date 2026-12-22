import { DATE_HEADER } from "./DateCell";
import { DOWNLOADS_HEADER } from "./DownloadsCell";
import { LANGUAGE_HEADER } from "./LanguageCell";
import { LICENSE_HEADER } from "./LicenseCell";
import { RUNS_ON_HEADER, showRunsOn } from "./RunsOnCell";
import { SIZE_HEADER } from "./SizeCell";
import { SortHeader } from "./SortHeader";
import { StackRow } from "./StackRow";
import { tableHeadRow } from "./styles";
import { TASK_HEADER } from "./TaskCell";
import { rowKey, type Entry, type RowContext } from "./types";

/** The columns, in the order EntryRow draws their cells. */
export const ResultsTable = ({
  items,
  ctx,
  sort,
  onSort,
}: {
  items: Entry[];
  ctx: RowContext;
  sort: string;
  onSort: (sort: string) => void;
}) => {
  const order = { sort, onSort };
  return (
    /* at a narrow width the table scrolls sideways inside this box, not the page */
    <div className="relative w-full overflow-x-auto">
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr className={tableHeadRow}>
            <SortHeader {...order} column="name" className="pl-2 pr-3">
              Name
            </SortHeader>
            <SortHeader {...order}>{TASK_HEADER}</SortHeader>
            <SortHeader {...order}>{LANGUAGE_HEADER}</SortHeader>
            <SortHeader {...order}>{LICENSE_HEADER}</SortHeader>
            <SortHeader {...order} column="size" className="pr-3 text-right">
              {SIZE_HEADER}
            </SortHeader>
            <SortHeader {...order} column="downloads" className="pr-3 text-right">
              {DOWNLOADS_HEADER}
            </SortHeader>
            {DATE_HEADER && (
              <SortHeader {...order} column="updated">
                {DATE_HEADER}
              </SortHeader>
            )}
            {showRunsOn(ctx.runnableOnly) && <SortHeader {...order}>{RUNS_ON_HEADER}</SortHeader>}
            <th />
          </tr>
        </thead>
        <tbody>
          {items.map((e) => (
            <StackRow key={rowKey(e)} entry={e} ctx={ctx} />
          ))}
        </tbody>
      </table>
    </div>
  );
};
