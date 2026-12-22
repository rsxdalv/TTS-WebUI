import React from "react";
import { goGetJson } from "../functions/goData";
import { HF_DOWNLOADING_PATH, type HfDownloading } from "../functions/hfDownload";

/**
 * Polls the app for a running model download, but only while `active` (a generation is running): an idle page makes no calls.
 * A failed read leaves the last answer as it was; the notice is a hint, never a blocker.
 */
export function useHfDownload(active: boolean, everyMs = 2000): HfDownloading | null {
  const [state, setState] = React.useState<HfDownloading | null>(null);
  React.useEffect(() => {
    if (!active) {
      setState(null);
      return;
    }
    const ctl = new AbortController();
    const poll = () => goGetJson<HfDownloading>(HF_DOWNLOADING_PATH, ctl.signal).then(setState, () => {});
    void poll();
    const timer = setInterval(poll, everyMs);
    return () => {
      ctl.abort();
      clearInterval(timer);
    };
  }, [active, everyMs]);
  return state;
}
