import type { Entry } from "./types";

/** Marks a streaming model beside its name. Offline, the usual kind, is not marked. */
export const StreamingBadge = ({ entry }: { entry: Entry }) =>
  entry.streaming ? (
    <span
      className="ml-2 inline-block whitespace-nowrap rounded-full border border-violet-300 bg-violet-50 px-1.5 align-middle text-xs text-violet-900 dark:border-violet-700 dark:bg-violet-950 dark:text-violet-200"
      title="Streaming: transcribes while the audio is still arriving"
    >
      streaming
    </span>
  ) : null;
