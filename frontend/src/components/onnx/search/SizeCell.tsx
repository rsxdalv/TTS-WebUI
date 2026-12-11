import type { Entry } from "./types";

/** The column's heading. */
export const SIZE_HEADER = "MB";

export const SizeCell = ({ entry: e }: { entry: Entry }) => (
  <td className="pr-3 text-right" title={e.size ? "" : "A Hugging Face repo has many files: see Files"}>
    {e.size ? e.size_mb.toFixed(1) : "?"}
  </td>
);
