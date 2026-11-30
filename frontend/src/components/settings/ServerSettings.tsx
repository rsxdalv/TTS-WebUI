import React from "react";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Label } from "../ui/label";
import { RadioGroup, RadioGroupItem } from "../ui/radio-group";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../ui/card";
import { errorText, goGetJson, goSendJson } from "../../functions/goData";
import { Field, SettingsSaveBar, useReportDirty } from "./SettingsForm";
import { controlUrl, usePrivileges } from "../../functions/privileges";

type Settings = {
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
type Access = "local" | "network" | "custom";

const accessOf = (name: string): Access =>
  ["", "127.0.0.1", "localhost"].includes(name.trim())
    ? "local"
    : name.trim() === "0.0.0.0"
      ? "network"
      : "custom";

const badLine = (s: string) => s.length > 1024 || /[\r\n\0]/.test(s);

/** "a.local, b.local" or one per line, to the list the server wants. */
const parseHosts = (text: string): string[] =>
  text
    .split(/[\s,]+/)
    .map((h) => h.trim())
    .filter(Boolean);

const sameList = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i]);

/**
 * Where the app listens, who may open it and over what: the options the Go
 * core reads from config.json (server_name, server_port, auth, ssl_*). Only
 * what you changed is sent. Secrets never come back from the server: a
 * password field left empty keeps the stored one, and removing one is its own
 * button. The Gradio-only options of the old tab (inline, share, show_api, ...)
 * are not offered; they stay in the file as they are. Changes apply when the
 * app is restarted, which happens in the launcher.
 */
