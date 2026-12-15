import React from "react";
import { Link } from "react-router-dom";
import { DownloadIcon, RotateCcwIcon, Trash2Icon } from "lucide-react";
import { Button } from "../ui/button";
import { errorText, goGetJson, goSendJson } from "../../functions/goData";
import { formatBytes } from "../../functions/formatBytes";
import { audioCppModelHref, refreshAudioCppModels } from "../../functions/audioCppModels";
import { onnxEngineHref, refreshOnnxEngines } from "../../functions/onnxEngines";
import {
  installRequest,
  platformViews,
  removeRequest,
  removeRuntimeRequest,
  restoreNote,
  restoreRuntimeRequest,
  runtimeWarning,
  type DiskPlatform,
  type KnownModel,
  type MissingModel,
  type PlatformView,
  type StoredModel,
} from "../../functions/platformStorage";
import { postStream } from "../../functions/streamLines";
import { usePrivileges } from "../../functions/privileges";
import { PrivilegeNotice } from "../PrivilegeNotice";
import { SettingsSectionContext } from "./SettingsForm";

type AudioCppStatus = {
  models?: {
    id: string;
    name: string;
    installed: boolean;
    dir?: string;
    voices?: string[] | null;
    mode?: string;
    license?: string;
  }[];
};
type OnnxModel = {
  package: string;
  name: string;
  installed: boolean;
  dir?: string;
  voices: number;
  precision?: string;
  license?: string;
  /** False while the runtime is missing: the model is then reported not installed, but its files are there. */
  platform_ready?: boolean;
  /** A model installed from the catalog; a pinned one (not user) ships with the app and can be deleted and installed again here. */
  user?: boolean;
};

const plural = (n: number, what: string) => `${n} ${what}${n === 1 ? "" : "s"}`;

const audioCppKnown = (s: AudioCppStatus): KnownModel[] =>
  (s.models ?? []).flatMap((m) =>
    m.dir
      ? [
          {
            dir: m.dir,
            name: m.name,
            href: audioCppModelHref(m.id),
            installed: m.installed,
            facts: [m.voices?.length ? plural(m.voices.length, "voice") : "", m.mode, m.license && `license ${m.license}`]
              .filter(Boolean)
              .join(" · "),
            remove: { platform: "audiocpp" as const, id: m.id },
          },
        ]
      : []
  );

const onnxKnown = (list: OnnxModel[]): KnownModel[] =>
  list.flatMap((m) =>
    m.dir
      ? [
          {
            dir: m.dir,
            name: m.name,
            href: onnxEngineHref(m.package),
            // without the runtime the engine list calls every model not installed; the folder on disk says otherwise
            installed: m.installed || m.platform_ready === false,
            facts: [m.voices > 0 ? plural(m.voices, "voice") : "", m.precision, m.license && `license ${m.license}`]
              .filter(Boolean)
              .join(" · "),
            remove: { platform: "onnx" as const, id: m.package },
            // a pinned model is installed again from this page (the runtime must be installed)
            ...(m.user ? {} : { install: { platform: "onnx" as const, id: m.package } }),
          },
        ]
      : []
  );

const Bar = ({ fraction }: { fraction: number }) => (
  <div className="h-1.5 w-full overflow-hidden rounded-full bg-gray-200 dark:bg-gray-700" role="presentation">
    <div className="h-full rounded-full bg-blue-500" style={{ width: `${Math.max(0, Math.min(1, fraction)) * 100}%` }} />
  </div>
);

/** The platforms and the models they list, asked for again by `reload` (after a delete: the sizes are measured fresh). */
const usePlatforms = () => {
  const [disk, setDisk] = React.useState<DiskPlatform[] | null>(null);
  const [known, setKnown] = React.useState<Record<string, KnownModel[]>>({});
  const [error, setError] = React.useState("");
  const reload = React.useCallback((fresh = false) => {
    const q = fresh ? "?fresh=1" : "";
    goGetJson<{ platforms?: DiskPlatform[] }>(`/api/go-data/disk/platforms${q}`)
      .then((d) => setDisk(d.platforms ?? []))
      .catch((e) => setError(errorText(e)));
    // a platform that does not answer only costs its models their names
    goGetJson<AudioCppStatus>("/api/go-data/audiocpp/status")
      .then((s) => setKnown((k) => ({ ...k, audiocpp: audioCppKnown(s) })))
      .catch(() => undefined);
    goGetJson<OnnxModel[]>("/api/go-data/onnx/engines")
      .then((l) => setKnown((k) => ({ ...k, onnx: onnxKnown(l) })))
      .catch(() => undefined);
  }, []);
  React.useEffect(() => reload(), [reload]);
  return { disk, known, error, setError, reload };
};

