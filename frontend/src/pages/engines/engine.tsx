import React from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { ExternalLinkIcon, LoaderCircleIcon, PackageIcon, PlayIcon, PowerOffIcon, SettingsIcon, SquareIcon, TriangleAlertIcon } from "lucide-react";
import { enginePkgOfSlug } from "../../functions/enginePath";
import { DefaultModelsHint } from "../../components/DefaultModels";
import { Template } from "../../components/Template";
import { FullscreenFrame } from "../../components/FullscreenFrame";
import { Button } from "../../components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "../../components/ui/popover";
import { MODEL_GROUPS } from "../../data/models";
import { FAMILIES } from "../../data/families";
import { ExtensionManager, ExtensionActions } from "../../components/ExtensionManager";
import { goPostStream } from "../../functions/goStream";
import { errorText, goGetJson, goSendJson } from "../../functions/goData";
import { ENGINES, STAGES, stageTitle, type StageId } from "../../zero-gradio/registry";
import { useEngineDef } from "../../zero-gradio/useEngineDef";
import { useEngineAnswer } from "../../zero-gradio/useEngineAnswer";
import { useStageState } from "../../zero-gradio/stageState";
import { isRunning } from "../../zero-gradio/useBackend";
import { useNormalUrl } from "../../zero-gradio/useNormalUrl";
import { BackendStatus, Bundled, BundledPermissions, Rendered, StageLinks } from "../../zero-gradio/StageView";
import { BackendConsole, EngineFailureTail } from "./EngineConsole";
import { HelpTip } from "../../components/HelpTip";
import { usePrivileges, whyNot } from "../../functions/privileges";
import { OperationDialog, useExtensions } from "../launcher/extensions";

/**
 * /python/<name>: one Python engine, on one page. A header card says what the engine is doing and holds its one
 * Start / Stop button, the views (Gradio, or Mirror, Lite, React: drawn by this app) and a Settings toggle;
 * the settings (install, update, enable, start with the app, uninstall, the two backends) open under it. Below is
 * the engine's tab. The engine's own choice (its ui_stage) is the view until `?stage=` says otherwise.
 *
 * Opening the page starts nothing: a menu click must not load a model. The engine starts when Start is pressed (or
 * with the app, when "Start with WebUI" is on); until it runs the page says so, with a Start button.
 */
type ExtState = {
  installed: boolean;
  version?: string;
  enabled: boolean;
  autostart: boolean;
};

/** The backend a view is drawn from: the Gradio engine for the Gradio tab, Mirror and Bundled (its page calls the host's /api/gradio routes), the Gradio-free shim for the rest. */
const needs = (s: StageId): "gradio" | "shim" => (s === "lite" ? "shim" : "gradio");

