import React from "react";
import { Link, useParams } from "react-router-dom";
import { Template } from "../../components/Template";
import { FullscreenFrame } from "../../components/FullscreenFrame";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../components/ui/select";
import { Engine } from "../../zero-gradio/engine";
import { Page, StatusBar, WireLog, unsupportedTypes } from "../../zero-gradio/Renderer";
import {
  Backend,
  ENGINES,
  EngineDef,
  STAGES,
  StageId,
  cleanBase,
  saveBase,
  savedBase,
  stageKey,
} from "../../zero-gradio/registry";
import { BackendState, useBackend } from "../../zero-gradio/useBackend";

const dot = (s: BackendState) =>
  s.kind === "up" ? "bg-green-500" : s.kind === "checking" ? "bg-yellow-400" : "bg-gray-400";
const word = (s: BackendState) => (s.kind === "up" ? "running" : s.kind === "checking" ? "checking" : "not running");

/** The renderer stages (Mirror, Lite): one Engine over a backend, drawn by the registry of components. */
const Rendered = ({ base }: { base: string }) => {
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
    <div className="grid gap-4 md:grid-cols-[1fr_20rem]">
      <Page engine={engine} />
      <aside className="flex flex-col gap-3">
        <StatusBar engine={engine} />
        <details>
          <summary className="cursor-pointer text-sm font-semibold">What the page sends</summary>
          <WireLog engine={engine} />
        </details>
      </aside>
    </div>
  );
};

/** The Custom stage: the generated tab, which only needs the backend's call API. */
const Custom = ({ def, base }: { def: EngineDef; base: string }) => {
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

const Stages = ({ def }: { def: EngineDef }) => {
  const gradioBase = savedBase(def.pkg, "gradio");
  const shimBase = savedBase(def.pkg, "shim");
  const gradio = useBackend(gradioBase);
  const shim = useBackend(shimBase);

  const [stage, setStage] = React.useState<StageId>(() => {
    try {
      const s = localStorage.getItem(stageKey(def.id)) as StageId | null;
      if (s && STAGES.some((x) => x.id === s)) return s;
    } catch {
      // no storage
    }
    return "classic";
  });
  const choose = (s: StageId) => {
    setStage(s);
    try {
      localStorage.setItem(stageKey(def.id), s);
    } catch {
      // the choice lasts for this page only
    }
  };

  // Why a stage cannot be shown right now (undefined: it can).
  const missing = (cfg: BackendState) => (cfg.kind === "up" ? unsupportedTypes(cfg.config) : []);
  const why = (id: StageId): string | undefined => {
    switch (id) {
      case "classic":
        return gradio.kind === "up" ? undefined : "The Gradio engine is not running.";
      case "mirror":
        if (gradio.kind !== "up") return "The Gradio engine is not running.";
        return missing(gradio).length ? `The renderer lacks: ${missing(gradio).join(", ")}.` : undefined;
      case "lite":
        if (shim.kind !== "up") return "The Gradio-free shim is not running.";
        return missing(shim).length ? `The renderer lacks: ${missing(shim).join(", ")}.` : undefined;
      case "custom":
        if (!def.generated) return "No generated tab for this engine yet.";
        return shim.kind === "up" || gradio.kind === "up" ? undefined : "Neither backend is running.";
    }
  };
  // The generated tab prefers the shim (a call there is a few ms, Gradio's queue costs about 100) and falls back to Gradio.
  const customBase = shim.kind === "up" ? shimBase : gradioBase;
  const reason = why(stage);
  const current = STAGES.find((s) => s.id === stage)!;

  return (
    <div className="flex w-full max-w-6xl flex-col gap-3">
      <div className="flex flex-wrap items-end gap-4">
        <div className="flex flex-col gap-1">
          <span className="text-xs text-muted-foreground">Stage</span>
          <Select value={stage} onValueChange={(v) => choose(v as StageId)}>
            <SelectTrigger className="w-72" aria-label="Stage">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {STAGES.map((s) => (
                <SelectItem key={s.id} value={s.id} disabled={!!why(s.id)}>
                  {s.letter} · {s.name} <span className="text-xs text-muted-foreground">— {s.blurb}</span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex flex-col gap-1 text-xs" data-testid="backends">
          <span className="flex items-center gap-2">
            <span className={`inline-block h-2 w-2 rounded-full ${dot(gradio)}`} />
            Gradio engine: {word(gradio)} <code className="text-muted-foreground">{gradioBase}</code>
          </span>
          <span className="flex items-center gap-2">
            <span className={`inline-block h-2 w-2 rounded-full ${dot(shim)}`} />
            Gradio-free shim: {word(shim)} <code className="text-muted-foreground">{shimBase}</code>
          </span>
        </div>
        <Link to="/tools/engines" className="text-xs underline">
          Start or stop engines
        </Link>
      </div>
      <p className="text-sm text-muted-foreground">
        {current.letter} · {current.name}: {current.blurb}.
        {stage === "custom" && !reason ? ` It calls the ${shim.kind === "up" ? "shim" : "Gradio engine"}.` : ""}
      </p>
      {reason && (
        <div className="rounded-md border p-3 text-sm" data-testid="stage-reason">
          {reason} Pick another stage, or start the engine on the Engines page.
        </div>
      )}
      {!reason && stage === "classic" && (
        <FullscreenFrame title={`${def.title} (Gradio)`} src={gradioBase + "/"} padded />
      )}
      {!reason && stage === "mirror" && <Rendered key={gradioBase} base={gradioBase} />}
      {!reason && stage === "lite" && <Rendered key={shimBase} base={shimBase} />}
      {!reason && stage === "custom" && (
        <div className="max-w-xl">
          <Custom def={def} base={customBase} />
        </div>
      )}
      <details className="text-sm">
        <summary className="cursor-pointer text-xs text-muted-foreground">Backend addresses</summary>
        <div className="mt-2 grid gap-2 md:grid-cols-2">
          <BackendField pkg={def.pkg} which="gradio" label="Gradio engine" />
          <BackendField pkg={def.pkg} which="shim" label="Gradio-free shim" />
        </div>
      </details>
    </div>
  );
};

const ZeroGradioEnginePage = () => {
  const id = useParams().engine ?? "";
  const def = ENGINES[id];
  return (
    <Template title={`Zero-Gradio · ${def?.title ?? "?"}`}>
      {def ? (
        <Stages key={def.id} def={def} />
      ) : (
        <div className="p-4">
          No such engine. <Link to="/zero-gradio" className="underline">Zero-Gradio</Link>
        </div>
      )}
    </Template>
  );
};

export default ZeroGradioEnginePage;
