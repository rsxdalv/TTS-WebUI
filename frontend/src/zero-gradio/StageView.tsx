import React from "react";
import { Link } from "react-router-dom";
import { AppWindowIcon, CodeXmlIcon, CopyIcon, PackageIcon, PlayIcon, SquareIcon, ZapIcon, type LucideIcon } from "lucide-react";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { Engine } from "./engine";
import { Page, StatusBar, WireLog } from "./Renderer";
import { errorText, goSendJson } from "../functions/goData";
import { Backend, EngineDef, STAGES, StageId, cleanBase, defaultBase, saveBase, savedBase, stageHref, stageTitle } from "./registry";
import type { BackendState } from "./useBackend";
import type { StageState } from "./stageState";
import { SchemaView } from "../schema-ui/SchemaView";
import { describeApproval } from "../ext-pages/prepare";

const dot = (s: BackendState) =>
  s.kind === "up" ? "bg-green-500" : s.kind === "checking" ? "bg-yellow-400" : "bg-gray-400";
const word = (s: BackendState) => (s.kind === "up" ? "running" : s.kind === "checking" ? "checking" : "not running");

/**
 * Start or stop one backend of the engine through the Go core: the Gradio engine, or its Gradio-free variant
 * (a second process of the same package). Only offered while the backend is at its router address: an address
 * typed in by hand is somebody else's process.
 */
const BackendControl = ({ def, which, state, base }: { def: EngineDef; which: Backend; state: BackendState; base: string }) => {
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState("");
  // the answer of the poll in useBackend ends the wait
  React.useEffect(() => {
    if (state.kind === "up") setPending(false);
  }, [state.kind]);
  if (base !== defaultBase(def.pkg, which)) return null;
  const root = `/api/go-data/engines/${encodeURIComponent(def.pkg)}`;
  // No variant would mean the engine's default process: name the one this row is about.
  const q = `?variant=${which}`;
  const run = async (what: "open" | "stop") => {
    setError("");
    setPending(true);
    try {
      await goSendJson("POST", `${root}/${what}${q}`, {});
      if (what === "stop") setPending(false);
    } catch (e) {
      setPending(false);
      setError(errorText(e));
    }
  };
  return (
    <span className="flex items-center gap-2">
      {state.kind === "up" ? (
        <Button size="sm" variant="outline" className="h-6 gap-1 px-2 text-xs" onClick={() => run("stop")}>
          <SquareIcon className="h-3 w-3" aria-hidden />
          Stop
        </Button>
      ) : (
        <Button size="sm" variant="outline" className="h-6 gap-1 px-2 text-xs" disabled={pending} onClick={() => run("open")}>
          <PlayIcon className="h-3 w-3" aria-hidden />
          {pending ? "Starting…" : "Start"}
        </Button>
      )}
      {error && <span className="text-red-600">{error}</span>}
    </span>
  );
};

/** The two backends of an engine, whether each answers, and a button to start or stop it. */
export const BackendStatus = ({ def, st }: { def: EngineDef; st: StageState }) => (
  <div className="flex flex-col gap-1 text-xs" data-testid="backends">
    <span className="flex items-center gap-2">
      <span className={`inline-block h-2 w-2 rounded-full ${dot(st.gradio)}`} />
      Gradio engine: {word(st.gradio)} <code className="text-muted-foreground">{st.gradioBase}</code>
      <BackendControl def={def} which="gradio" state={st.gradio} base={st.gradioBase} />
    </span>
    <span className="flex items-center gap-2">
      <span className={`inline-block h-2 w-2 rounded-full ${dot(st.shim)}`} />
      Gradio-free shim: {word(st.shim)} <code className="text-muted-foreground">{st.shimBase}</code>
      <BackendControl def={def} which="shim" state={st.shim} base={st.shimBase} />
    </span>
    {st.fallback && (
      <span className="text-amber-600" data-testid="fallback">
        The shim failed to start, so the engine runs on Gradio: {st.fallback}
      </span>
    )}
  </div>
);

/** One icon per view: Classic is a window (Gradio's own page), Mirror a copy of it, Lite the fast shim, Custom code. */
const STAGE_ICON: Record<StageId, LucideIcon> = {
  classic: AppWindowIcon,
  mirror: CopyIcon,
  lite: ZapIcon,
  custom: CodeXmlIcon,
  bundled: PackageIcon,
};

/**
 * The views of one engine as a segmented control: the one shown is filled, one that cannot be shown right now is
 * dimmed (its reason is the tooltip), and the one the engine starts on carries a dot.
 */
