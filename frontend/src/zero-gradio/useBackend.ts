import React from "react";
import { goGetJson } from "../functions/goData";
import { getPrivileges } from "../functions/privileges";
import type { Config } from "./engine";
import { Backend, defaultBase } from "./registry";

export type BackendState =
  | { kind: "checking" }
  | { kind: "down" }
  | { kind: "up"; config: Config }
  /** Running, but this is the control port, which does not serve engine pages: there is nothing to draw here. */
  | { kind: "elsewhere" };

export const isRunning = (b: BackendState) => b.kind === "up" || b.kind === "elsewhere";

/**
 * Which port the page is on, as far as engine pages go. The control port serves the app but not /<pkg> or the shim's
 * route: an extension's scripts would run next to the installer (SECURITY-NOTES.md). "app" is every other port, and a
 * server that cannot say.
 */
export type PortKind = "unknown" | "app" | "control";

export function usePortKind(): PortKind {
  const [port, setPort] = React.useState<PortKind>("unknown");
  React.useEffect(() => {
    let live = true;
    getPrivileges().then(
      (p) => live && setPort(p.mode === "open" ? "control" : "app"),
      () => live && setPort("app")
    );
    return () => {
      live = false;
    };
  }, []);
  return port;
}

/** A backend at one of the router's own addresses cannot be reached from the control port. One at an address typed in by hand can. */
export const servedElsewhere = (port: PortKind, pkg: string, which: Backend, base: string) =>
  port === "control" && base === defaultBase(pkg, which);

/** Is a backend answering at `base`? A tab's /config is the probe (the router answers the single page app, not JSON, while nothing is registered under the path). */
export async function probeConfig(base: string): Promise<BackendState> {
  try {
    const r = await fetch(`${base}/config`, { cache: "no-store" });
    if (r.ok) {
      const j = await r.json();
      if (Array.isArray(j?.components) && Array.isArray(j?.dependencies)) return { kind: "up", config: j };
    }
  } catch {
    // not running, or an address that does not answer
  }
  return { kind: "down" };
}

/** The same question put to the Go core, for the control port: it knows the engine's processes, and its API is on every port. */
export async function askCore(pkg: string, which: Backend): Promise<BackendState> {
  try {
    const a = await goGetJson<{ state?: string }>(`/api/go-data/engines/${encodeURIComponent(pkg)}?variant=${which}`);
    if (a.state === "ready") return { kind: "elsewhere" };
  } catch {
    // not installed, or the app is not running
  }
  return { kind: "down" };
}

/**
 * What one backend of an engine is doing, and its UI description where this port serves it. Asked again every few
 * seconds, so starting an engine in the Engines page shows up here by itself.
 */
export function useBackend(pkg: string, which: Backend, base: string, port: PortKind): BackendState {
  const elsewhere = servedElsewhere(port, pkg, which, base);
  // what the state is about: an answer about another backend or address is not an answer
  const key = port === "unknown" ? "" : `${elsewhere ? "core" : base} ${pkg} ${which}`;
  const [answer, setAnswer] = React.useState<{ key: string; state: BackendState }>({ key: "", state: { kind: "checking" } });
  React.useEffect(() => {
    if (!key) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout>;
    const probe = async () => {
      const state = await (elsewhere ? askCore(pkg, which) : probeConfig(base));
      if (!live) return;
      // keep the same object while the answer is the same, so nothing re-renders for it
      setAnswer((old) => (old.key === key && old.state.kind === state.kind ? old : { key, state }));
      // the core is cheap to ask and the page shows nothing else there, so it is asked as often as the page's own poll
      timer = setTimeout(probe, elsewhere ? 2000 : 5000);
    };
    probe();
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return key && answer.key === key ? answer.state : { kind: "checking" };
}
