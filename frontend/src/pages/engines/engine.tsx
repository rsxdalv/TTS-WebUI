import React from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { enginePkgOfSlug } from "../../functions/enginePath";
import { Template } from "../../components/Template";
import { FullscreenFrame } from "../../components/FullscreenFrame";
import { Button } from "../../components/ui/button";
import { ExtensionManager, ExtensionActions } from "../../components/ExtensionManager";
import { goPostStream } from "../../functions/goStream";
import { errorText, goGetJson, goSendJson } from "../../functions/goData";
import { ENGINES, STAGES, stageTitle } from "../../zero-gradio/registry";
import { useEngineDef } from "../../zero-gradio/useEngineDef";
import { useEngineAnswer } from "../../zero-gradio/useEngineAnswer";
import { useStageState } from "../../zero-gradio/stageState";
import { BackendStatus, Custom, Rendered } from "../../zero-gradio/StageView";
import { StageDock } from "../../zero-gradio/StageDock";

/**
 * /python/<name>: one Python engine, on one page. The extension's manager (install, update, uninstall, enable, start
 * with the app, start, shut down) and what its two backends are doing sit behind the status bar at the top; below is
 * the engine's tab, shown as Gradio's own page or drawn by this app (Mirror, Lite, Custom). The engine's own choice
 * (its ui_stage) is the view until `?stage=` says otherwise, and the button at the corner of the page switches.
 *
 * Opening the page starts nothing: a menu click must not load a model. The engine starts when Start is pressed (or
 * with the app, when "Start with WebUI" is on); until it runs the manager is open and the view says why it is empty.
 */
type ExtState = {
  installed: boolean;
  version?: string;
  enabled: boolean;
  autostart: boolean;
};

