import { field } from "./styles";
import type { FilterProps } from "./types";

const MODES: [string, string][] = [
  ["streaming", "streaming (live)"],
  ["offline", "offline (whole file)"],
];

/** The streaming / offline filter (streaming=). Only speech recognition has the two. */
export const StreamingFilter = ({ filters, update, facets, showCounts }: FilterProps) => (
  <select
    className={field}
    aria-label="Streaming or offline"
    title="Speech to text: transcribe while the audio arrives, or a whole recording at once"
    value={filters.streaming}
    onChange={(e) => update({ streaming: e.target.value })}
  >
    <option value="">streaming or offline</option>
    {MODES.map(([value, label]) => (
      <option key={value} value={value}>
        {label}
        {showCounts && facets?.streaming ? ` (${facets.streaming[value] ?? 0})` : ""}
      </option>
    ))}
  </select>
);
