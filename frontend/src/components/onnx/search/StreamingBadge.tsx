import { chip } from "./styles";
import type { Entry } from "./types";

/** Marks a streaming model beside its name. Offline, the usual kind, is not marked. */
export const StreamingBadge = ({ entry }: { entry: Entry }) =>
  entry.streaming ? (
    <span
      className={`${chip} ml-1.5 border-cyan-300 bg-cyan-50 align-middle text-cyan-900 dark:border-cyan-800 dark:bg-cyan-950 dark:text-cyan-200`}
      title="Streaming: transcribes while the audio is still arriving"
    >
      streaming
    </span>
  ) : null;