const EnginePage = () => {
  // /python/<name> (see enginePath: the dot of the package cannot be in a path)
  const pkg = enginePkgOfSlug(useParams().slug);
  const asked = useSearchParams()[0].get("stage");
  const base = `/api/go-data/engines/${encodeURIComponent(pkg)}`;
  const answer = useEngineAnswer(pkg, 2000);
  // the list's operations: an install through them asks for the GPU when Python has to be installed first
  const store = useExtensions();
  const entry = store.entries.find((e) => e.package_name === pkg);
  const privileges = usePrivileges();
  const [info, setInfo] = React.useState<ExtState | null>(null);
  const { def } = useEngineDef(pkg, info?.installed);
  const st = useStageState(def ?? Object.values(ENGINES)[0]);
  const [pending, setPending] = React.useState(false);
  // an engine that exited because the user shut it down did not fail
  const [stoppedByUser, setStoppedByUser] = React.useState(false);
  const [error, setError] = React.useState("");
  // the process a start asked for that did not come up: its output is shown under the banner
  const [startFailed, setStartFailed] = React.useState<"gradio" | "shim" | null>(null);
  // null: the settings are open only while the engine is not installed; the button sets it
  const alive = React.useRef(true);
  React.useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const [showSettings, setShowSettings] = React.useState<boolean | null>(null);

  const refreshInfo = React.useCallback(async () => {
    try {
      const all = await goGetJson<Record<string, ExtState>>("/api/go-data/extensions/interface/state");
      setInfo(all[pkg] ?? null);
    } catch {
      // the page keeps what it knew
    }
  }, [pkg]);
  // and again after each of the list's operations, which read the list anew
  React.useEffect(() => {
    refreshInfo();
  }, [refreshInfo, store.data]);

  // the answer of the poll ends the wait for a start
  React.useEffect(() => {
    if (answer && answer.state !== "starting" && answer.state !== "stopped") setPending(false);
  }, [answer]);

  const config = (op: "enable" | "disable" | "autostart" | "ui-stage", extra: object = {}) =>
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
    install: async (log) => {
      if (!entry) return streamed("install")!(log);
      setShowSettings(false); // the install window takes over
      await store.run(entry, "install");
    },
    uninstall: streamed("uninstall"),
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

  // The view the engine opens on: what the core resolved (the local override, else the extension's first preference) is shown;
  // "the extension's choice" clears the override. The page follows on the next poll of the engine.
  const [override, setOverride] = React.useState<string | null>(null);
  const resolved = answer?.ui_views?.preferred[0] ?? answer?.ui_stage ?? "";
  const chosen = override ?? resolved;
  const setOpensOn = async (stage: string) => {
    setError("");
    setOverride(stage);
    try {
      await config("ui-stage", { ui_stage: stage });
    } catch (e) {
      setOverride(null);
      setError(errorText(e));
    }
  };

  // Start the process the view on show is drawn from.
  const start = async (which: "gradio" | "shim") => {
    setError("");
    setStartFailed(null);
    setStoppedByUser(false);
    setPending(true);
    try {
      type Answer = { state?: string; error?: string };
      let a = await goSendJson<Answer>("POST", `${base}/open?variant=${which}`, {});
      // The poll above watches the engine's default process, which does not change when the other one fails (or is
      // already up): follow the process that was asked for until it is ready or has failed.
      for (let i = 0; alive.current && (a.state === "starting" || a.state === "stopped") && i < 200; i++) {
        await new Promise((r) => setTimeout(r, 1500));
        a = await goGetJson<Answer>(`${base}?variant=${which}`);
      }
      // "starting" lasts until the page's own polls (every 2s) have seen it too, or it would say "not running" between
      if (a.state === "ready") await new Promise((r) => setTimeout(r, 2500));
      if (a.state === "failed" || a.state === "exited") {
        setStartFailed(which);
        setError(`${which === "shim" ? "The Gradio-free shim" : "The Gradio engine"} did not start${a.error ? `: ${a.error}` : "."}`);
      }
      if (alive.current) setPending(false);
    } catch (e) {
      setPending(false);
      setError(errorText(e));
    }
  };

  // Stop both processes of the package: the Gradio engine and its Gradio-free shim.
  const stop = async () => {
    setError("");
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
    if (stopped > 0) setStoppedByUser(true);
    else if (last) setError(errorText(last)); // a refusal says why: only this computer may stop an engine
  };

  const installed = info ? info.installed : true;
  const up = isRunning(st.gradio) || isRunning(st.shim) || answer?.state === "ready";
  // not asked yet: the page does not claim the engine is stopped before it knows
  const checking = !up && (st.gradio.kind === "checking" || st.shim.kind === "checking");
  const starting = pending || answer?.state === "starting";
  const failed = answer?.state === "failed" || (answer?.state === "exited" && !stoppedByUser);
  const title = def?.title ?? pkg.split(".").pop() ?? "Python engine";
  const status = !installed ? "not installed" : up ? "running" : starting ? "starting…" : failed ? answer!.state : checking ? "checking" : "stopped";
  const settings = showSettings ?? false;
  // the view the engine opens on is a setting in config.json: the control port's
  const opensOnBlocked = whyNot(privileges, "Changing the opening view");

  // The name the menu gives the model ("Tortoise"), else its family's, else the engine's own title. A family of
  // several packages (OpenVoice V1 and V2) does not name one of them.
  const familyName =
    MODEL_GROUPS.flatMap((g) => g.models).find((m) => m.pkg === pkg)?.title ??
    FAMILIES.find((f) => f.variants.some((v) => v.pkg === pkg) && new Set(f.variants.flatMap((v) => v.pkg ?? [])).size === 1)?.title ??
    title;
  const shown = def && installed ? def : undefined;
  const stage = STAGES.find((s) => s.id === asked) ?? STAGES.find((s) => s.id === st.defaultStage) ?? STAGES[0];
  const reason = shown ? st.why(stage.id) : undefined;
  // the control port: the view's address is not served here, so it is the normal port's page that is offered
  const away = !!shown && st.notServedHere(stage.id);
  const normalUrl = useNormalUrl(away);

  return (
    <Template title={shown ? `${title} · ${stageTitle(stage)}` : title}>
      <div className="flex w-full max-w-6xl flex-col gap-3">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-lg border bg-card p-3" data-testid="engine-bar">
          {/* the model's name as the menu has it, then the dot: what it is doing */}
          <span className="text-sm font-semibold" data-testid="engine-name">
            {familyName}
          </span>
          <span
            className={`inline-block h-2.5 w-2.5 shrink-0 rounded-full ${up ? "bg-green-500" : starting ? "bg-amber-400" : failed ? "bg-red-500" : "bg-gray-400"}`}
            role="img"
            aria-label={`${title} is ${status}`}
            title={`${title}: ${status}`}
          />
          {/* stopped: the card below has the Start button */}
          {shown && (up || starting) && (
            <Button size="sm" variant="outline" disabled={starting && !up} onClick={stop}>
              {up ? <SquareIcon className="mr-1.5 h-3.5 w-3.5" aria-hidden /> : <LoaderCircleIcon className="mr-1.5 h-3.5 w-3.5 animate-spin" aria-hidden />}
              {up ? "Stop" : "Starting…"}
            </Button>
          )}
          <div className="ml-auto flex flex-wrap items-center gap-3">
            {shown && <StageLinks def={shown} st={st} current={stage.id} />}
            <Popover open={settings} onOpenChange={setShowSettings}>
              <PopoverTrigger asChild>
                <Button variant={settings ? "secondary" : "outline"} size="sm" aria-expanded={settings}>
                  <SettingsIcon className="mr-1.5 h-3.5 w-3.5" />
                  Settings
                </Button>
              </PopoverTrigger>
              <PopoverContent align="end" className="max-h-[80vh] w-[min(38rem,calc(100vw-2rem))] overflow-y-auto" data-testid="engine-settings-popover">
                {pkg ? (
                  <div className="flex flex-col gap-3" data-testid="engine-settings">
                    <ExtensionManager
                      name={title}
                      installed={installed}
                      enabled={info?.enabled ?? true}
                      autostart={info?.autostart ?? false}
                      actions={actions}
                      blocked={whyNot(privileges, "Changing an extension")}
                    />
                    {shown && (
                      <div className="flex flex-col gap-2 rounded-md border p-3" data-testid="backends-card">
                        <div className="text-sm font-medium">Backends</div>
                        <BackendStatus
                          def={shown}
                          st={st}
                          stopBlocked={whyNot(privileges, "Stopping an engine")}
                          extra={(which) => (
                            <BackendConsole
                              base={base}
                              variant={which}
                              live={up || starting}
                              title={which === "shim" ? "Gradio-free shim" : "Gradio engine"}
                              defaultOpen={which === needs(stage.id)}
                            />
                          )}
                        />
                      </div>
                    )}
                    {shown && (
                      <div className="flex flex-col gap-2 rounded-md border p-3" data-testid="opens-on">
                        <label className="flex flex-wrap items-center gap-2 text-sm" title={opensOnBlocked}>
                          <span className="font-medium">Opens on</span>
                          <HelpTip label="About the opening view">
                            Your choice for this computer, kept in config.json; it wins over what the extension prefers. A view that cannot be shown (no bundled page, a shim
                            that failed) falls back to the next one.
                          </HelpTip>
                          <select
                            className="ml-auto h-8 rounded-md border bg-background px-2 text-sm disabled:opacity-50"
                            value={chosen}
                            disabled={!!opensOnBlocked}
                            aria-label="The view this engine opens on"
                            onChange={(e) => setOpensOn(e.target.value)}
                          >
                            <option value="">The extension's choice</option>
                            {STAGES.map((s) => (
                              <option key={s.id} value={s.id}>
                                {stageTitle(s)}
                                {answer?.ui_views && !answer.ui_views.supported.includes(s.id) ? " (not set up for this extension)" : ""}
                              </option>
                            ))}
                          </select>
                        </label>
                      </div>
                    )}
                    {shown && st.extras.length > 0 && (
                      <div className="flex flex-col gap-2 rounded-md border p-3" data-testid="views-setting">
                        <div className="flex items-center gap-2 text-sm font-medium">
                          More views
                          <HelpTip label="About more views">
                            {title} prefers {st.views?.preferred.map((id) => stageTitle(STAGES.find((s) => s.id === id)!)).join(", then ")}, so those are the views shown. It
                            also supports these; turn one on to show it next to them (kept in this browser).
                          </HelpTip>
                        </div>
                        {st.extras.map((id) => {
                          const stage = STAGES.find((s) => s.id === id)!;
                          return (
                            <label key={id} className="flex items-center gap-2 text-sm">
                              <input
                                type="checkbox"
                                checked={st.enabled.includes(id)}
                                onChange={(e) => st.setEnabled(e.target.checked ? [...st.enabled.filter((x) => x !== id), id] : st.enabled.filter((x) => x !== id))}
                              />
                              <span className="font-medium">{stageTitle(stage)}</span>
                              <span className="text-xs text-muted-foreground">{stage.blurb}</span>
                            </label>
                          );
                        })}
                      </div>
                    )}
                    {shown && <BundledPermissions st={st} />}
                  </div>
                ) : null}
              </PopoverContent>
            </Popover>
          </div>
        </div>

        {error && (
          <div className="flex items-start gap-2 rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900 dark:bg-red-950 dark:text-red-300">
            <TriangleAlertIcon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            <div className="min-w-0 flex-1">
              {error}
              {startFailed && <EngineFailureTail base={base} variant={startFailed} onOpenConsole={() => setShowSettings(true)} />}
            </div>
          </div>
        )}
        {failed && !error && (
          <div className="flex items-start gap-2 rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900 dark:bg-red-950 dark:text-red-300">
            <TriangleAlertIcon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            <div className="min-w-0 flex-1">
              The extension {answer?.state}. {answer?.error ?? ""}
              <EngineFailureTail base={base} variant={needs(stage.id)} onOpenConsole={() => setShowSettings(true)} />
            </div>
          </div>
        )}

        {installed && info && <DefaultModelsHint pkg={pkg} refresh={up} />}

        {!shown && (
          <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed p-12 text-center" data-testid="stage-reason">
            <PackageIcon className="h-8 w-8 text-muted-foreground" aria-hidden />
            <p className="text-lg font-medium">{title} is not installed</p>
            <p className="max-w-md text-sm text-muted-foreground">
              Install it in the settings. It gets its own Python environment, and nothing starts until you press Start.
            </p>
            {!settings && <Button onClick={() => setShowSettings(true)}>Open settings</Button>}
          </div>
        )}
        {shown && reason && (
          <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed p-12 text-center" data-testid="stage-reason">
            {starting ? (
              <LoaderCircleIcon className="h-8 w-8 animate-spin text-muted-foreground" aria-hidden />
            ) : (
              <PowerOffIcon className="h-8 w-8 text-muted-foreground" aria-hidden />
            )}
            <p className="text-lg font-medium">
              {checking && !starting
                ? `Checking ${title}…`
                : away
                  ? `${title} is ${up ? "running" : starting ? "starting" : "not running"}`
                  : up || starting
                    ? `${stageTitle(stage)} is not available yet`
                    : `${title} is not running`}
            </p>
            <p className="max-w-md text-sm text-muted-foreground">
              {away
                ? "Its page opens on the normal port. This is the control port, which does not serve engine pages, so that their scripts cannot reach the installer."
                : reason}
            </p>
            {away &&
              (normalUrl ? (
                <Button asChild variant={up ? "default" : "outline"}>
                  <a href={normalUrl}>
                    <ExternalLinkIcon className="mr-1.5 h-4 w-4" aria-hidden />
                    Open on the normal port ({new URL(normalUrl).host})
                  </a>
                </Button>
              ) : (
                <p className="text-sm text-muted-foreground">Looking for the normal port's address…</p>
              ))}
            {starting ? (
              <p className="text-sm text-muted-foreground">Starting. The first start can take a minute.</p>
            ) : !checking && !(away && up) && (away || st.startable(stage.id)) ? (
              <Button onClick={() => start(needs(stage.id))}>
                <PlayIcon className="mr-1.5 h-4 w-4" aria-hidden />
                Start {title}
              </Button>
            ) : null}
          </div>
        )}
        {shown && !reason && stage.id === "classic" && <FullscreenFrame title={`${title} (Gradio)`} src={st.gradioBase + "/"} padded />}
        {shown && !reason && stage.id === "mirror" && <Rendered key={st.gradioBase} base={st.gradioBase} />}
        {shown && !reason && stage.id === "lite" && <Rendered key={st.shimBase} base={st.shimBase} />}
        {shown && !reason && stage.id === "bundled" && <Bundled st={st} />}
        <OperationDialog store={store} />
      </div>
    </Template>
  );
};

export default EnginePage;
