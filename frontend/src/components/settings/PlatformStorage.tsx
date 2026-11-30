import React from "react";
import { Link } from "react-router-dom";
import { errorText, goGetJson } from "../../functions/goData";
import { formatBytes } from "../../functions/formatBytes";
import { audioCppModelHref } from "../../functions/audioCppModels";
import { onnxEngineHref } from "../../functions/onnxEngines";
import { platformViews, type DiskPlatform, type KnownModel } from "../../functions/platformStorage";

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
          },
        ]
      : []
  );

const Bar = ({ fraction }: { fraction: number }) => (
  <div className="h-1.5 w-full overflow-hidden rounded-full bg-gray-200 dark:bg-gray-700" role="presentation">
    <div className="h-full rounded-full bg-blue-500" style={{ width: `${Math.max(0, Math.min(1, fraction)) * 100}%` }} />
  </div>
);

/**
 * What the native platforms keep under platforms/ (audio.cpp, ONNX, ...): each platform's size, its own parts (runtime,
 * binaries) and the installed models with their size on disk, linked to the page where they run. The sizes are
 * measured by the app (a short walk); which model a folder is comes from the platform's own list.
 */
export const PlatformStorage = () => {
  const [disk, setDisk] = React.useState<DiskPlatform[] | null>(null);
  const [known, setKnown] = React.useState<Record<string, KnownModel[]>>({});
  const [error, setError] = React.useState("");

  React.useEffect(() => {
    let live = true;
    goGetJson<{ platforms?: DiskPlatform[] }>("/api/go-data/disk/platforms")
      .then((d) => live && setDisk(d.platforms ?? []))
      .catch((e) => live && setError(errorText(e)));
    // a platform that does not answer only costs its models their names
    goGetJson<AudioCppStatus>("/api/go-data/audiocpp/status")
      .then((s) => live && setKnown((k) => ({ ...k, audiocpp: audioCppKnown(s) })))
      .catch(() => undefined);
    goGetJson<OnnxModel[]>("/api/go-data/onnx/engines")
      .then((l) => live && setKnown((k) => ({ ...k, onnx: onnxKnown(l) })))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);

  const views = disk ? platformViews(disk, known) : [];
  const largest = Math.max(1, ...views.flatMap((v) => v.models.map((m) => m.bytes)));

  return (
    <div className="flex flex-col gap-4">
      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
      {!disk && !error && <p className="text-sm text-muted-foreground">Counting what the platforms keep…</p>}
      {disk && disk.length === 0 && <p className="text-sm text-muted-foreground">No platform is installed.</p>}
      {views.map((v) => (
        <section key={v.id} className="flex flex-col gap-2" aria-label={v.title}>
          <div className="flex items-baseline justify-between gap-3">
            <h4 className="font-medium">
              {v.href ? (
                <Link className="underline-offset-2 hover:underline" to={v.href}>
                  {v.title}
                </Link>
              ) : (
                v.title
              )}
            </h4>
            <span className="shrink-0 text-sm tabular-nums">
              {v.partial ? "at least " : ""}
              {formatBytes(v.bytes)}
            </span>
          </div>
          {v.parts.length > 0 && (
            <p className="text-xs text-muted-foreground">
              {v.parts.map((p) => `${p.name} ${formatBytes(p.bytes)}`).join(" · ")}
            </p>
          )}
          {v.models.length > 0 && (
            <ul className="flex flex-col gap-1.5 pl-3">
              {v.models.map((m) => (
                <li key={m.dir} className="flex flex-col gap-0.5">
                  <div className="flex items-baseline justify-between gap-3 text-sm">
                    <span className="min-w-0 truncate" title={m.name}>
                      {m.href ? (
                        <Link className="underline-offset-2 hover:underline" to={m.href}>
                          {m.name}
                        </Link>
                      ) : (
                        m.name
                      )}
                    </span>
                    <span className="shrink-0 tabular-nums">{formatBytes(m.bytes)}</span>
                  </div>
                  <Bar fraction={m.bytes / largest} />
                  {m.facts && <span className="text-xs text-muted-foreground">{m.facts}</span>}
                </li>
              ))}
            </ul>
          )}
          {v.unlisted.length > 0 && (
            <p
              className="pl-3 text-xs text-muted-foreground"
              title="Folders under models/ that the platform does not list as installed"
            >
              Other model folders: {v.unlisted.map((u) => `${u.dir} ${formatBytes(u.bytes)}`).join(" · ")}
            </p>
          )}
          {known[v.id] && v.models.length === 0 && v.unlisted.length === 0 && (
            <p className="pl-3 text-xs text-muted-foreground">No model is installed.</p>
          )}
        </section>
      ))}
    </div>
  );
};
