import React from "react";
import { Link } from "react-router-dom";
import { Button } from "./ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "./ui/card";
import { goGetJson, errorText } from "../functions/goData";
import { formatBytes } from "../functions/formatBytes";
import {
  DEFAULT_MODELS_PATH,
  defaultModelsLink,
  pendingModels,
  splitEngines,
  totalSize,
  type DefaultEngine,
  type DefaultModel,
} from "../functions/defaultModels";

const STATE_TEXT: Record<DefaultModel["state"], string> = {
  downloaded: "Downloaded",
  partial: "Incomplete",
  missing: "Not downloaded",
};

const list = (signal?: AbortSignal) => goGetJson<{ engines: DefaultEngine[] }>(DEFAULT_MODELS_PATH, signal).then((a) => a.engines);

/**
 * The Model Downloader's list of what each engine would fetch on first use. `busy` is a running download; `onDownload`
 * starts one (all of an engine's pending models, or the named ones). `version` changes when one has ended.
 */
export const DefaultModelsCard = ({
  focus,
  busy,
  version,
  onDownload,
}: {
  focus: string;
  busy: boolean;
  version: number;
  onDownload: (pkg: string, models?: number[]) => void;
}) => {
  const [engines, setEngines] = React.useState<DefaultEngine[] | null>(null);
  const [installed, setInstalled] = React.useState<Record<string, { installed: boolean }> | null | undefined>(undefined);
  const [error, setError] = React.useState("");
  const [showOthers, setShowOthers] = React.useState(false);
  const focused = React.useRef<HTMLLIElement>(null);

  React.useEffect(() => {
    const ctl = new AbortController();
    list(ctl.signal).then(setEngines, (e) => !ctl.signal.aborted && setError(errorText(e)));
    return () => ctl.abort();
  }, [version]);
  React.useEffect(() => {
    goGetJson<Record<string, { installed: boolean }>>("/api/go-data/extensions/interface/state").then(setInstalled, () => setInstalled(null));
  }, []);

  const ready = engines !== null && installed !== undefined;
  React.useEffect(() => {
    if (ready) focused.current?.scrollIntoView({ block: "nearest" });
  }, [ready, focus]);

  const { shown, others } = ready ? splitEngines(engines, installed, focus) : { shown: [], others: [] };

  const row = (e: DefaultEngine) => {
    const pending = pendingModels(e);
    return (
      <li
        key={e.package_name}
        ref={e.package_name === focus ? focused : undefined}
        className={`flex flex-col gap-1.5 rounded-md border p-3 ${e.package_name === focus ? "border-primary" : ""}`}
      >
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-medium">{e.name}</span>
          {pending.length > 0 ? (
            <Button size="sm" className="ml-auto" disabled={busy} onClick={() => onDownload(e.package_name)} aria-label={`Download the default models of ${e.name}`}>
              {pending.some((m) => m.state === "partial") ? "Finish download" : `Download ${formatBytes(totalSize(pending))}`}
            </Button>
          ) : (
            <span className="ml-auto text-sm text-green-700 dark:text-green-400">Ready</span>
          )}
        </div>
        <ul className="flex flex-col gap-1">
          {e.models.map((m, i) => (
            <li key={i} className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground" title={`Goes to: ${m.where}`}>
              <a className="underline" href={`https://huggingface.co/${m.repo}`} target="_blank" rel="noreferrer">
                {m.repo}
              </a>
              {m.label && <span>{m.label}</span>}
              <span>{formatBytes(m.size)}</span>
              <span className="ml-auto">
                {m.optional ? "Optional · " : ""}
                {STATE_TEXT[m.state]}
              </span>
              {m.optional && m.state !== "downloaded" && (
                <Button
                  size="sm"
                  variant="outline"
                  className="h-6 px-2 text-xs"
                  disabled={busy}
                  onClick={() => onDownload(e.package_name, [i])}
                  aria-label={`Download ${m.label ?? m.repo} for ${e.name}`}
                >
                  Download
                </Button>
              )}
            </li>
          ))}
        </ul>
        {e.note && <p className="text-xs text-muted-foreground">{e.note}</p>}
      </li>
    );
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Default models</CardTitle>
        <CardDescription>
          What an engine downloads by itself the first time you use it. You can get it here beforehand. Engines and models that are not listed still download on
          first use.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {error && <p className="text-sm text-red-600">The list could not be read: {error}</p>}
        {!error && !ready && <p className="text-sm text-muted-foreground">Loading…</p>}
        {ready && shown.length === 0 && <p className="text-sm text-muted-foreground">No installed engine has a list of default models.</p>}
        {shown.length > 0 && <ul className="flex flex-col gap-2">{shown.map(row)}</ul>}
        {others.length > 0 && (
          <>
            <Button variant="ghost" size="sm" className="self-start" aria-expanded={showOthers} onClick={() => setShowOthers((v) => !v)}>
              {showOthers ? "Hide" : "Show"} engines that are not installed ({others.length})
            </Button>
            {showOthers && <ul className="flex flex-col gap-2">{others.map(row)}</ul>}
          </>
        )}
      </CardContent>
    </Card>
  );
};

/** On an installed engine's page: its default models are not here yet. Nothing while that is unknown. */
export const DefaultModelsHint = ({ pkg, refresh }: { pkg: string; refresh?: unknown }) => {
  const [size, setSize] = React.useState(0);
  React.useEffect(() => {
    const ctl = new AbortController();
    setSize(0);
    list(ctl.signal).then(
      (engines) => {
        const engine = engines.find((e) => e.package_name === pkg);
        setSize(engine ? totalSize(pendingModels(engine)) : 0);
      },
      () => {}
    );
    return () => ctl.abort();
  }, [pkg, refresh]);
  if (!size) return null;
  return (
    <p className="rounded-md border px-3 py-2 text-sm text-muted-foreground" data-testid="default-models-hint">
      The default models ({formatBytes(size)}) are not downloaded yet; they are fetched on first use.{" "}
      <Link className="underline" to={defaultModelsLink(pkg)}>
        Download them now
      </Link>
    </p>
  );
};