const EnginePage = () => {
  // /python/<name> (see enginePath: the dot of the package cannot be in a path)
  const pkg = enginePkgOfSlug(useParams().slug);
  const asked = useSearchParams()[0].get("stage");
  const base = `/api/go-data/engines/${encodeURIComponent(pkg)}`;
  const answer = useEngineAnswer(pkg, 2000);
  const { def } = useEngineDef(pkg);
  const st = useStageState(def ?? Object.values(ENGINES)[0]);
  const [info, setInfo] = React.useState<ExtState | null>(null);
  const [pending, setPending] = React.useState(false);
  // an engine that exited because the user shut it down did not fail
  const [stoppedByUser, setStoppedByUser] = React.useState(false);
  const [error, setError] = React.useState("");
  // null: the manager is open while the engine does not run, closed once it does; the button sets it
  const [showManager, setShowManager] = React.useState<boolean | null>(null);

  const refreshInfo = React.useCallback(async () => {
    try {
      const all = await goGetJson<Record<string, ExtState>>("/api/go-data/extensions/interface/state");
      setInfo(all[pkg] ?? null);
    } catch {
      // the panel keeps what it knew
    }
  }, [pkg]);
  React.useEffect(() => {
    refreshInfo();
  }, [refreshInfo]);

  // the answer of the poll ends the wait for a start
  React.useEffect(() => {
    if (answer && answer.state !== "starting" && answer.state !== "stopped") setPending(false);
  }, [answer]);

  const config = (op: "enable" | "disable" | "autostart", extra: object = {}) =>
    goSendJson<{ info?: string }>("POST", `/api/go-data/extension-config/${op}`, { package_name: pkg, ...extra });

  // Install and uninstall stream their output.
  const streamed =
    (op: "install" | "uninstall"): ExtensionActions["install"] =>
    async (log) => {
      const ok = await goPostStream(`/api/go-data/extensions/${op}`, { package_name: pkg }, log);
      log(ok ? `${op === "install" ? "Installed" : "Uninstalled"}.` : `${op} failed.`);
      await refreshInfo();
    };

  const actions: ExtensionActions = {
    install: streamed("install"),
    uninstall: streamed("uninstall"),
    start: async (log) => {
      log("Starting…");
      setError("");
      setStoppedByUser(false);
      setPending(true);
      try {
        await goSendJson("POST", `${base}/open`, {});
      } catch (e) {
        setPending(false);
        setError(errorText(e));
      }
    },
    shutdown: async (log) => {
      // both processes of the package: the Gradio engine and its Gradio-free shim
      let stopped = 0;
      let last: unknown;
      for (const variant of ["gradio", "shim"]) {
        try {
          await goSendJson("POST", `${base}/stop?variant=${variant}`, {});
          stopped++;
        } catch (e) {
          last = e; // that one may simply not be running
        }
      }
      setPending(false);
      if (stopped === 0 && last) {
        const why = errorText(last);
        throw new Error(/forbidden|403/i.test(why) ? "stopping an engine is off on this port: it is done on the control port" : why);
      }
      setStoppedByUser(true);
      log("Stopped.");
    },
    setEnabled: async (enabled, log) => {
      const r = await config(enabled ? "enable" : "disable");
      log(r.info || (enabled ? "Enabled." : "Disabled.") + " It applies the next time the app starts.");
      await refreshInfo();
    },
    setAutostart: async (autostart, log) => {
      await config("autostart", { enabled: autostart });
      log(autostart ? "Added to autostart." : "Removed from autostart.");
      await refreshInfo();
    },
  };

  const installed = info ? info.installed : true;
  const up = st.gradio.kind === "up" || st.shim.kind === "up" || answer?.state === "ready";
  const starting = pending || answer?.state === "starting";
  const failed = answer?.state === "failed" || (answer?.state === "exited" && !stoppedByUser);
  const title = def?.title ?? pkg.split(".").pop() ?? "Python engine";
  const status = !installed ? "not installed" : up ? "running" : starting ? "starting" : failed ? answer!.state : "stopped";
  const manager = showManager ?? (!installed || !up);

  const stage = STAGES.find((s) => s.id === asked) ?? STAGES.find((s) => s.id === st.defaultStage) ?? STAGES[0];
  const reason = def ? st.why(stage.id) : undefined;
  const shown = def && installed ? def : undefined;

  return (
    <Template title={def ? `${title} · ${stageTitle(stage)}` : title}>
      <div className="flex w-full max-w-6xl flex-col gap-3">
        <div className="flex items-center gap-3 text-sm" data-testid="engine-bar">
          <span
            className={`inline-block h-2 w-2 rounded-full ${up ? "bg-green-500" : starting ? "bg-yellow-400" : "bg-gray-400"}`}
            aria-hidden
          />
          <span className="font-semibold">{title}</span>
          <span className="text-muted-foreground">{status}</span>
          <Button variant="outline" size="sm" aria-expanded={manager} onClick={() => setShowManager(!manager)}>
            {manager ? "Hide manager" : "Manage"}
          </Button>
          <Link to="/python" className="ml-auto text-xs underline">
            All Python engines
          </Link>
        </div>
        {manager && pkg && (
          <div className="flex max-w-3xl flex-col gap-3">
            <ExtensionManager
              name={title}
              installed={installed}
              running={up}
              starting={starting}
              enabled={info?.enabled ?? true}
              autostart={info?.autostart ?? false}
              actions={actions}
            />
            {error && <div className="px-1 text-sm text-red-600">{error}</div>}
            {installed && starting && (
              <div className="px-1 text-sm text-muted-foreground">Starting the extension. The first start can take a minute.</div>
            )}
            {installed && failed && (
              <div className="px-1 text-sm text-red-600">
                The extension {answer?.state}. {answer?.error ?? ""}
              </div>
            )}
            {shown && <BackendStatus def={shown} st={st} />}
          </div>
        )}
        {shown && reason && (
          <div className="rounded-md border p-3 text-sm" data-testid="stage-reason">
            {reason} {manager ? "Start the engine above" : "Open the manager to start the engine"}, or pick another view with the
            button at the bottom right.
          </div>
        )}
        {shown && !reason && stage.id === "classic" && (
          <FullscreenFrame title={`${title} (Gradio)`} src={st.gradioBase + "/"} padded />
        )}
        {shown && !reason && stage.id === "mirror" && <Rendered key={st.gradioBase} base={st.gradioBase} />}
        {shown && !reason && stage.id === "lite" && <Rendered key={st.shimBase} base={st.shimBase} />}
        {shown && !reason && stage.id === "custom" && (
          <div className="max-w-xl">
            <Custom def={shown} base={st.customBase} />
          </div>
        )}
      </div>
      {shown && <StageDock def={shown} stage={stage} st={st} />}
    </Template>
  );
};

export default EnginePage;
