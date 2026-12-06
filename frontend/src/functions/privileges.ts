import React from "react";
import { goGetJson } from "./goData";

/**
 * Which kind of port this page was opened on. The app has a normal port (the
 * one everyone uses) and a control port, the one that may install and remove
 * extensions and change the server settings; the normal port refuses those
 * while Settings > Server settings says so (the default). See
 * react_ui_backend/privileged.go.
 */
export type Privileges = {
  /** "open": this is the control port. "blocked": the normal port with the block on. "local": no control port. */
  mode: "open" | "blocked" | "local";
  /** Privileged actions work from this page, for this client. */
  allowed: boolean;
  /** Where the control port is; 0 when there is none. */
  control_port: number;
};

export const getPrivileges = (signal?: AbortSignal): Promise<Privileges> =>
  goGetJson<Privileges>("/api/go-data/privileges", signal);

/** The same page on the control port, on the host this page was opened from. */
export const controlUrl = (p: Privileges, path = window.location.pathname): string =>
  p.control_port ? `${window.location.protocol}//${window.location.hostname}:${p.control_port}${path}` : "";

/** null until the answer is in (or when the server does not say). */
export const usePrivileges = (): Privileges | null => {
  const [p, setP] = React.useState<Privileges | null>(null);
  React.useEffect(() => {
    const ac = new AbortController();
    getPrivileges(ac.signal)
      .then(setP)
      .catch(() => undefined);
    return () => ac.abort();
  }, []);
  return p;
};

/**
 * Why `what` cannot be done from this page, for the tooltip of a disabled button; "" while privileged actions work here
 * (or while the answer is not in yet: the button then works and the server says no if it must).
 */
export const whyNot = (p: Privileges | null, what: string): string => {
  if (!p || p.allowed) return "";
  return p.mode === "blocked"
    ? `${what} is off on this port. It is done on the control port${p.control_port ? ` (${p.control_port})` : ""}.`
    : `${what} is only available from this computer, not over the network.`;
};
