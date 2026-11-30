import React from "react";
import { Link, useParams } from "react-router-dom";
import { enginePkgOfSlug } from "../../functions/enginePath";
import { Template } from "../../components/Template";
import { ExtensionManager, ExtensionActions } from "../../components/ExtensionManager";
import { goPostStream } from "../../functions/goStream";
import { errorText, goGetJson, goSendJson } from "../../functions/goData";
import { ENGINES, STAGES, stageHref, stageTitle } from "../../zero-gradio/registry";
import { useEngineDef } from "../../zero-gradio/useEngineDef";
import { useEngineAnswer } from "../../zero-gradio/useEngineAnswer";
import { useStageState } from "../../zero-gradio/stageState";
import { BackendAddresses, BackendStatus } from "../../zero-gradio/StageView";

/**
 * /python/<name>: the home of one Python engine. The extension's manager (install, update, uninstall, enable,
 * start with the app, start, shut down), what its two backends are doing, and the pages that show it: the Gradio
 * tab and the Zero-Gradio stages, each with whether it can be shown right now.
 *
 * Opening this page starts nothing: a menu click must not load a model. The engine starts when Start is pressed
 * (or with the app, when "Start with WebUI" is on).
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
  const base = `/api/go-data/engines/${encodeURIComponent(pkg)}`;
  const answer = useEngineAnswer(pkg, 2000);
  const { def } = useEngineDef(pkg);
  const st = useStageState(def ?? Object.values(ENGINES)[0]);
  const [info, setInfo] = React.useState<ExtState | null>(null);
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState("");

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
      for (const variant of ["gradio", "shim"]) {
        try {
          await goSendJson("POST", `${base}/stop?variant=${variant}`, {});
        } catch {
          // that one was not running
        }
      }
      setPending(false);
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
  const failed = answer?.state === "failed" || answer?.state === "exited";
  const startStage = def && STAGES.find((s) => s.id === st.defaultStage);

  return (
    <Template title={def?.title ?? pkg.split(".").pop() ?? "Python engine"}>
      <div className="flex w-full max-w-3xl flex-col gap-4">
        {pkg && (
          <ExtensionManager
            name={def?.title ?? pkg.split(".").pop() ?? pkg}
            installed={installed}
            running={up}
            starting={starting}
            enabled={info?.enabled ?? true}
            autostart={info?.autostart ?? false}
            actions={actions}
          />
        )}
        {error && <div className="px-1 text-sm text-red-600">{error}</div>}
        {installed && starting && (
          <div className="px-1 text-sm text-muted-foreground">Starting the extension. The first start can take a minute.</div>
        )}
        {installed && failed && (
          <div className="px-1 text-sm text-red-600">
            The extension {answer?.state}. {answer?.error ?? ""}
          </div>
        )}
        {installed && def && (
          <>
            <BackendStatus def={def} st={st} />
            <h2 className="text-lg font-semibold">Views of the tab</h2>
            {startStage && (
              <p className="text-sm text-muted-foreground" data-testid="starts-on">
                {def.title} starts on {stageTitle(startStage)}: {startStage.blurb}.
              </p>
            )}
            <ul className="flex flex-col gap-2">
              {STAGES.map((s) => {
                const reason = st.why(s.id);
                return (
                  <li key={s.id} className="flex flex-col rounded-md border p-3">
                    <span>
                      <Link to={stageHref(def.pkg, s.id)} className="font-medium underline-offset-2 hover:underline">
                        {stageTitle(s)}
                      </Link>
                      {s.id === st.defaultStage && (
                        <span className="ml-2 text-xs text-primary" data-testid="starts-here">
                          starts here
                        </span>
                      )}
                    </span>
                    <span className="text-sm text-muted-foreground">{s.blurb}</span>
                    <span className={`text-xs ${reason ? "text-muted-foreground" : "text-green-600"}`}>{reason ?? "ready"}</span>
                  </li>
                );
              })}
            </ul>
            <BackendAddresses def={def} />
          </>
        )}
        <Link to="/python" className="text-xs underline">
          All Python engines
        </Link>
      </div>
    </Template>
  );
};

export default EnginePage;
