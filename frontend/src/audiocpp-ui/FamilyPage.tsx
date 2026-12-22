import React from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { Template } from "../components/Template";
import { Badge } from "../components/ui/badge";
import { LauncherExtensionsLink } from "../components/LauncherExtensionsLink";
import { errorText, goGetJson } from "../functions/goData";
import { ClaimsProvider, selectClass } from "./kit";
import { loadFamilyUi } from "./registry";
import { useRun } from "./useRun";
import type { FamilyUi, UiModel, UiStatus } from "./types";

const notice = "rounded-md border p-3 text-sm";

export const useUiStatus = () => {
  const [status, setStatus] = React.useState<UiStatus | null>(null);
  const [error, setError] = React.useState("");
  const load = React.useCallback(() => {
    goGetJson<UiStatus>("/api/go-data/audiocpp/status")
      .then((s) => {
        // Go sends null for a model with no named voices.
        setStatus({ ...s, models: (s.models ?? []).map((m) => ({ ...m, voices: m.voices ?? [] })) });
        setError("");
      })
      .catch((e) => setError(errorText(e)));
  }, []);
  React.useEffect(load, [load]);
  return { status, error, load };
};

const Body = ({
  ui,
  family,
  model,
  status,
  reload,
}: {
  ui: FamilyUi;
  family: string;
  model: UiModel;
  status: UiStatus;
  reload: () => void;
}) => {
  const [params, setParams] = useSearchParams();
  const view = ui.views.find((v) => v.id === params.get("view")) ?? ui.views[0];
  const run = useRun({ family, model, status, reload, sample: ui.sample, textNeeded: ui.textNeeded, transcribe: view.kind === "transcribe" });
  const show = (id: string) => {
    const next = new URLSearchParams(params);
    next.set("view", id);
    setParams(next, { replace: true });
  };
  return (
    <>
      {ui.views.length > 1 && (
        <div role="tablist" className="flex flex-wrap gap-1 self-start rounded-lg bg-muted p-1">
          {ui.views.map((v) => (
            <button
              key={v.id}
              role="tab"
              type="button"
              aria-selected={v.id === view.id}
              onClick={() => show(v.id)}
              className={`rounded-md px-3 py-1.5 text-sm font-medium ${
                v.id === view.id ? "bg-background shadow-sm" : "text-muted-foreground"
              }`}
            >
              {v.label}
            </button>
          ))}
        </div>
      )}
      {view.hint && <p className="text-sm text-muted-foreground">{view.hint}</p>}
      <ClaimsProvider key={`${view.id}:${model.id}`}>
        <view.View run={run} />
      </ClaimsProvider>
    </>
  );
};

/** /audiocpp-ui/<family>: the studio of one model family. It is drawn whether or not the model is installed. */
const FamilyPage = () => {
  const { family = "" } = useParams();
  const [params, setParams] = useSearchParams();
  const { status, error, load } = useUiStatus();
  // Kept with its family: right after a move from one studio to another, the old one must not meet the new model.
  const [loaded, setLoaded] = React.useState<{ family: string; ui: FamilyUi | null } | null>(null);
  const [loadError, setLoadError] = React.useState("");
  React.useEffect(() => {
    let live = true;
    setLoadError("");
    loadFamilyUi(family)
      .then((ui) => live && setLoaded({ family, ui }))
      .catch((e) => live && setLoadError(errorText(e)));
    return () => {
      live = false;
    };
  }, [family]);
  const ui = loaded?.family === family ? loaded.ui : undefined;

  const models = status?.models.filter((m) => m.family === family) ?? [];
  const model =
    models.find((m) => m.id === params.get("model")) ?? models.find((m) => m.installed) ?? models[0];

  const pick = (id: string) => {
    const next = new URLSearchParams(params);
    next.set("model", id);
    setParams(next, { replace: true });
  };

  return (
    <Template title={ui?.title ?? "audio.cpp"}>
      <div className="flex w-full max-w-6xl flex-col gap-4 p-4">
        <header className="flex flex-col gap-2">
          <div className="flex gap-3 text-xs text-muted-foreground">
            <Link className="underline" to="/audiocpp-ui">
              audio.cpp studios
            </Link>
            <Link className="underline" to="/audiocpp">
              audio.cpp engine
            </Link>
          </div>
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="flex flex-col gap-1">
              <h1 className="text-2xl font-bold">{ui?.title ?? family}</h1>
              {ui && <p className="max-w-3xl text-sm text-muted-foreground">{ui.tagline}</p>}
            </div>
            {models.length > 1 && model && (
              <select
                aria-label="Variant"
                className={`${selectClass} max-w-xs`}
                value={model.id}
                onChange={(e) => pick(e.target.value)}
              >
                {models.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                    {m.installed ? "" : " (not installed)"}
                  </option>
                ))}
              </select>
            )}
          </div>
          {model && (
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={model.installed ? "default" : "outline"}>
                {model.installed ? "installed" : "not installed"}
              </Badge>
              <Badge variant="secondary">{model.size_mb} MB</Badge>
              <Badge variant="secondary">{model.license}</Badge>
              {!model.verified && <Badge variant="outline">not checked in this app</Badge>}
            </div>
          )}
        </header>
        {error && <div className={`${notice} border-red-300 text-red-600`}>{error}</div>}
        {loadError && <div className={`${notice} border-red-300 text-red-600`}>{loadError}</div>}
        {status && !status.supported && <div className={`${notice} border-amber-300 text-amber-700`}>{status.detail}</div>}
        {status && model?.needs_engine && (
          <div className={`${notice} border-amber-300 text-amber-700`}>
            <strong>This model cannot run yet.</strong> {model.needs_engine}
          </div>
        )}
        {status && model && !model.installed && (
          <div className={notice}>
            {model.name} is not installed, so you can look around but not generate. Install it from the{" "}
            <LauncherExtensionsLink text="launcher's Extensions page" />.
          </div>
        )}
        {ui === null && <div className={notice}>There is no studio for {family}.</div>}
        {status && ui && !model && <div className={notice}>This version of the app has no model of the family {family}.</div>}
        {status && ui && model && (
          <Body key={family} ui={ui} family={family} model={model} status={status} reload={load} />
        )}
      </div>
    </Template>
  );
};

export default FamilyPage;
