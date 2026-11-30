import React from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { enginePageHref, enginePkgOf } from "../../functions/enginePath";
import { Template } from "../../components/Template";
import { Button } from "../../components/ui/button";
import { FullscreenFrame } from "../../components/FullscreenFrame";
import { ExtensionManager, ExtensionActions } from "../../components/ExtensionManager";
import { goPostStream } from "../../functions/goStream";
import { errorText, goGetJson, goSendJson } from "../../functions/goData";
import { registered, stagePageFor, stageHref } from "../../zero-gradio/registry";

type Answer = {
  package: string;
  name: string;
  state: "stopped" | "starting" | "ready" | "failed" | "exited";
  error?: string;
  public_port: number;
  path: string;
  /** The process this answer is about: "" the Gradio engine, "shim" the Gradio-free one. */
  variant?: string;
  /** The stage the engine starts on (classic, mirror, lite or custom). */
  ui_stage?: string;
  /** Why the shim failed when the engine runs on Gradio in its place. */
  fallback?: string;
};

/**
 * Opening the page starts the engine (Go starts it only when it is installed)
 * and shows the engine's own Gradio page. That page is served by the router on
 * the Gradio port, so the frame points there, on the host this page was
 * opened from.
 */
type ExtState = {
  installed: boolean;
  version?: string;
  enabled: boolean;
  autostart: boolean;
};

const EnginePage = ({ pkg: fixedPkg, name: fixedName }: { pkg?: string; name?: string }) => {
  // /tools/engine/<name> (see enginePath: the dot of the package cannot be in a path); /tools/engine?pkg=<package> is
  // the older form, still read, and sent to the path form when the package has one.
  const slug = useParams().slug;
  const queryPkg = useSearchParams()[0].get("pkg");
  const pkg = fixedPkg ?? enginePkgOf(slug, queryPkg);
  const canonical = !fixedPkg && !slug && queryPkg ? enginePageHref(queryPkg) : "";
  const [answer, setAnswer] = React.useState<Answer | null>(null);
  const [error, setError] = React.useState("");
  const [attempt, setAttempt] = React.useState(0);
  const base = `/api/go-data/engines/${encodeURIComponent(pkg)}`;
  const navigate = useNavigate();
  React.useEffect(() => {
    if (canonical && !canonical.includes("?")) navigate(canonical, { replace: true });
  }, [canonical, navigate]);
  const [info, setInfo] = React.useState<ExtState | null>(null);
  // Errors wait until the install state is known: opening an engine that is not
  // installed fails first, and that must not flash as a red error.
  const [infoKnown, setInfoKnown] = React.useState(false);
  const [stoppedByUser, setStoppedByUser] = React.useState(false);
  const [full, setFull] = React.useState(false);

  const refreshInfo = React.useCallback(async () => {
    try {
      const all = await goGetJson<Record<string, ExtState>>(
        "/api/go-data/extensions/interface/state"
      );
      setInfo(all[pkg] ?? null);
    } catch {
      // the panel keeps what it knew
    } finally {
      setInfoKnown(true);
    }
  }, [pkg]);
  React.useEffect(() => {
    refreshInfo();
  }, [refreshInfo, attempt]);

  const config = (op: "enable" | "disable" | "autostart", extra: object = {}) =>
    goSendJson<{ info?: string }>("POST", `/api/go-data/extension-config/${op}`, {
      package_name: pkg,
      ...extra,
    });

  // Install and uninstall stream their output; the page opens the extension
  // again afterwards (it starts when it is installed, and says so when it is not).
  const streamed =
    (op: "install" | "uninstall"): ExtensionActions["install"] =>
    async (log) => {
      const ok = await goPostStream(`/api/go-data/extensions/${op}`, { package_name: pkg }, log);
      log(ok ? `${op === "install" ? "Installed" : "Uninstalled"}.` : `${op} failed.`);
      await refreshInfo();
      if (ok) {
        setStoppedByUser(false);
        setAttempt((a) => a + 1);
      }
    };

  const actions: ExtensionActions = {
    install: streamed("install"),
    uninstall: streamed("uninstall"),
    start: async (log) => {
      log("Starting…");
      setStoppedByUser(false);
      setAttempt((a) => a + 1);
    },
    shutdown: async (log) => {
      // the process this page is showing: no variant would be the Gradio engine, which may not be the one that runs
      await goSendJson("POST", `${base}/stop?variant=${answer?.variant === "shim" ? "shim" : "gradio"}`, {});
      setStoppedByUser(true);
      setAnswer(await goGetJson<Answer>(base));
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

  React.useEffect(() => {
    let live = true;
    setError("");
    setAnswer(null);
    const poll = async (first: boolean) => {
      try {
        const a = first
          ? await goSendJson<Answer>("POST", `${base}/open`, {})
          : await goGetJson<Answer>(base);
        if (!live) return;
        setAnswer(a);
        if (a.state === "starting" || (first && a.state !== "ready")) {
          setTimeout(() => poll(false), 750);
        }
      } catch (e) {
        if (live) setError(errorText(e));
      }
    };
    poll(true);
    return () => {
      live = false;
    };
  }, [base, attempt]);

  // An engine whose stage is above Classic opens on that stage's page once it is ready.
  const target = answer?.state === "ready" ? stagePageFor(answer, registered(pkg)) : null;
  React.useEffect(() => {
    if (target) navigate(stageHref(registered(pkg)?.id ?? pkg, target), { replace: true });
  }, [target, pkg, navigate]);

  const src =
    answer?.state === "ready" && !target
      ? `${window.location.protocol}//${window.location.hostname}:${answer.public_port}${answer.path}`
      : "";

  // Not installed is a state of the panel (Install button, "Not installed"), not an error.
  const notInstalled = info ? !info.installed : false;
  const hideProblems = notInstalled || !infoKnown;
  const failed = answer?.state === "failed" || (answer?.state === "exited" && !stoppedByUser);

  return (
    <Template title={fixedName ?? answer?.name ?? "Extension"}>
      <div className="flex w-full flex-col gap-2">
        {error && !hideProblems && <div className="p-4 text-red-600">{error}</div>}
        {!hideProblems && answer?.state === "starting" && (
          <div className="px-1 text-sm text-muted-foreground">
            Starting the extension. The first start can take a minute.
          </div>
        )}
        {!hideProblems && answer?.fallback && (
          <div className="px-1 text-sm text-amber-600" data-testid="fallback">
            The Gradio-free shim failed to start, so the engine runs on Gradio: {answer.fallback}
          </div>
        )}
        {!hideProblems && failed && (
          <div className="p-4">The extension {answer?.state}. {answer?.error ?? ""}</div>
        )}
        {!hideProblems && (error || failed) && (
          <div className="px-4 pb-2">
            <Button onClick={() => setAttempt(attempt + 1)}>Try again</Button>
          </div>
        )}
        {pkg && (
          <ExtensionManager
            name={fixedName ?? answer?.name ?? pkg.split(".").pop() ?? pkg}
            installed={info ? info.installed : true}
            running={answer?.state === "ready"}
            starting={answer?.state === "starting"}
            trailing={
              src ? (
                <Button variant="outline" size="sm" onClick={() => setFull(true)}>
                  Fullscreen
                </Button>
              ) : undefined
            }
            enabled={info?.enabled ?? true}
            autostart={info?.autostart ?? false}
            actions={actions}
          />
        )}
        {src && (
          <FullscreenFrame
            title={answer?.name || pkg}
            src={src}
            padded
            full={full}
            onFullChange={setFull}
            hideToolbar
          />
        )}
      </div>
    </Template>
  );
};

export default EnginePage;
