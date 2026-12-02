import React from "react";
import { DownloadIcon, LockIcon, PowerIcon, PowerOffIcon, RefreshCwIcon, RocketIcon, Trash2Icon } from "lucide-react";
import { Button } from "./ui/button";
import { Switch } from "./ui/switch";

/**
 * The settings of an extension that runs in its own venv: Install / Update, Uninstall, Disable / Enable and Start
 * with WebUI (the buttons of the Gradio tab's "Manage <name> Extension" box), with a console under them for what an
 * action says. Starting and stopping the engine is not here: the engine page has Start / Stop in its header.
 *
 * Each action is an optional handler, and one that is not given writes "not connected" to the console. A handler
 * may append to the console through the `log` it is given.
 */
export type ExtensionActions = {
  install?: (log: (line: string) => void) => Promise<void> | void;
  uninstall?: (log: (line: string) => void) => Promise<void> | void;
  setEnabled?: (enabled: boolean, log: (line: string) => void) => Promise<void> | void;
  setAutostart?: (autostart: boolean, log: (line: string) => void) => Promise<void> | void;
};

export const ExtensionManager = ({
  name,
  installed,
  enabled = true,
  autostart = false,
  actions = {},
  blocked = "",
}: {
  name: string;
  installed: boolean;
  enabled?: boolean;
  autostart?: boolean;
  actions?: ExtensionActions;
  /** Why none of these can be done from this page (the control port does them); "" when they can. Shown on hover, the buttons disabled. */
  blocked?: string;
}) => {
  const [busy, setBusy] = React.useState("");
  const [lines, setLines] = React.useState<string[]>([]);
  const [enabledNow, setEnabledNow] = React.useState(enabled);
  const [autostartNow, setAutostartNow] = React.useState(autostart);
  const consoleRef = React.useRef<HTMLPreElement>(null);

  React.useEffect(() => setEnabledNow(enabled), [enabled]);
  React.useEffect(() => setAutostartNow(autostart), [autostart]);
  React.useEffect(() => {
    consoleRef.current?.scrollTo({ top: consoleRef.current.scrollHeight });
  }, [lines]);

  const log = (line: string) => setLines((l) => [...l, line]);

  type Handler = ((log: (line: string) => void) => Promise<void> | void) | undefined;
  const run = async (label: string, handler: Handler) => {
    setBusy(label);
    try {
      if (!handler) log(`${label}: not connected yet`);
      else await handler(log);
    } catch (e) {
      log(`${label} failed: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setBusy("");
    }
  };

  const busyNow = !!busy;
  // Every action here changes the machine: the control port only (react_ui_backend/privileged.go). Said on hover, with a lock.
  const locked = !!blocked;
  const disabled = busyNow || locked;
  const tip = (what: string) => (locked ? blocked : what);

  return (
    <div className="flex w-full flex-col gap-3 rounded-md border bg-card p-3 text-card-foreground">
      <div className="flex flex-wrap items-center gap-2">
        <span title={tip(installed ? `Update ${name} to the newest version` : `Install ${name}`)} data-testid="ext-install">
          <Button size="sm" variant={installed ? "outline" : "default"} className="gap-1.5" disabled={disabled} onClick={() => run(installed ? "Update" : "Install", actions.install)}>
            {locked ? <LockIcon className="h-4 w-4" aria-hidden /> : installed ? <RefreshCwIcon className="h-4 w-4" aria-hidden /> : <DownloadIcon className="h-4 w-4" aria-hidden />}
            {busy === "Install" || busy === "Update" ? "Working…" : installed ? "Update" : "Install"}
          </Button>
        </span>
        <label
          className={`flex h-9 items-center gap-2 rounded-md border px-3 text-sm ${disabled ? "opacity-60" : ""}`}
          title={tip("Start this engine whenever the app starts")}
          data-testid="ext-autostart"
        >
          {locked ? <LockIcon className="h-4 w-4 text-muted-foreground" aria-hidden /> : <RocketIcon className="h-4 w-4 text-muted-foreground" aria-hidden />}
          Start with WebUI
          <Switch
            className="h-5 w-9"
            checked={autostartNow}
            disabled={disabled}
            onCheckedChange={(v) => {
              setAutostartNow(v);
              run("Start with WebUI", actions.setAutostart && ((l) => actions.setAutostart!(v, l)));
            }}
          />
        </label>
        <label
          className={`flex h-9 items-center gap-2 rounded-md border px-3 text-sm ${disabled ? "opacity-60" : ""}`}
          title={tip(enabledNow ? "Turn this extension off (applies the next time the app starts)" : "Turn this extension on (applies the next time the app starts)")}
          data-testid="ext-enabled"
        >
          {locked ? (
            <LockIcon className="h-4 w-4 text-muted-foreground" aria-hidden />
          ) : enabledNow ? (
            <PowerIcon className="h-4 w-4 text-green-600" aria-hidden />
          ) : (
            <PowerOffIcon className="h-4 w-4 text-muted-foreground" aria-hidden />
          )}
          {enabledNow ? "Enabled" : "Disabled"}
          <Switch
            className="h-5 w-9"
            checked={enabledNow}
            disabled={disabled}
            onCheckedChange={(v) => {
              setEnabledNow(v);
              run(v ? "Enable" : "Disable", actions.setEnabled && ((l) => actions.setEnabled!(v, l)));
            }}
          />
        </label>
        <span className="ml-auto" title={tip(installed ? `Remove ${name} and its Python environment` : `${name} is not installed`)} data-testid="ext-uninstall">
          <Button
            size="sm"
            variant="ghost"
            className="gap-1.5 text-destructive hover:bg-destructive/10 hover:text-destructive"
            disabled={disabled || !installed}
            onClick={() => window.confirm(`Uninstall ${name}?`) && run("Uninstall", actions.uninstall)}
          >
            {locked ? <LockIcon className="h-4 w-4" aria-hidden /> : <Trash2Icon className="h-4 w-4" aria-hidden />}
            Uninstall
          </Button>
        </span>
      </div>

      {lines.length > 0 && (
        <div>
          <div className="mb-1 text-sm font-medium">Console</div>
          <pre ref={consoleRef} className="h-32 overflow-auto rounded-md border bg-muted p-2 text-xs text-foreground">
            {lines.join("\n")}
          </pre>
        </div>
      )}
    </div>
  );
};