export const ServerSettings = () => {
  const [saved, setSaved] = React.useState<Settings | null>(null);
  const [access, setAccess] = React.useState<Access>("local");
  const [name, setName] = React.useState("");
  const [port, setPort] = React.useState("");
  const [keyfile, setKeyfile] = React.useState("");
  const [certfile, setCertfile] = React.useState("");
  const [verify, setVerify] = React.useState(false);
  const [hosts, setHosts] = React.useState("");
  const [keyPassword, setKeyPassword] = React.useState("");
  const [removeAuth, setRemoveAuth] = React.useState(false);
  const [removeKeyPassword, setRemoveKeyPassword] = React.useState(false);
  const [controlPort, setControlPort] = React.useState("");
  const [controlLocal, setControlLocal] = React.useState(true);
  const [blockMain, setBlockMain] = React.useState(true);
  const [blockAddOns, setBlockAddOns] = React.useState(true);
  const privileges = usePrivileges();
  // The normal port refuses changes to these settings (they decide who can reach the app).
  const onlyOnControl = privileges?.mode === "blocked";
  const [busy, setBusy] = React.useState(false);
  const [applied, setApplied] = React.useState(false);
  const [error, setError] = React.useState("");

  /** Put the form back to what is stored (also after a save). */
  const load = React.useCallback((s: Settings) => {
    setSaved(s);
    setName(s.server_name);
    setAccess(accessOf(s.server_name));
    setPort(s.server_port === null ? "" : String(s.server_port));
    setKeyfile(s.ssl_keyfile);
    setCertfile(s.ssl_certfile);
    setVerify(s.ssl_verify ?? false);
    setHosts(s.allowed_hosts.join(", "));
    setControlPort(String(s.control_port));
    setControlLocal(s.control_loopback_only);
    setBlockMain(s.block_privileged_on_main);
    setBlockAddOns(s.block_add_ons_on_control ?? true);
    setKeyPassword("");
    setRemoveAuth(false);
    setRemoveKeyPassword(false);
  }, []);

  React.useEffect(() => {
    goGetJson<Settings>("/api/go-data/server-settings")
      .then(load)
      .catch((e) => setError(errorText(e)));
  }, [load]);

  const pickAccess = (a: Access) => {
    setAccess(a);
    if (a === "network") setName("0.0.0.0");
    else if (a === "local") setName(accessOf(saved?.server_name ?? "") === "local" ? saved?.server_name ?? "" : "127.0.0.1");
    else if (accessOf(name) !== "custom") setName("");
  };

  const hostList = parseHosts(hosts);

  // What is wrong with the form, in the words the server uses; Go checks again.
  const problems: string[] = [];
  const portNumber = port.trim() === "" ? null : Number(port);
  if (portNumber !== null && (!Number.isInteger(portNumber) || portNumber < 1 || portNumber > 65535)) {
    problems.push("The port must be a whole number from 1 to 65535.");
  }
  if ([name, keyfile, certfile, keyPassword].some(badLine)) {
    problems.push("Values must be single lines of at most 1024 characters.");
  }
  if (access === "custom" && !name.trim()) problems.push("Enter the address to listen on.");
  if (!!keyfile.trim() !== !!certfile.trim()) {
    problems.push("HTTPS needs both the key file and the certificate file, or neither.");
  }
  const controlNumber = controlPort.trim() === "" ? 7999 : Number(controlPort);
  if (!Number.isInteger(controlNumber) || controlNumber < 1 || controlNumber > 65535) {
    problems.push("The control port must be a whole number from 1 to 65535.");
  }
  if (controlNumber > 0 && controlNumber === (portNumber ?? saved?.server_port ?? 7770)) {
    problems.push("The control port must differ from the port the app is served on.");
  }
  if (hostList.some((h) => /[/:*\\]/.test(h) || h.length > 253)) {
    problems.push("Allowed hosts are names or addresses only: no port, no slash, no wildcard.");
  }

  // Only what differs from what is stored.
  const body: Record<string, unknown> = {};
  if (saved) {
    if (name !== saved.server_name) body.server_name = name.trim();
    if (portNumber !== null && portNumber !== saved.server_port) body.server_port = portNumber;
    if (keyfile !== saved.ssl_keyfile) body.ssl_keyfile = keyfile.trim();
    if (certfile !== saved.ssl_certfile) body.ssl_certfile = certfile.trim();
    if (verify !== (saved.ssl_verify ?? false)) body.ssl_verify = verify;
    if (!sameList(hostList, saved.allowed_hosts)) body.allowed_hosts = hostList;
    if (Number.isInteger(controlNumber) && controlNumber !== saved.control_port) body.control_port = controlNumber;
    if (controlLocal !== saved.control_loopback_only) body.control_loopback_only = controlLocal;
    if (blockMain !== saved.block_privileged_on_main) body.block_privileged_on_main = blockMain;
    if (blockAddOns !== (saved.block_add_ons_on_control ?? true)) body.block_add_ons_on_control = blockAddOns;
    if (removeKeyPassword) body.ssl_keyfile_password = null;
    else if (keyPassword) body.ssl_keyfile_password = keyPassword;
    if (removeAuth) body.auth = null;
  }
  const changed = Object.keys(body).length > 0;
  useReportDirty(changed);

  // Any choice but "only this computer" listens on the network.
  const exposed = access !== "local";

  const save = async () => {
    setBusy(true);
    setError("");
    try {
      load(await goSendJson<Settings>("PUT", "/api/go-data/server-settings", body));
      setApplied(true);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const here = typeof window !== "undefined" ? window.location.host : "";

  return (
    <div className="flex w-full max-w-2xl flex-col gap-4">
      <h2 className="text-lg font-semibold">Server settings</h2>
        <p className="text-sm text-muted-foreground">
          Stored in <code>config.json</code>. You are using the app at <code>{here}</code>. A change
          takes effect when the app is restarted.
        </p>

        {onlyOnControl && privileges && (
          <p className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-100">
            These settings are changed on the control port, not here:{" "}
            <a className="underline" href={controlUrl(privileges, "/settings/server")}>
              open Server settings there
            </a>
            .
          </p>
        )}

        {saved && (
          <>
            <Card>
              <CardHeader>
                <CardTitle>Control port</CardTitle>
                <CardDescription>
                  A second port for what changes this computer: the Launcher and Extension Installer pages, starting
                  and stopping extensions, these settings. It serves the same pages. Because it is another address,
                  a script in an extension page on the normal port cannot reach it.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-4">
                <Field
                  id="control-port"
                  label="Control port"
                  configKey="proxy.control_port"
                  hint="7999 when empty. This is where the launcher is: the pages that install, update and launch are here."
                >
                  <Input
                    id="control-port"
                    className="w-32"
                    inputMode="numeric"
                    placeholder="7999"
                    value={controlPort}
                    onChange={(e) => setControlPort(e.target.value.replace(/[^0-9]/g, ""))}
                  />
                </Field>
                <div className="flex items-start gap-2">
                  <input
                    id="control-local"
                    type="checkbox"
                    className="mt-1"
                    checked={controlLocal}
                    onChange={(e) => setControlLocal(e.target.checked)}
                  />
                  <Label htmlFor="control-local" className="flex flex-col gap-0.5 font-normal">
                    <span className="font-medium">The control port listens on this computer only</span>
                    <span className="text-xs text-muted-foreground">
                      Turn this off and every device that can reach the port can install software here.
                    </span>
                  </Label>
                </div>
                <div className="flex items-start gap-2">
                  <input
                    id="block-main"
                    type="checkbox"
                    className="mt-1"
                    checked={blockMain}
                    onChange={(e) => setBlockMain(e.target.checked)}
                  />
                  <Label htmlFor="block-main" className="flex flex-col gap-0.5 font-normal">
                    <span className="font-medium">The normal port does not allow installing extensions</span>
                    <span className="text-xs text-muted-foreground">
                      Also blocks starting and stopping extensions and changing these settings there. Turn
                      this off to do it all on the normal port (still from this computer only).
                    </span>
                  </Label>
                </div>
                <div className="flex items-start gap-2">
                  <input
                    id="block-add-ons"
                    type="checkbox"
                    className="mt-1"
                    checked={blockAddOns}
                    onChange={(e) => setBlockAddOns(e.target.checked)}
                  />
                  <Label htmlFor="block-add-ons" className="flex flex-col gap-0.5 font-normal">
                    <span className="font-medium">The control port does not load add-ons</span>
                    <span className="text-xs text-muted-foreground">
                      Add-on modules are code that runs with the page's own rights. On the control port that
                      would be next to the installer, so they only load on the normal port. Turn this off to
                      load them here too.
                    </span>
                  </Label>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Network</CardTitle>
                <CardDescription>Which address the app listens on, and who can reach it.</CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-4">
                {saved.env_locked && (
                  <p className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-100">
                    The launcher was started with <code>TTS_GO_PROXY_LISTEN</code> set. It decides whether the
                    app listens on the network and which host names are accepted, so the choice and the
                    host names below are kept in <code>config.json</code> but have no effect until that
                    variable is removed.
                  </p>
                )}
                <RadioGroup value={access} onValueChange={(v) => pickAccess(v as Access)} className="gap-2">
                  <div className="flex items-start gap-2">
                    <RadioGroupItem value="local" id="access-local" className="mt-1" />
                    <Label htmlFor="access-local" className="flex flex-col gap-0.5 font-normal">
                      <span className="font-medium">Only this computer</span>
                      <span className="text-xs text-muted-foreground">Nobody else on the network can open it.</span>
                    </Label>
                  </div>
                  <div className="flex items-start gap-2">
                    <RadioGroupItem value="network" id="access-network" className="mt-1" />
                    <Label htmlFor="access-network" className="flex flex-col gap-0.5 font-normal">
                      <span className="font-medium">Everyone on my network</span>
                      <span className="text-xs text-muted-foreground">
                        Phones and other computers can open it (listens on 0.0.0.0).
                      </span>
                    </Label>
                  </div>
                  <div className="flex items-start gap-2">
                    <RadioGroupItem value="custom" id="access-custom" className="mt-1" />
                    <Label htmlFor="access-custom" className="flex flex-col gap-0.5 font-normal">
                      <span className="font-medium">A specific address</span>
                      <span className="text-xs text-muted-foreground">For example one network card's address.</span>
                    </Label>
                  </div>
                </RadioGroup>
                {access === "custom" && (
                  <Field id="server-name" label="Address" configKey="server_name">
                    <Input id="server-name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" />
                  </Field>
                )}
                {exposed && (
                  <>
                    <p className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-100">
                      The app&rsquo;s own pages have no password. Anyone who can reach this computer on the
                      network can generate audio and use the app; installing extensions and the launcher
                      stay on this computer only. There is no login. Turn this on only on a network you trust.
                    </p>
                    <Field
                      id="allowed-hosts"
                      label="Allowed host names"
                      hint="Names or addresses people type to reach this computer, separated by commas. This computer's own addresses are always accepted; any other name is refused."
                    >
                      <Input
                        id="allowed-hosts"
                        value={hosts}
                        placeholder="my-pc.local, tts.example.com"
                        onChange={(e) => setHosts(e.target.value)}
                        autoComplete="off"
                      />
                    </Field>
                  </>
                )}
                <Field
                  id="server-port"
                  label="Port"
                  configKey="server_port"
                  hint="The one port the app is served on (7770 when empty)."
                >
                  <Input
                    id="server-port"
                    className="w-32"
                    inputMode="numeric"
                    placeholder="7770"
                    value={port}
                    onChange={(e) => setPort(e.target.value.replace(/[^0-9]/g, ""))}
                  />
                </Field>
              </CardContent>
            </Card>

            {saved.auth_users.length > 0 && (
              <Card>
                <CardHeader>
                  <CardTitle>An old login</CardTitle>
                  <CardDescription>
                    A login for {saved.auth_users.join(", ")} is still stored in <code>config.json</code>. It was
                    Gradio&rsquo;s, and nothing checks it any more: the app opens without asking.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <Button
                    variant={removeAuth ? "default" : "outline"}
                    size="sm"
                    onClick={() => setRemoveAuth(!removeAuth)}
                  >
                    {removeAuth ? "Keep it" : "Remove it"}
                  </Button>
                </CardContent>
              </Card>
            )}

            <Card>
              <CardHeader>
                <CardTitle>HTTPS</CardTitle>
                <CardDescription>
                  Serve over HTTPS with your own certificate. Leave both files empty for plain HTTP.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-4">
                <Field id="ssl-keyfile" label="Key file" configKey="ssl_keyfile" hint="Path to the private key.">
                  <Input id="ssl-keyfile" value={keyfile} onChange={(e) => setKeyfile(e.target.value)} autoComplete="off" />
                </Field>
                <Field id="ssl-certfile" label="Certificate file" configKey="ssl_certfile" hint="Path to the certificate.">
                  <Input id="ssl-certfile" value={certfile} onChange={(e) => setCertfile(e.target.value)} autoComplete="off" />
                </Field>
                <Field
                  id="ssl-password"
                  label="Key password"
                  configKey="ssl_keyfile_password"
                  hint={saved.ssl_keyfile_password_set ? "One is stored. Leave empty to keep it." : "Only if the key is encrypted."}
                >
                  <div className="flex gap-2">
                    <Input
                      id="ssl-password"
                      type="password"
                      value={keyPassword}
                      disabled={removeKeyPassword}
                      placeholder={saved.ssl_keyfile_password_set ? "Unchanged" : ""}
                      onChange={(e) => setKeyPassword(e.target.value)}
                      autoComplete="new-password"
                    />
                    {saved.ssl_keyfile_password_set && (
                      <Button
                        variant={removeKeyPassword ? "default" : "outline"}
                        onClick={() => setRemoveKeyPassword(!removeKeyPassword)}
                      >
                        {removeKeyPassword ? "Keep" : "Remove"}
                      </Button>
                    )}
                  </div>
                </Field>
                <div className="flex items-center gap-2">
                  <input
                    id="ssl-verify"
                    type="checkbox"
                    checked={verify}
                    onChange={(e) => setVerify(e.target.checked)}
                  />
                  <Label htmlFor="ssl-verify" className="font-normal">
                    Verify the certificate <code className="text-xs text-muted-foreground">ssl_verify</code>
                  </Label>
                </div>
              </CardContent>
            </Card>
          </>
        )}

        <SettingsSaveBar
          dirty={changed}
          busy={busy}
          canSave={!!saved && problems.length === 0 && !onlyOnControl}
          onSave={save}
          onDiscard={() => saved && load(saved)}
          problems={problems}
          error={error}
          restartNeeded={applied}
        />
    </div>
  );
};