/** One line of what the platform keeps besides models: its runtime (by name) and the other parts. */
const Parts = ({ v }: { v: PlatformView }) => {
  const items = [...(v.runtime ? [`runtime ${v.runtime.name} ${formatBytes(v.runtime.bytes)}`] : []), ...v.others.map((p) => `${p.name} ${formatBytes(p.bytes)}`)];
  return items.length > 0 ? <p className="text-xs text-muted-foreground">{items.join(" · ")}</p> : null;
};

/** How many programs are listed before the rest is folded: the generating one, and a few more. */
const SHOWN_PROGRAMS = 4;

/**
 * The runtime itself: its name and version, its size on disk, and the programs it is made of (audiocpp_server.exe,
 * sherpa-onnx-offline-tts.exe ...), the one that generates first. It is installed and removed through the Extensions
 * pages, so there is no button here.
 */
const RuntimeBlock = ({
  v,
  busy,
  onRemove,
  restore,
}: {
  v: PlatformView;
  busy: boolean;
  onRemove: () => void;
  /** The restore in progress or just done: its lines, and the button that starts it. */
  restore: { lines: string[]; running: boolean; failed: boolean; start: () => void; allowed: boolean };
}) => {
  const r = v.runtime;
  if (!r) {
    if (!v.runtimeMissing) return null;
    return (
      <section className="flex flex-col gap-2 rounded-md border border-amber-300 p-3 text-sm" aria-label="Runtime">
        <div className="flex items-center justify-between gap-3">
          <h4 className="font-medium">Runtime · not installed</h4>
          {v.restore && (
            <Button
              type="button"
              size="sm"
              className="h-7 gap-1 px-2 text-xs"
              disabled={restore.running || !restore.allowed}
              title={restore.allowed ? "" : "Restoring is done on the control port"}
              onClick={restore.start}
            >
              <RotateCcwIcon className="h-3.5 w-3.5" />
              {restore.running ? "Restoring…" : "Restore runtime"}
            </Button>
          )}
        </div>
        <p className="text-xs text-muted-foreground">
          Nothing can generate speech with {v.title} until the runtime is installed again
          {v.restore ? "." : ", through the Extensions pages."} The installed models below stay on disk.
        </p>
        {v.restore && <p className="text-xs text-muted-foreground">Was: {restoreNote(v)}</p>}
        {restore.lines.length > 0 && (
          <pre
            className={`max-h-28 overflow-auto whitespace-pre-wrap rounded bg-muted p-2 text-xs ${restore.failed ? "text-red-600" : ""}`}
            aria-live="polite"
          >
            {restore.lines.slice(-8).join("\n")}
          </pre>
        )}
      </section>
    );
  }
  const shown = r.programs.slice(0, SHOWN_PROGRAMS);
  const rest = r.programs.slice(SHOWN_PROGRAMS);
  const row = (p: { path: string; bytes: number; main: boolean }) => (
    <li key={p.path} className="flex items-baseline justify-between gap-3 text-xs">
      <span className="min-w-0 truncate" title={p.path}>
        <code>{p.path}</code>
        {p.main && <span className="text-muted-foreground"> · generates speech</span>}
      </span>
      <span className="shrink-0 tabular-nums text-muted-foreground">{formatBytes(p.bytes)}</span>
    </li>
  );
  return (
    <section className="flex flex-col gap-1.5 rounded-md border p-3" aria-label="Runtime">
      <div className="flex items-baseline justify-between gap-3">
        <h4 className="text-sm font-medium">
          Runtime <span className="font-normal text-muted-foreground">· {r.name}</span>
        </h4>
        <span className="flex shrink-0 items-center gap-2">
          <span className="text-sm tabular-nums">{formatBytes(r.bytes)}</span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-7 gap-1 px-2 text-xs text-red-700 hover:text-red-700 dark:text-red-400"
            disabled={busy}
            onClick={onRemove}
            aria-label={`Delete the ${v.title} runtime`}
          >
            <Trash2Icon className="h-3.5 w-3.5" />
            {busy ? "Deleting…" : "Delete runtime"}
          </Button>
        </span>
      </div>
      {r.programs.length > 0 && <ul className="flex flex-col gap-0.5">{shown.map(row)}</ul>}
      {rest.length > 0 && (
        <details className="text-xs">
          <summary className="cursor-pointer text-muted-foreground">{plural(rest.length, "more program")}</summary>
          <ul className="mt-1 flex flex-col gap-0.5">{rest.map(row)}</ul>
        </details>
      )}
      <p className="text-xs text-muted-foreground">
        Installed through the Extensions pages. Deleting it keeps the models; they work again once it is installed again.
      </p>
    </section>
  );
};

