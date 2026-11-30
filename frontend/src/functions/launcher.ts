import { goGetJson } from "./goData";

/**
 * Where the launcher is. It has its own origin (its own port, on the host this
 * page was opened from): install, update and restart live there. The Go core
 * knows the port; the page cannot guess it.
 */
export type LauncherInfo = { launcherPort?: number };

/**
 * A page of the launcher on the host the browser used for this one; "" until the
 * port is known. The launcher listens on the control port, which serves this app's
 * pages too: "extensions" is the Extension Installer, "setup" the Launcher page.
 */
export const launcherUrl = (info?: LauncherInfo, page: "extensions" | "setup" = "extensions"): string =>
  info?.launcherPort
    ? `${window.location.protocol}//${window.location.hostname}:${info.launcherPort}${
        page === "setup" ? "/launcher" : "/tools/extension-installer"
      }`
    : "";

/** Asks the Go core for the launcher's port. */
export const getLauncherInfo = (signal?: AbortSignal): Promise<LauncherInfo> =>
  goGetJson<LauncherInfo>("/api/go-data/launcher", signal);
