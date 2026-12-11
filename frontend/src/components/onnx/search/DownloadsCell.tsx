import type { Entry } from "./types";

export const DOWNLOADS_HEADER = "Downloads";

export const DownloadsCell = ({ entry }: { entry: Entry }) => <td className="pr-3 text-right tabular-nums">{entry.downloads}</td>;
