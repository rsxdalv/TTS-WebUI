import React from "react";
import { goGetJson } from "./goData";

type EngineStates = Record<string, { installed: boolean }>;

/** Shared by the cards of one page; asked again after a few seconds (an install changes it). */
let pending: Promise<EngineStates> | null = null;
let askedAt = 0;
const askOnce = (): Promise<EngineStates> => {
  if (!pending || Date.now() - askedAt > 5000) {
    askedAt = Date.now();
    pending = goGetJson<EngineStates>("/api/go-data/extensions/interface/state");
    pending.catch(() => {
      pending = null;
    });
  }
  return pending;
};

/**
 * Whether each extension package is installed, by package name; null while
 * unknown (loading, or the Go server did not answer), so a page shows no badge
 * rather than a wrong one.
 */
export const useInstalledEngines = (): Record<string, boolean> | null => {
  const [installed, setInstalled] = React.useState<Record<string, boolean> | null>(null);
  React.useEffect(() => {
    let live = true;
    askOnce()
      .then(
        (all) =>
          live &&
          setInstalled(Object.fromEntries(Object.entries(all).map(([k, v]) => [k, !!v.installed]))),
      )
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);
  return installed;
};
