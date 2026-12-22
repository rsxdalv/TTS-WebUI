import { downloadsHint, formatCount } from "./counts";
import type { Entry } from "./types";

export const DOWNLOADS_HEADER = "Downloads";

export const DownloadsCell = ({ entry }: { entry: Entry }) => (
  <td className="whitespace-nowrap pr-3 text-right tabular-nums" title={downloadsHint(entry)}>
    {formatCount(entry.downloads)}
  </td>
);
