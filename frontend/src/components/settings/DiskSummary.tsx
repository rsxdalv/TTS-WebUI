import React from "react";
import { errorText, goGetJson } from "../../functions/goData";
import { formatBytes } from "../../functions/formatBytes";

type Space = { path: string; free: number; total: number; known: boolean };
type Folder = { name: string; path: string; bytes: number; partial?: boolean; inside?: string };
type Usage = { folders: Folder[]; bytes: number; partial?: boolean };

const Bar = ({ fraction, label }: { fraction: number; label: string }) => (
  <div role="img" aria-label={label} className="h-1.5 w-full overflow-hidden rounded-full bg-gray-200 dark:bg-gray-700">
    <div className="h-full rounded-full bg-blue-500" style={{ width: `${Math.max(0, Math.min(1, fraction)) * 100}%` }} />
  </div>
);

const atLeast = (partial?: boolean) => (partial ? "at least " : "");

/**
 * How full the disk is (instant) and what the app's own folders take (a short walk, asked for beside the free
 * space, so the free space does not wait for it).
 */
export const DiskSummary = () => {
  const [space, setSpace] = React.useState<Space | null>(null);
  const [usage, setUsage] = React.useState<Usage | null>(null);
  const [error, setError] = React.useState("");

  React.useEffect(() => {
    let live = true;
    goGetJson<Space>("/api/go-data/disk")
      .then((s) => live && setSpace(s))
      .catch((e) => live && setError(errorText(e)));
    goGetJson<Usage>("/api/go-data/disk/usage")
      .then((u) => live && setUsage(u))
      .catch((e) => live && setError(errorText(e)));
    return () => {
      live = false;
    };
  }, []);

  const largest = Math.max(1, ...(usage?.folders ?? []).map((f) => f.bytes));

  return (
    <section className="flex flex-col gap-3" aria-label="Disk space">
      <h3 className="text-base font-semibold">Disk</h3>
      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
      {space?.known && (
        <div className="flex flex-col gap-1.5">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
            <span>
              <strong>{formatBytes(space.free)}</strong> free of {formatBytes(space.total)}
            </span>
            <span className="min-w-0 truncate text-xs text-muted-foreground" title={space.path}>
              the disk of {space.path}
            </span>
          </div>
          <Bar fraction={(space.total - space.free) / space.total} label={`${formatBytes(space.total - space.free)} used`} />
        </div>
      )}
      {usage ? (
        <div className="flex flex-col gap-2">
          <p className="text-sm">
            This app uses{" "}
            <strong>
              {atLeast(usage.partial)}
              {formatBytes(usage.bytes)}
            </strong>
            {usage.partial && <span className="text-muted-foreground"> (the count stopped early: a folder is large)</span>}
          </p>
          <ul className="flex flex-col gap-1.5">
            {usage.folders.map((f) => (
              <li key={f.path} className="flex flex-col gap-0.5">
                <div className="flex items-baseline justify-between gap-3 text-sm">
                  <span className="min-w-0 truncate" title={f.path}>
                    {f.name}
                    {f.inside && <span className="text-xs text-muted-foreground"> · inside {f.inside}</span>}
                  </span>
                  <span className="shrink-0 tabular-nums">
                    {atLeast(f.partial)}
                    {formatBytes(f.bytes)}
                  </span>
                </div>
                <Bar fraction={f.bytes / largest} label={`${f.name}: ${formatBytes(f.bytes)}`} />
              </li>
            ))}
          </ul>
        </div>
      ) : (
        !error && <p className="text-sm text-muted-foreground">Counting what the app uses…</p>
      )}
    </section>
  );
};
