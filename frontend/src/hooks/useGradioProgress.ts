import React from "react";
import { goGetJson } from "../functions/goData";
import { progressPath, type GradioProgress } from "../functions/gradioProgress";
import { pollWhile } from "../functions/poll";

const read = (signal: AbortSignal) => goGetJson<GradioProgress>(progressPath(), signal);

/** What the engine says about this tab's running call, read while `active`. */
export function useGradioProgress(active: boolean): GradioProgress | null {
  const [state, setState] = React.useState<GradioProgress | null>(null);
  React.useEffect(() => {
    if (!active) {
      setState(null);
      return;
    }
    return pollWhile(read, setState, 1000);
  }, [active]);
  return state;
}