/**
 * The installed models of one platform with their size on disk, a delete button each (the pinned ONNX model says where
 * it is removed), and the folders the platform does not list.
 */
const ModelList = ({
  v,
  largest,
  busy,
  onRemove,
  onInstall,
  installAllowed,
}: {
  v: PlatformView;
  largest: number;
  busy: string;
  onRemove: (m: StoredModel) => void;
  onInstall: (m: MissingModel) => void;
  /** False on the page where installing is not possible (the control port); the button says so. */
  installAllowed: boolean;
}) => (
  <>
    <h4 className="text-sm font-medium">
      Models <span className="font-normal text-muted-foreground">· {plural(v.models.length, "installed model")}</span>
    </h4>
    {v.models.length > 0 && (
      <ul className="flex flex-col gap-2">
        {v.models.map((m) => (
          <li key={m.dir} className="flex flex-col gap-0.5">
            <div className="flex items-center justify-between gap-3 text-sm">
              <span className="min-w-0 truncate" title={m.name}>
                {m.href ? (
                  <Link className="underline-offset-2 hover:underline" to={m.href}>
                    {m.name}
                  </Link>
                ) : (
                  m.name
                )}
              </span>
              <span className="flex shrink-0 items-center gap-2">
                <span className="tabular-nums">{formatBytes(m.bytes)}</span>
                {m.remove && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-7 gap-1 px-2 text-xs"
                    disabled={!!busy}
                    onClick={() => onRemove(m)}
                    aria-label={`Delete ${m.name}`}
                  >
                    <Trash2Icon className="h-3.5 w-3.5" />
                    {busy === m.dir ? "Deleting…" : "Delete"}
                  </Button>
                )}
              </span>
            </div>
            <Bar fraction={m.bytes / largest} />
            {m.facts && <span className="text-xs text-muted-foreground">{m.facts}</span>}
            {m.note && <span className="text-xs text-muted-foreground">{m.note}</span>}
          </li>
        ))}
      </ul>
    )}
    {v.missing.length > 0 && (
      <>
        <h4 className="text-sm font-medium">
          Not installed <span className="font-normal text-muted-foreground">· {plural(v.missing.length, "model")}</span>
        </h4>
        <ul className="flex flex-col gap-2">
          {v.missing.map((m) => {
            const blocked = v.runtimeMissing ? "Install the runtime first" : !installAllowed ? "Installing is done on the control port" : "";
            return (
              <li key={m.dir} className="flex flex-col gap-0.5">
                <div className="flex items-center justify-between gap-3 text-sm">
                  <span className="min-w-0 truncate" title={m.name}>
                    {m.href ? (
                      <Link className="underline-offset-2 hover:underline" to={m.href}>
                        {m.name}
                      </Link>
                    ) : (
                      m.name
                    )}
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-7 gap-1 px-2 text-xs"
                    disabled={!!busy || !!blocked}
                    title={blocked}
                    onClick={() => onInstall(m)}
                    aria-label={`Install ${m.name}`}
                  >
                    <DownloadIcon className="h-3.5 w-3.5" />
                    {busy === m.dir ? "Installing…" : "Install"}
                  </Button>
                </div>
                {m.facts && <span className="text-xs text-muted-foreground">{m.facts}</span>}
              </li>
            );
          })}
        </ul>
      </>
    )}
    {v.unlisted.length > 0 && (
      <p className="text-xs text-muted-foreground" title="Folders under models/ that the platform does not list as installed">
        Other model folders: {v.unlisted.map((u) => `${u.dir} ${formatBytes(u.bytes)}`).join(" · ")}
      </p>
    )}
    {v.models.length === 0 && v.missing.length === 0 && v.unlisted.length === 0 && (
      <p className="text-xs text-muted-foreground">No model is installed.</p>
    )}
  </>
);

