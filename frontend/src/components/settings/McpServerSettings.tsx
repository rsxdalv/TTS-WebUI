import React from "react";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Switch } from "../ui/switch";
import { errorText, goDelete, goGetJson, goSendJson } from "../../functions/goData";
import { controlUrl, usePrivileges, whyNot } from "../../functions/privileges";
import { Field } from "./SettingsForm";

/** What GET /api/go-data/mcp-server answers. The token is never in it. */
type McpStatus = {
  auto_start: boolean;
  port: number;
  token_set: boolean;
  running: boolean;
  url: string;
  error?: string;
};

const BASE = "/api/go-data/mcp-server";

/**
 * The app's MCP server for other programs (Claude Desktop, an IDE, an agent): the sound, speech and
 * music tools of the Assistant, over HTTP on this computer only. Off until you start it, and
 * nothing connects without the token. The token is shown once, here, when it is made; only a
 * fingerprint of it is kept, so a lost token is replaced, not looked up.
 */
export const McpServerSettings = () => {
  const privileges = usePrivileges();
  /** Setting this up changes who can reach the app, so the normal port leaves it to the control port. */
  const blockedReason = whyNot(privileges, "Setting up the MCP server");
  const onlyOnControl = privileges?.mode === "blocked";
  const [status, setStatus] = React.useState<McpStatus | null>(null);
  const [port, setPort] = React.useState("");
  /** The token just made: held in this page only, until it is closed. */
  const [token, setToken] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState("");
  const [copied, setCopied] = React.useState("");

  const apply = React.useCallback((s: McpStatus) => {
    setStatus(s);
    setPort(String(s.port));
  }, []);

  React.useEffect(() => {
    goGetJson<McpStatus>(BASE).then(apply, (e) => setError(errorText(e)));
  }, [apply]);

  const act = async (run: () => Promise<McpStatus | void>) => {
    setBusy(true);
    setError("");
    try {
      const next = await run();
      if (next) apply(next);
    } catch (e) {
      setError(errorText(e));
      goGetJson<McpStatus>(BASE).then(apply, () => {});
    } finally {
      setBusy(false);
    }
  };

  const portNumber = Number(port);
  const portOk = Number.isInteger(portNumber) && portNumber >= 1024 && portNumber <= 65535;
  const portChanged = status !== null && portOk && portNumber !== status.port;

  const savePort = () => act(() => goSendJson<McpStatus>("PUT", BASE, { port: portNumber }));
  const start = () =>
    act(async () => {
      if (portChanged) await goSendJson<McpStatus>("PUT", BASE, { port: portNumber });
      return goSendJson<McpStatus>("POST", `${BASE}/activate`, {});
    });
  const stop = () => act(() => goSendJson<McpStatus>("POST", `${BASE}/stop`, {}));
  const newToken = () =>
    act(async () => {
      const made = await goSendJson<{ token: string; status: McpStatus }>("POST", `${BASE}/token`, {});
      setToken(made.token);
      return made.status;
    });
  const revoke = () =>
    act(async () => {
      setToken("");
      return goDelete<McpStatus>(`${BASE}/token`);
    });
  const autoStart = (on: boolean) => act(() => goSendJson<McpStatus>("PUT", BASE, { auto_start: on }));

  const copy = async (what: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(what);
      window.setTimeout(() => setCopied(""), 2000);
    } catch {
      setError("The browser did not allow copying. Select the text and copy it by hand.");
    }
  };

  const url = status?.url ?? "";
  const command = `claude mcp add --transport http tts-webui ${url} --header "Authorization: Bearer ${token}"`;
  const json = JSON.stringify(
    { mcpServers: { "tts-webui": { type: "http", url, headers: { Authorization: `Bearer ${token}` } } } },
    null,
    2
  );

  return (
    <div className="flex max-w-2xl flex-col gap-6">
      <div>
        <h2 className="text-lg font-semibold">MCP server</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Lets another program on this computer (Claude Desktop, an IDE, an agent) make speech, sound effects and music
          with the models you have installed. It cannot install anything, and it cannot read your files or history. It
          is off until you start it, and it answers only this computer, with the token below.
        </p>
      </div>

      {onlyOnControl && privileges && (
        <p className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-100">
          The MCP server is set up on the control port, not here:{" "}
          <a className="underline" href={controlUrl(privileges, "/settings/mcp-server")}>
            open this page there
          </a>
          .
        </p>
      )}

      {error && (
        <p role="alert" className="rounded-md border border-destructive/50 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      )}

      {status && (
        <>
          <p className="text-sm">
            Status:{" "}
            <strong className={status.running ? "text-green-600 dark:text-green-400" : undefined}>
              {status.running ? "running" : "stopped"}
            </strong>
            {status.running && (
              <>
                {" "}
                at <code className="text-xs">{status.url}</code>
              </>
            )}
          </p>

          <Field
            id="mcp-port"
            label="Port"
            hint="Used on this computer only (127.0.0.1). A change applies the next time you start it."
          >
            <div className="flex gap-2">
              <Input
                id="mcp-port"
                inputMode="numeric"
                className="w-32"
                value={port}
                aria-invalid={!portOk}
                onChange={(e) => setPort(e.target.value.replace(/\D/g, ""))}
              />
              <Button type="button" variant="outline" disabled={busy || !portChanged || !!blockedReason} title={blockedReason} onClick={savePort}>
                Save port
              </Button>
            </div>
            {!portOk && <p className="text-xs text-destructive">A port between 1024 and 65535.</p>}
          </Field>

          <Field
            id="mcp-token"
            label="Token"
            hint={
              status.token_set
                ? "A token is set. It is not stored and cannot be shown again: make a new one to replace it (the old one stops working at once)."
                : "No token yet. Make one first: nothing can connect without it."
            }
          >
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" disabled={busy || !!blockedReason} title={blockedReason} onClick={newToken}>
                {status.token_set ? "Replace token" : "Make a token"}
              </Button>
              {status.token_set && (
                <Button type="button" variant="outline" disabled={busy || !!blockedReason} title={blockedReason} onClick={revoke}>
                  Revoke (and stop)
                </Button>
              )}
            </div>
          </Field>

          {token && (
            <div className="flex flex-col gap-3 rounded-md border bg-muted/40 p-3">
              <p className="text-sm font-medium">Your new token. Copy it now: it is shown only once.</p>
              <div className="flex gap-2">
                <Input readOnly aria-label="New token" value={token} className="font-mono text-xs" onFocus={(e) => e.currentTarget.select()} />
                <Button type="button" variant="outline" onClick={() => copy("token", token)}>
                  {copied === "token" ? "Copied" : "Copy"}
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                For a client that takes an HTTP server with headers (Claude Code, Cursor, and others):
              </p>
              <pre className="overflow-x-auto rounded bg-background p-2 text-xs">{command}</pre>
              <div className="flex gap-2">
                <Button type="button" variant="outline" size="sm" onClick={() => copy("command", command)}>
                  {copied === "command" ? "Copied" : "Copy command"}
                </Button>
                <Button type="button" variant="outline" size="sm" onClick={() => copy("json", json)}>
                  {copied === "json" ? "Copied" : "Copy as JSON settings"}
                </Button>
                <Button type="button" variant="ghost" size="sm" onClick={() => setToken("")}>
                  I have copied it
                </Button>
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3">
            {status.running ? (
              <Button type="button" variant="outline" disabled={busy || !!blockedReason} title={blockedReason} onClick={stop}>
                Stop
              </Button>
            ) : (
              <Button type="button" disabled={busy || !status.token_set || !portOk || !!blockedReason} title={blockedReason} onClick={start}>
                Start
              </Button>
            )}
            {!status.running && !status.token_set && <span className="text-xs text-muted-foreground">Make a token to start it.</span>}
          </div>

          <div className="flex items-center justify-between gap-4 rounded-md border p-3">
            <div>
              <p className="text-sm font-medium">Start with the app</p>
              <p className="text-xs text-muted-foreground">
                Starts the server each time TTS WebUI starts. It still needs a token, and still answers only this
                computer.
              </p>
            </div>
            <Switch
              aria-label="Start the MCP server with the app"
              checked={status.auto_start}
              disabled={busy || !!blockedReason}
              onCheckedChange={autoStart}
            />
          </div>
        </>
      )}
    </div>
  );
};
