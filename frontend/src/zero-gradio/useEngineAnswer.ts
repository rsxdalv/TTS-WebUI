import React from "react";
import { goGetJson } from "../functions/goData";
import type { UIViews } from "./registry";

/** What the Go core says about an engine (GET /api/go-data/engines/<package>), the part the stage pages use. */
export type EngineAnswer = {
  /** The process this answer is about: "" the Gradio engine, "shim" the Gradio-free one. */
  variant?: string;
  state: "stopped" | "starting" | "ready" | "failed" | "exited";
  error?: string;
  /** The stage the engine starts on: classic, mirror, lite or custom. */
  ui_stage?: string;
  /**
   * What the extension supports and prefers (the catalog's "ui", with the local override first): stage names. The page offers
   * the supported views and opens on the first preferred one it can show. Absent from an older core.
   */
  ui_views?: UIViews;
  /** Why the shim failed when the engine runs on Gradio in its place. */
  fallback?: string;
};

/** The engine's answer, asked again every few seconds; null while unknown or when the engine is not installed. */
export function useEngineAnswer(pkg: string, everyMs = 5000): EngineAnswer | null {
  const [answer, setAnswer] = React.useState<EngineAnswer | null>(null);
  React.useEffect(() => {
    let live = true;
    let timer: ReturnType<typeof setTimeout>;
    setAnswer(null);
    const poll = async () => {
      let next: EngineAnswer | null = null;
      try {
        next = await goGetJson<EngineAnswer>(`/api/go-data/engines/${encodeURIComponent(pkg)}`);
      } catch {
        // not installed, or the core is restarting
      }
      if (!live) return;
      setAnswer((old) => (JSON.stringify(old) === JSON.stringify(next) ? old : next));
      timer = setTimeout(poll, everyMs);
    };
    poll();
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [pkg, everyMs]);
  return answer;
}