/**
 * Settings > Storage > audio.cpp / ONNX: what one native platform keeps under platforms/, model by model, with the
 * size on disk and a delete button for each installed model. A delete asks first, removes the model's files (the app
 * stops what runs it), and measures again. Models are installed through the Extensions pages.
 */
export const PlatformModels = ({ platform }: { platform: string }) => {
  const { disk, known, error, setError, reload } = usePlatforms();
  const [busy, setBusy] = React.useState("");
  const v = disk ? platformViews(disk, known).find((x) => x.id === platform) : undefined;
  const largest = Math.max(1, ...(v?.models.map((m) => m.bytes) ?? []));

  const remove = async (m: StoredModel) => {
    if (!m.remove) return;
    const again = m.install ? "Install it again from this list to use it later (the runtime stays)." : "Install it again from the Extensions pages to use it later.";
    if (!window.confirm(`Delete ${m.name}?\n\nThis removes its files (${formatBytes(m.bytes)}) from this computer and cannot be undone. ${again}`)) return;
    setBusy(m.dir);
    setError("");
    try {
      const req = removeRequest(m.remove);
      await goSendJson("POST", req.path, req.body);
      // the sidebar and the pages ask for their lists again; the sizes are measured fresh
      refreshAudioCppModels();
      refreshOnnxEngines();
      reload(true);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy("");
    }
  };

  const privileges = usePrivileges();
  const installAllowed = privileges === null || privileges.allowed;
  const [installLines, setInstallLines] = React.useState<string[]>([]);
  const [installFailed, setInstallFailed] = React.useState(false);
  // A pinned model is downloaded again from its archive; the progress lines stay under the list until the next install.
  const install = async (m: MissingModel) => {
    setBusy(m.dir);
    setInstallFailed(false);
    setInstallLines([]);
    setError("");
    let ok = false;
    try {
      const req = installRequest(m.install);
      ok = await postStream(req.path, req.body, (l) => setInstallLines((cur) => [...cur, l]));
    } catch (e) {
      setInstallLines((cur) => [...cur, errorText(e)]);
    }
    setInstallFailed(!ok);
    setBusy("");
    refreshAudioCppModels();
    refreshOnnxEngines();
    reload(true);
  };

  const [restoreLines, setRestoreLines] = React.useState<string[]>([]);
  const [restoring, setRestoring] = React.useState(false);
  const [restoreFailed, setRestoreFailed] = React.useState(false);
  // Restore installs a program again: the one thing here that the control port only does. Leaving the page
  // (the window closes) cancels the download, which can be started again.
  const restoreRuntime = async () => {
    const req = restoreRuntimeRequest(platform);
    if (!req) return;
    setRestoring(true);
    setRestoreFailed(false);
    setRestoreLines([]);
    setError("");
    let ok = false;
    try {
      ok = await postStream(req.path, req.body, (l) => setRestoreLines((cur) => [...cur, l]));
    } catch (e) {
      setRestoreLines((cur) => [...cur, errorText(e)]);
    }
    setRestoreFailed(!ok);
    setRestoring(false);
    refreshAudioCppModels();
    refreshOnnxEngines();
    reload(true);
  };

  const removeRuntime = async () => {
    const req = removeRuntimeRequest(platform);
    if (!v || !req || !window.confirm(runtimeWarning(v))) return;
    setBusy("runtime");
    setError("");
    try {
      await goSendJson("POST", req.path, req.body);
      refreshAudioCppModels();
      refreshOnnxEngines();
      reload(true);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy("");
    }
  };

  return (
    <div className="flex flex-col gap-3">
      {v && (
        <>
          <div className="flex flex-col gap-1">
            <div className="flex items-baseline justify-between gap-3">
              <h3 className="text-base font-semibold">{v.title}</h3>
              <span className="shrink-0 text-sm tabular-nums">
                {v.partial ? "at least " : ""}
                {formatBytes(v.bytes)}
              </span>
            </div>
            {v.others.length > 0 && (
              <p className="text-xs text-muted-foreground">{v.others.map((p) => `${p.name} ${formatBytes(p.bytes)}`).join(" · ")}</p>
            )}
            <p className="text-sm text-muted-foreground">
              The runtime and the installed models, and what they take on disk. Models are installed through the Extensions pages.{" "}
              {v.href && (
                <Link className="underline underline-offset-2" to={v.href}>
                  Open {v.title}
                </Link>
              )}
            </p>
          </div>
          <PrivilegeNotice
            privileges={v.missing.length > 0 || (v.runtimeMissing && v.restore) ? privileges : null}
            what={v.missing.length > 0 ? "Installing a model" : "Restoring the runtime"}
          />
          <RuntimeBlock
            v={v}
            busy={busy === "runtime"}
            onRemove={removeRuntime}
            restore={{
              lines: restoreLines,
              running: restoring,
              failed: restoreFailed,
              start: restoreRuntime,
              allowed: privileges === null || privileges.allowed,
            }}
          />
          <ModelList v={v} largest={largest} busy={busy} onRemove={remove} onInstall={install} installAllowed={installAllowed} />
          {installLines.length > 0 && (
            <pre
              className={`max-h-28 overflow-auto whitespace-pre-wrap rounded bg-muted p-2 text-xs ${installFailed ? "text-red-600" : ""}`}
              aria-live="polite"
            >
              {installLines.slice(-8).join("\n")}
            </pre>
          )}
        </>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
      {!disk && !error && <p className="text-sm text-muted-foreground">Counting what the platform keeps…</p>}
      {disk && !v && <p className="text-sm text-muted-foreground">This platform is not installed.</p>}
    </div>
  );
};

/**
 * Settings > Storage, Platforms: every platform under platforms/ with its size and parts; audio.cpp and ONNX
 * (which have models) open their own subsection.
 */
export const PlatformOverview = () => {
  const { disk, known, error } = usePlatforms();
  const { goTo } = React.useContext(SettingsSectionContext);
  const views = disk ? platformViews(disk, known) : [];
  return (
    <section className="flex flex-col gap-3" aria-label="Platforms">
      <div className="flex flex-col gap-1">
        <h3 className="text-base font-semibold">Platforms</h3>
        <p className="text-sm text-muted-foreground">
          What the native platforms keep under <code>platforms/</code>: their runtime and models.
        </p>
      </div>
      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
      {!disk && !error && <p className="text-sm text-muted-foreground">Counting what the platforms keep…</p>}
      {disk && disk.length === 0 && <p className="text-sm text-muted-foreground">No platform is installed.</p>}
      <ul className="flex flex-col gap-2">
        {views.map((v) => (
          <li key={v.id} className="flex flex-col gap-0.5">
            <div className="flex items-baseline justify-between gap-3 text-sm">
              {known[v.id] ? (
                <button
                  type="button"
                  className="font-medium underline-offset-2 hover:underline"
                  onClick={() => goTo(v.id)}
                >
                  {v.title}
                  <span className="font-normal text-muted-foreground"> · {plural(v.models.length, "model")}</span>
                </button>
              ) : (
                <span className="font-medium">{v.title}</span>
              )}
              <span className="shrink-0 tabular-nums">
                {v.partial ? "at least " : ""}
                {formatBytes(v.bytes)}
              </span>
            </div>
            <Parts v={v} />
          </li>
        ))}
      </ul>
    </section>
  );
};
