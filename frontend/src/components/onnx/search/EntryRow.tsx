import React from "react";
import { DateCell } from "./DateCell";
import { DownloadsCell } from "./DownloadsCell";
import { LanguageCell } from "./LanguageCell";
import { LicenseCell } from "./LicenseCell";
import { NameCell } from "./NameCell";
import { RowActions } from "./RowActions";
import { RunsOnCell, showRunsOn } from "./RunsOnCell";
import { SizeCell } from "./SizeCell";
import { tableRow, tableVariantRow } from "./styles";
import { TaskCell } from "./TaskCell";
import { rowKey, type Entry, type RowContext } from "./types";

/** A click on the row itself, not on something in it that does its own thing (or in a popover it opened). */
const onRowItself = (event: React.MouseEvent<HTMLTableRowElement>) => {
  const target = event.target as Element;
  return event.currentTarget.contains(target) && !target.closest("a,button,input,select,label,audio");
};

/** One model as a table row; the columns match the header in ResultsTable. Clicking it asks for its details. */
export const EntryRow = ({
  entry: e,
  ctx,
  variant,
  toggle,
}: {
  entry: Entry;
  ctx: RowContext;
  variant?: boolean;
  toggle?: React.ReactNode;
}) => (
  <tr
    {...ctx.rowProps(e)}
    data-row-key={rowKey(e)}
    aria-selected={ctx.selectedKey === rowKey(e)}
    className={variant ? `${tableRow} ${tableVariantRow}` : tableRow}
    onClick={(event) => onRowItself(event) && ctx.onOpen(e)}
  >
    <NameCell entry={e} variant={variant} toggle={toggle} />
    <TaskCell entry={e} />
    <LanguageCell entry={e} />
    <LicenseCell entry={e} />
    <SizeCell entry={e} />
    <DownloadsCell entry={e} />
    <DateCell entry={e} />
    {showRunsOn(ctx.runnableOnly) && <RunsOnCell entry={e} />}
    <RowActions entry={e} ctx={ctx} />
  </tr>
);
