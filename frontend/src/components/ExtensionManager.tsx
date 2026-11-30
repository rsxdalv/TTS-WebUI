import React from "react";
import { DownloadIcon, PowerIcon, PowerOffIcon, RefreshCwIcon, RocketIcon, Trash2Icon } from "lucide-react";
import { Button } from "./ui/button";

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
}: {
  name: string;
  installed: boolean;
  enabled?: boolean;
  autostart?: boolean;
  actions?: ExtensionActions;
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

  const disabled = !!busy;

  return (
    <div className="flex w-full flex-col gap-3 rounded-md border bg-card p-3 text-card-foreground">
      <div className="flex flex-wrap items-center gap-2">
        <Button disabled={disabled} onClick={() => run(installed ? "Update" : "Install", actions.install)}>
          {installed ? <RefreshCwIcon className="mr-1.5 h-4 w-4" aria-hidden /> : <DownloadIcon className="mr-1.5 h-4 w-4" aria-hidden />}
          {busy === "Install" || busy === "Update" ? "Working…" : installed ? "Update" : "Install"}
        </Button>
        <label className="flex h-10 items-center gap-2 rounded-md border px-3 text-sm">
          <input
            type="checkbox"
            checked={autostartNow}
            disabled={disabled}
            onChange={(e) => {
              const v = e.target.checked;
              setAutostartNow(v);
              run("Start with WebUI", actions.setAutostart && ((l) => actions.setAutostart!(v, l)));
            }}
          />
          <RocketIcon className="h-4 w-4 text-muted-foreground" aria-hidden />
          Start with WebUI
        </label>
        <Button
          variant="secondary"
          disabled={disabled}
          onClick={() => {
            const v = !enabledNow;
            setEnabledNow(v);
            run(v ? "Enable" : "Disable", actions.setEnabled && ((l) => actions.setEnabled!(v, l)));
          }}
        >
          {enabledNow ? <PowerOffIcon className="mr-1.5 h-4 w-4" aria-hidden /> : <PowerIcon className="mr-1.5 h-4 w-4" aria-hidden />}
          {enabledNow ? "Disable" : "Enable"}
        </Button>
        <Button
          variant="destructive"
          className="ml-auto"
          disabled={disabled || !installed}
          onClick={() => window.confirm(`Uninstall ${name}?`) && run("Uninstall", actions.uninstall)}
        >
          <Trash2Icon className="mr-1.5 h-4 w-4" aria-hidden />
          Uninstall
        </Button>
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
