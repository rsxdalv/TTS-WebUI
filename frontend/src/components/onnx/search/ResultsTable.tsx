import { SIZE_HEADER } from "./SizeCell";
import { StackRow } from "./StackRow";
import { tableHeadRow } from "./styles";
import type { Entry, RowContext } from "./types";

export const ResultsTable = ({ items, ctx }: { items: Entry[]; ctx: RowContext }) => (
  <table className="text-sm w-full">
    <thead>
      <tr className={tableHeadRow}>
        <th className="py-1 pr-3">Name</th>
        <th className="pr-3">Task</th>
        <th className="pr-3">Language</th>
        <th className="pr-3">License</th>
        <th className="pr-3 text-right">{SIZE_HEADER}</th>
        <th className="pr-3 text-right">Downloads</th>
        <th className="pr-3">Runs on</th>
        <th />
      </tr>
    </thead>
    <tbody>
      {items.map((e) => (
        <StackRow key={`${e.origin}/${e.name}`} entry={e} ctx={ctx} />
      ))}
    </tbody>
  </table>
);
