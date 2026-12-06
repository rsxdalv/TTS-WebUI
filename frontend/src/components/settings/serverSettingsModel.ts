/**
 * What Settings > Server settings and the first-start setup splash share: the
 * shape the server sends, the access choice behind `server_name`, the checks
 * on the form, and the body of a save (only what changed). Pure, so it is
 * tested without a browser.
 */

export type Settings = {
  server_name: string;
  server_port: number | null;
  ssl_keyfile: string;
  ssl_certfile: string;
  ssl_verify: boolean | null;
  auth_users: string[];
  ssl_keyfile_password_set: boolean;
  allowed_hosts: string[];
  control_port: number;
  control_loopback_only: boolean;
  block_privileged_on_main: boolean;
  block_add_ons_on_control: boolean;
  env_locked: boolean;
};

/** Who may open the app: the choice behind server_name. */
export type Access = "local" | "network" | "custom";

export const accessOf = (name: string): Access =>
  ["", "127.0.0.1", "localhost"].includes(name.trim())
    ? "local"
    : name.trim() === "0.0.0.0"
      ? "network"
      : "custom";

export const badLine = (s: string) => s.length > 1024 || /[\r\n\0]/.test(s);

/** "a.local, b.local" or one per line, to the list the server wants. */
export const parseHosts = (text: string): string[] =>
  text
    .split(/[\s,]+/)
    .map((h) => h.trim())
    .filter(Boolean);

export const sameList = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i]);

export const DEFAULT_SERVER_PORT = 7770;
export const DEFAULT_CONTROL_PORT = 7999;

/** The options about who can reach the app and what may change the computer. */
export type SecurityForm = {
  access: Access;
  /** server_name as typed */
  name: string;
  /** server_port as typed ("" = the default) */
  port: string;
  /** allowed host names as typed */
  hosts: string;
  /** control_port as typed ("" = the default) */
  controlPort: string;
  controlLocal: boolean;
  blockMain: boolean;
  blockAddOns: boolean;
};

/** The form as the server has it stored. */
export const securityFormOf = (s: Settings): SecurityForm => ({
  access: accessOf(s.server_name),
  name: s.server_name,
  port: s.server_port === null ? "" : String(s.server_port),
  hosts: s.allowed_hosts.join(", "),
  controlPort: String(s.control_port),
  controlLocal: s.control_loopback_only,
  blockMain: s.block_privileged_on_main,
  blockAddOns: s.block_add_ons_on_control ?? true,
});

const portNumberOf = (port: string): number | null => (port.trim() === "" ? null : Number(port));
const controlNumberOf = (controlPort: string): number =>
  controlPort.trim() === "" ? DEFAULT_CONTROL_PORT : Number(controlPort);

/** What is wrong with the options, in the words the server uses; Go checks again. */
export const securityProblems = (f: SecurityForm, saved: Settings | null): string[] => {
  const problems: string[] = [];
  const portNumber = portNumberOf(f.port);
  if (portNumber !== null && (!Number.isInteger(portNumber) || portNumber < 1 || portNumber > 65535)) {
    problems.push("The port must be a whole number from 1 to 65535.");
  }
  if (badLine(f.name)) problems.push("Values must be single lines of at most 1024 characters.");
  if (f.access === "custom" && !f.name.trim()) problems.push("Enter the address to listen on.");
  const controlNumber = controlNumberOf(f.controlPort);
  if (!Number.isInteger(controlNumber) || controlNumber < 1 || controlNumber > 65535) {
    problems.push("The control port must be a whole number from 1 to 65535.");
  }
  if (controlNumber > 0 && controlNumber === (portNumber ?? saved?.server_port ?? DEFAULT_SERVER_PORT)) {
    problems.push("The control port must differ from the port the app is served on.");
  }
  if (parseHosts(f.hosts).some((h) => /[/:*\\]/.test(h) || h.length > 253)) {
    problems.push("Allowed hosts are names or addresses only: no port, no slash, no wildcard.");
  }
  return problems;
};

/** Only what differs from what is stored. */
export const securityBody = (f: SecurityForm, saved: Settings): Record<string, unknown> => {
  const body: Record<string, unknown> = {};
  const portNumber = portNumberOf(f.port);
  const controlNumber = controlNumberOf(f.controlPort);
  if (f.name !== saved.server_name) body.server_name = f.name.trim();
  if (portNumber !== null && portNumber !== saved.server_port) body.server_port = portNumber;
  if (!sameList(parseHosts(f.hosts), saved.allowed_hosts)) body.allowed_hosts = parseHosts(f.hosts);
  if (Number.isInteger(controlNumber) && controlNumber !== saved.control_port) body.control_port = controlNumber;
  if (f.controlLocal !== saved.control_loopback_only) body.control_loopback_only = f.controlLocal;
  if (f.blockMain !== saved.block_privileged_on_main) body.block_privileged_on_main = f.blockMain;
  if (f.blockAddOns !== (saved.block_add_ons_on_control ?? true)) body.block_add_ons_on_control = f.blockAddOns;
  return body;
};

/**
 * Whether the stored settings are still the ones the app ships with: the
 * setup splash is for an install nobody has configured yet, so it stays away
 * when any of these was changed (or HTTPS or an old login is stored).
 */
export const isDefaultSettings = (s: Settings): boolean =>
  accessOf(s.server_name) === "local" &&
  (s.server_port === null || s.server_port === DEFAULT_SERVER_PORT) &&
  s.control_port === DEFAULT_CONTROL_PORT &&
  s.control_loopback_only &&
  s.block_privileged_on_main &&
  (s.block_add_ons_on_control ?? true) &&
  s.allowed_hosts.length === 0 &&
  !s.ssl_keyfile.trim() &&
  !s.ssl_certfile.trim() &&
  s.auth_users.length === 0;
