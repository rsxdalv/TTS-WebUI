import { goGetJson } from "./goData";

/**
 * Where the launcher is. It has its own origin (its own port, on the host this
 * page was opened from): install, update and restart live there. The Go core
 * knows the port; the page cannot guess it.
 */
export type LauncherInfo = { launcherPort?: number };

/** The launcher's page on the host the browser used for this one; "" until the port is known. */
export const launcherUrl = (info?: LauncherInfo): string =>
  info?.launcherPort
    ? `${window.location.protocol}//${window.location.hostname}:${info.launcherPort}/`
    : "";

/** Asks the Go core for the launcher's port. */
export const getLauncherInfo = (signal?: AbortSignal): Promise<LauncherInfo> =>
  goGetJson<LauncherInfo>("/api/go-data/launcher", signal);
