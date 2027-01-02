import React from "react";
import { goGetJson } from "../functions/goData";
import { HF_DOWNLOADING_PATH, watchDownloads, type HfDownloading } from "../functions/hfDownload";

const read = (signal: AbortSignal) => goGetJson<HfDownloading>(HF_DOWNLOADING_PATH, signal);

/** Polls the app for a running model download, but only while `active` (a generation is running): an idle page makes no calls. */
export function useHfDownload(active: boolean, everyMs = 2000): HfDownloading | null {
  const [state, setState] = React.useState<HfDownloading | null>(null);
  React.useEffect(() => {
    if (!active) {
      setState(null);
      return;
    }
    return watchDownloads(read, setState, everyMs);
  }, [active, everyMs]);
  return state;
}
