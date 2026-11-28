import React from "react";
import type { Config } from "./engine";

export type BackendState =
  | { kind: "checking" }
  | { kind: "down" }
  | { kind: "up"; config: Config };

/**
 * Is a backend answering at `base`, and what is its UI description? A tab's
 * /config is the probe (the router answers the single page app, not JSON, while
 * nothing is registered under the path). Asked again every few seconds, so
 * starting an engine in the Engines page shows up here by itself.
 */
export function useBackend(base: string, everyMs = 5000): BackendState {
  const [state, setState] = React.useState<BackendState>({ kind: "checking" });
  React.useEffect(() => {
    let live = true;
    let timer: ReturnType<typeof setTimeout>;
    setState({ kind: "checking" });
    const probe = async () => {
      let next: BackendState = { kind: "down" };
      try {
        const r = await fetch(`${base}/config`, { cache: "no-store" });
        if (r.ok) {
          const j = await r.json();
          if (Array.isArray(j?.components) && Array.isArray(j?.dependencies)) next = { kind: "up", config: j };
        }
      } catch {
        // not running, or an address that does not answer
      }
      if (!live) return;
      // keep the same object while the answer is the same, so nothing re-renders for it
      setState((old) => (old.kind === next.kind ? old : next));
      timer = setTimeout(probe, everyMs);
    };
    probe();
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [base, everyMs]);
  return state;
}
