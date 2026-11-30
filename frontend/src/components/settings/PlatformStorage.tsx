import React from "react";
import { Link } from "react-router-dom";
import { Trash2Icon } from "lucide-react";
import { Button } from "../ui/button";
import { errorText, goGetJson, goSendJson } from "../../functions/goData";
import { formatBytes } from "../../functions/formatBytes";
import { audioCppModelHref, refreshAudioCppModels } from "../../functions/audioCppModels";
import { onnxEngineHref, refreshOnnxEngines } from "../../functions/onnxEngines";
import {
  platformViews,
  removeRequest,
  type DiskPlatform,
  type KnownModel,
  type PlatformView,
  type StoredModel,
} from "../../functions/platformStorage";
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
  /** A model installed from the catalog can be deleted here; the pinned one is removed on the Extensions page. */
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
            installed: m.installed,
            facts: [m.voices > 0 ? plural(m.voices, "voice") : "", m.precision, m.license && `license ${m.license}`]
              .filter(Boolean)
              .join(" · "),
            ...(m.user
              ? { remove: { platform: "onnx" as const, id: m.package } }
              : { note: "Pinned model: remove it on the Extensions page." }),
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

const Parts = ({ v }: { v: PlatformView }) =>
  v.parts.length > 0 ? (
    <p className="text-xs text-muted-foreground">{v.parts.map((p) => `${p.name} ${formatBytes(p.bytes)}`).join(" · ")}</p>
  ) : null;

/**
 * The installed models of one platform with their size on disk, a delete button each (the pinned ONNX model says where
 * it is removed), and the folders the platform does not list.
 */
const ModelList = ({
  v,
  largest,
  busy,
  onRemove,
}: {
  v: PlatformView;
  largest: number;
  busy: string;
  onRemove: (m: StoredModel) => void;
}) => (
  <>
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
    {v.unlisted.length > 0 && (
      <p className="text-xs text-muted-foreground" title="Folders under models/ that the platform does not list as installed">
        Other model folders: {v.unlisted.map((u) => `${u.dir} ${formatBytes(u.bytes)}`).join(" · ")}
      </p>
    )}
    {v.models.length === 0 && v.unlisted.length === 0 && <p className="text-xs text-muted-foreground">No model is installed.</p>}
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
    if (!window.confirm(`Delete ${m.name}?\n\nThis removes its files (${formatBytes(m.bytes)}) from this computer and cannot be undone. Install it again from the Extensions pages to use it later.`)) return;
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
            <Parts v={v} />
            <p className="text-sm text-muted-foreground">
              The installed models and what they take on disk. Models are installed through the Extensions pages.{" "}
              {v.href && (
                <Link className="underline underline-offset-2" to={v.href}>
                  Open {v.title}
                </Link>
              )}
            </p>
          </div>
          <ModelList v={v} largest={largest} busy={busy} onRemove={remove} />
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
