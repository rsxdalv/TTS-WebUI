import React from "react";
import { Template } from "../../components/Template";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { Label } from "../../components/ui/label";
import { RadioGroup, RadioGroupItem } from "../../components/ui/radio-group";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../../components/ui/card";
import { LauncherExtensionsLink } from "../../components/LauncherExtensionsLink";
import { errorText, goGetJson, goSendJson } from "../../functions/goData";

type Settings = {
  server_name: string;
  server_port: number | null;
  ssl_keyfile: string;
  ssl_certfile: string;
  ssl_verify: boolean | null;
  auth_users: string[];
  ssl_keyfile_password_set: boolean;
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

/** One labelled field: the plain-language label, a hint, and the config key it writes. */
const Field = ({
  id,
  label,
  hint,
  configKey,
  children,
}: {
  id: string;
  label: string;
  hint?: React.ReactNode;
  configKey?: string;
  children: React.ReactNode;
}) => (
  <div className="flex flex-col gap-1.5">
    <Label htmlFor={id} className="flex items-baseline gap-2">
      {label}
      {configKey && <code className="text-xs font-normal text-muted-foreground">{configKey}</code>}
    </Label>
    {children}
    {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
  </div>
);

const Problem = ({ children }: { children: React.ReactNode }) => (
  <p className="text-sm text-red-600">{children}</p>
);

/**
 * Where the app listens, who may open it and over what: the options the Go
 * core reads from config.json (server_name, server_port, auth, ssl_*). Only
 * what you changed is sent. Secrets never come back from the server: a
 * password field left empty keeps the stored one, and removing one is its own
 * button. The Gradio-only options of the old tab (inline, share, show_api, ...)
 * are not offered; they stay in the file as they are. Changes apply when the
 * app is restarted, which happens in the launcher.
 */
const ServerSettingsPage = () => {
  const [saved, setSaved] = React.useState<Settings | null>(null);
  const [access, setAccess] = React.useState<Access>("local");
  const [name, setName] = React.useState("");
  const [port, setPort] = React.useState("");
  const [keyfile, setKeyfile] = React.useState("");
  const [certfile, setCertfile] = React.useState("");
  const [verify, setVerify] = React.useState(false);
  const [keyPassword, setKeyPassword] = React.useState("");
  const [authUser, setAuthUser] = React.useState("");
  const [authPassword, setAuthPassword] = React.useState("");
  const [removeAuth, setRemoveAuth] = React.useState(false);
  const [removeKeyPassword, setRemoveKeyPassword] = React.useState(false);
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
    setKeyPassword("");
    setAuthUser("");
    setAuthPassword("");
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

  // What is wrong with the form, in the words the server uses; Go checks again.
  const problems: string[] = [];
  const portNumber = port.trim() === "" ? null : Number(port);
  if (portNumber !== null && (!Number.isInteger(portNumber) || portNumber < 1 || portNumber > 65535)) {
    problems.push("The port must be a whole number from 1 to 65535.");
  }
  if ([name, keyfile, certfile, keyPassword, authUser, authPassword].some(badLine)) {
    problems.push("Values must be single lines of at most 1024 characters.");
  }
  if (access === "custom" && !name.trim()) problems.push("Enter the address to listen on.");
  if (!!keyfile.trim() !== !!certfile.trim()) {
    problems.push("HTTPS needs both the key file and the certificate file, or neither.");
  }
  if (!!authUser !== !!authPassword) {
    problems.push("A login needs both a user name and a password.");
  }

  // Only what differs from what is stored.
  const body: Record<string, unknown> = {};
  if (saved) {
    if (name !== saved.server_name) body.server_name = name.trim();
    if (portNumber !== null && portNumber !== saved.server_port) body.server_port = portNumber;
    if (keyfile !== saved.ssl_keyfile) body.ssl_keyfile = keyfile.trim();
    if (certfile !== saved.ssl_certfile) body.ssl_certfile = certfile.trim();
    if (verify !== (saved.ssl_verify ?? false)) body.ssl_verify = verify;
    if (removeKeyPassword) body.ssl_keyfile_password = null;
    else if (keyPassword) body.ssl_keyfile_password = keyPassword;
    if (removeAuth) body.auth = null;
    else if (authUser && authPassword) body.auth = { user: authUser, password: authPassword };
  }
  const changed = Object.keys(body).length > 0;

  const willHaveLogin = removeAuth ? false : !!authUser || (saved?.auth_users.length ?? 0) > 0;
  const open = access !== "local" && !willHaveLogin;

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
    <Template title="Server Settings">
      <div className="flex w-full max-w-2xl flex-col gap-4 p-4">
        <p className="text-sm text-muted-foreground">
          Stored in <code>config.json</code>. This page is open at <code>{here}</code>. A change
          takes effect when the app is restarted.
        </p>

        {applied && (
          <div className="rounded-md border border-green-300 bg-green-50 p-3 text-sm text-green-900 dark:border-green-800 dark:bg-green-950 dark:text-green-100">
            Saved. Restart the app to apply it: stop and start it again from the{" "}
            <LauncherExtensionsLink text="launcher" hash="" />.
          </div>
        )}
        {error && (
          <div className="rounded-md border border-red-300 bg-red-50 p-3 text-sm text-red-800 dark:border-red-800 dark:bg-red-950 dark:text-red-100">
            {error}
          </div>
        )}

        {saved && (
          <>
            <Card>
              <CardHeader>
                <CardTitle>Network</CardTitle>
                <CardDescription>Which address the app listens on, and who can reach it.</CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-4">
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
                {open && (
                  <p className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-100">
                    Without a login, anyone who can reach this address can use the whole app,
                    including installing extensions. Set a login below first.
                  </p>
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

            <Card>
              <CardHeader>
                <CardTitle>Login</CardTitle>
                <CardDescription>
                  {saved.auth_users.length
                    ? `A login is set for ${saved.auth_users.join(", ")}.`
                    : "No login: the app opens without asking."}
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field id="auth-user" label="User name" configKey="auth">
                    <Input
                      id="auth-user"
                      value={authUser}
                      disabled={removeAuth}
                      onChange={(e) => setAuthUser(e.target.value)}
                      autoComplete="off"
                    />
                  </Field>
                  <Field id="auth-password" label="Password">
                    <Input
                      id="auth-password"
                      type="password"
                      value={authPassword}
                      disabled={removeAuth}
                      placeholder={saved.auth_users.length ? "Unchanged" : ""}
                      onChange={(e) => setAuthPassword(e.target.value)}
                      autoComplete="new-password"
                    />
                  </Field>
                </div>
                <p className="text-xs text-muted-foreground">
                  {saved.auth_users.length
                    ? "Fill in both to replace the login."
                    : "Fill in both to turn the login on."}
                </p>
                {saved.auth_users.length > 0 && (
                  <div>
                    <Button
                      variant={removeAuth ? "default" : "outline"}
                      size="sm"
                      onClick={() => setRemoveAuth(!removeAuth)}
                    >
                      {removeAuth ? "Keep the login" : "Turn the login off"}
                    </Button>
                  </div>
                )}
              </CardContent>
            </Card>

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

        {problems.length > 0 && (
          <div className="flex flex-col gap-1">
            {problems.map((p) => (
              <Problem key={p}>{p}</Problem>
            ))}
          </div>
        )}
        <div className="flex items-center gap-3">
          <Button onClick={save} disabled={!saved || busy || !changed || problems.length > 0}>
            {busy ? "Saving…" : "Save"}
          </Button>
          <Button variant="outline" disabled={!saved || busy || !changed} onClick={() => saved && load(saved)}>
            Discard changes
          </Button>
          {saved && !changed && <span className="text-sm text-muted-foreground">No unsaved changes.</span>}
        </div>
      </div>
    </Template>
  );
};

export default ServerSettingsPage;
