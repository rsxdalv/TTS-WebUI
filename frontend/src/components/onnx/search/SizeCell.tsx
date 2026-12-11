import { formatSize } from "./size";
import type { Entry } from "./types";

/** The column's heading. */
export const SIZE_HEADER = "Size";

export const SizeCell = ({ entry: e }: { entry: Entry }) => (
  <td
    className="pr-3 text-right whitespace-nowrap tabular-nums"
    title={e.size ? `${e.size.toLocaleString("en-US")} bytes` : "A Hugging Face repo has many files: see Files"}
  >
    {e.size ? formatSize(e.size) : "?"}
  </td>
);