export const StageLinks = ({ def, st, current }: { def: EngineDef; st: StageState; current?: StageId }) => (
  <nav className="inline-flex overflow-hidden rounded-md border text-sm" aria-label="Views">
    {STAGES.filter((s) => st.visible(s.id) || s.id === current).map((s, i) => {
      const reason = st.why(s.id);
      const here = s.id === current;
      const notSetUp = st.unsupported(s.id);
      const rank = st.preferredRank(s.id);
      return (
        <Link
          key={s.id}
          to={stageHref(def.pkg, s.id)}
          replace
          title={[s.blurb, notSetUp ? "This extension is not set up for this view" : "", rank ? `Preferred view number ${rank}` : "", reason ?? ""].filter(Boolean).join(". ")}
          aria-current={here ? "page" : undefined}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 ${i > 0 ? "border-l" : ""} ${
            here
              ? "bg-primary text-primary-foreground"
              : reason || notSetUp
                ? "text-muted-foreground hover:bg-muted"
                : "hover:bg-muted"
          }`}
        >
          {React.createElement(STAGE_ICON[s.id], { className: "h-3.5 w-3.5", "aria-hidden": true })}
          {stageTitle(s)}
          {s.id === st.defaultStage && (
            <span className="ml-1.5 text-[9px] align-middle" title="The engine starts on this view" aria-label="starts here">
              ●
            </span>
          )}
        </Link>
      );
    })}
  </nav>
);

/** The renderer stages (Mirror, Lite): one Engine over a backend, drawn by the registry of components. */
export const Rendered = ({ base }: { base: string }) => {
  const engine = React.useMemo(() => new Engine(base), [base]);
  // Which engine has its config: a new Engine (new address, hot reload) is not ready, whatever the last one was.
  const [loaded, setLoaded] = React.useState<Engine | null>(null);
  const [error, setError] = React.useState("");
  React.useEffect(() => {
    let live = true;
    setError("");
    engine.load().then(
      () => live && setLoaded(engine),
      (e) => live && setError(String(e?.message ?? e))
    );
    return () => {
      live = false;
    };
  }, [engine]);
  if (error) return <div className="p-3 text-sm text-red-600">{error}</div>;
  if (loaded !== engine) return null;
  return (
    <div>
      {/* the tab has the whole width; what is running and what it sends float over its corner, and take no room while idle */}
      <Page engine={engine} />
      <aside className="pointer-events-none fixed bottom-3 right-3 z-30 flex w-80 max-w-[calc(100vw-1.5rem)] flex-col items-end gap-2">
        <StatusBar engine={engine} className="pointer-events-auto w-full rounded-md border bg-background/95 p-2 shadow-lg" />
        <details className="pointer-events-auto w-full rounded-md border bg-background/95 shadow-lg" data-testid="wire">
          <summary className="cursor-pointer px-3 py-1.5 text-xs font-medium text-muted-foreground">What the page sends</summary>
          <div className="border-t p-2">
            <WireLog engine={engine} />
          </div>
        </details>
      </aside>
    </div>
  );
};

/** The Custom stage: the generated tab, which only needs the backend's call API. */
export const Custom = ({ def, base }: { def: EngineDef; base: string }) => {
  const [Tab, setTab] = React.useState<React.ComponentType<{ base: string }> | null>(null);
  React.useEffect(() => {
    let live = true;
    def.generated?.().then((m) => live && setTab(() => m.default));
    return () => {
      live = false;
    };
  }, [def]);
  return Tab ? <Tab base={base} /> : null;
};

/** The Bundled stage: the extension page the engine's package brings (checked already: `why("bundled")` is empty), and what it may do. */
export const Bundled = ({ st }: { st: StageState }) => {
  const rec = st.bundled;
  if (!rec || rec.status !== "ok" || !rec.page || !rec.options) return null;
  return (
    <div className="flex flex-col gap-3" data-testid="bundled-page">
      <SchemaView key={rec.entry.id} json={rec.page} options={rec.options} />
      <details className="text-xs text-muted-foreground">
        <summary className="cursor-pointer">What this page is allowed to do</summary>
        <ul className="mt-1 list-disc pl-5">
          {describeApproval(rec.entry, rec.page).map((l, i) => (
            <li key={i}>{l}</li>
          ))}
        </ul>
      </details>
    </div>
  );
};

const BackendField = ({ pkg, which, label }: { pkg: string; which: Backend; label: string }) => {
  const [value, setValue] = React.useState(() => savedBase(pkg, which));
  const [bad, setBad] = React.useState(false);
  return (
    <label className="flex flex-col gap-1 text-xs">
      {label}
      <div className="flex gap-2">
        <Input
          className="h-8"
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            setBad(false);
          }}
        />
        <Button
          size="sm"
          variant="outline"
          onClick={() => {
            const ok = cleanBase(value);
            if (!ok) return setBad(true);
            saveBase(pkg, which, ok);
            window.location.reload();
          }}
        >
          Save
        </Button>
      </div>
      {bad && <span className="text-red-600">Use an http(s) address or a path such as /name.</span>}
    </label>
  );
};

/** Where the two backends answer; kept in this browser. */
export const BackendAddresses = ({ def }: { def: EngineDef }) => (
  <details className="text-sm">
    <summary className="cursor-pointer text-xs text-muted-foreground">Backend addresses</summary>
    <div className="mt-2 grid gap-2 md:grid-cols-2">
      <BackendField pkg={def.pkg} which="gradio" label="Gradio engine" />
      <BackendField pkg={def.pkg} which="shim" label="Gradio-free shim" />
    </div>
  </details>
);
