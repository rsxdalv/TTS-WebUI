import React from "react";
import { LanguageCell } from "./LanguageCell";
import { LicenseCell } from "./LicenseCell";
import { NameCell } from "./NameCell";
import { RowActions } from "./RowActions";
import { SizeCell } from "./SizeCell";
import { muted, tableRow, tableVariantRow } from "./styles";
import { TaskCell } from "./TaskCell";
import type { Entry, RowContext } from "./types";

/** One model as a table row; the columns match the header in ResultsTable. */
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
  <tr className={variant ? `${tableRow} ${tableVariantRow}` : tableRow}>
    <NameCell entry={e} variant={variant} toggle={toggle} />
    <TaskCell entry={e} />
    <LanguageCell entry={e} />
    <LicenseCell entry={e} />
    <SizeCell entry={e} />
    <td className="pr-3 text-right tabular-nums">{e.downloads}</td>
    <td className="pr-3 whitespace-nowrap" title={e.run_note ?? ""}>
      {e.engine ?? <span className={muted}>not yet</span>}
    </td>
    <RowActions entry={e} ctx={ctx} />
  </tr>
);
