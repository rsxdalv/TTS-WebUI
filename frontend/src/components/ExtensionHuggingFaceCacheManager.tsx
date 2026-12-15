import React from "react";
import { ExternalLinkIcon, RefreshCwIcon, Trash2Icon } from "lucide-react";
import { Button } from "./ui/button";
import { errorText, goGetJson, goSendJson } from "../functions/goData";
import { formatBytes } from "../functions/formatBytes";

/** One cached revision, as the Go scan lists it (core/internal/hfcache/rows.go). */
type CacheRow = {
  repo_id: string;
  repo_type: string;
  commit_hash: string;
  revision_size_on_disk: number;
  refs: string;
  last_accessed: number;
  last_accessed_str: string;
  last_modified_str: string;
};

type HuggingFaceCache = {
  rows: CacheRow[];
  warnings?: string[];
  cache_dir?: string;
  exists?: boolean;
  size_on_disk_str?: string;
};

type DeleteAnswer = {
  deleted: unknown[];
  not_found: unknown[];
  errors: string[];
};

type SortKey = "name" | "size" | "used";

const SORTS: { id: SortKey; label: string }[] = [
  { id: "name", label: "Name" },
  { id: "size", label: "Size" },
  { id: "used", label: "Last used" },
];

const Bar = ({ fraction }: { fraction: number }) => (
  <div
    className="h-1.5 w-full overflow-hidden rounded-full bg-gray-200 dark:bg-gray-700"
    role="presentation"
  >
    <div
      className="h-full rounded-full bg-blue-500"
      style={{ width: `${Math.max(0, Math.min(1, fraction)) * 100}%` }}
    />
  </div>
);

/** Descending for size and last use (the biggest, the latest first); ascending for the name. */
const compareRows = (sort: SortKey, a: CacheRow, b: CacheRow) => {
  if (sort === "name")
    return (
      a.repo_id.localeCompare(b.repo_id) ||
      a.commit_hash.localeCompare(b.commit_hash)
    );
  if (sort === "size") return b.revision_size_on_disk - a.revision_size_on_disk;
  return b.last_accessed - a.last_accessed;
};

/**
 * The revisions in the Hugging Face cache, one row each, with the size on disk and a delete button. Same layout as the
 * platform models under Settings > Storage. Files that another revision still uses stay until the last one is deleted.
 */
export const ExtensionHuggingFaceCacheManager = () => {
  const [cache, setCache] = React.useState<HuggingFaceCache>({ rows: [] });
  const [loading, setLoading] = React.useState(false);
  const [sort, setSort] = React.useState<SortKey>("size");
  const [busy, setBusy] = React.useState("");
  const [error, setError] = React.useState("");

  // The Go core scans the cache itself (no Gradio host needed).
  const fetchCache = React.useCallback(async () => {
    setLoading(true);
    try {
      setCache(await goGetJson<HuggingFaceCache>("/api/go-data/hf-cache/scan"));
    } catch (e) {
      setError(errorText(e));
    }
    setLoading(false);
  }, []);

  React.useEffect(() => {
    fetchCache();
  }, [fetchCache]);

  const rows = React.useMemo(
    () => [...cache.rows].sort((a, b) => compareRows(sort, a, b)),
    [cache.rows, sort],
  );
  const largest = Math.max(
    1,
    ...cache.rows.map((r) => r.revision_size_on_disk),
  );

  const deleteRevision = async (row: CacheRow) => {
    const label = `${row.repo_id} (${row.commit_hash.slice(0, 8)})`;
    if (
      !window.confirm(
        `Delete ${label}?\n\nThis removes the files it uses (${formatBytes(row.revision_size_on_disk)}) from this computer unless another cached revision still uses them. It cannot be undone.`,
      )
    )
      return;
    setBusy(row.commit_hash);
    setError("");
    try {
      const answer = await goSendJson<DeleteAnswer>(
        "POST",
        "/api/go-data/hf-cache/delete",
        {
          revisions: [
            {
              commit_hash: row.commit_hash,
              repo_id: row.repo_id,
              repo_type: row.repo_type,
            },
          ],
        },
      );
      if (answer.errors?.length) setError(answer.errors.join("\n"));
    } catch (e) {
      setError(errorText(e));
    }
    setBusy("");
    fetchCache();
  };

  return (
    <section
      className="flex w-full flex-col gap-2"
      aria-label="Hugging Face cache"
    >
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="text-base font-semibold">
          Hugging Face cache
          {cache.size_on_disk_str && (
            <span className="ml-2 text-sm font-normal tabular-nums">
              {cache.size_on_disk_str}
            </span>
          )}
        </h3>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-7 gap-1 px-2 text-xs"
          disabled={loading || !!busy}
          onClick={fetchCache}
          aria-label="Rescan the Hugging Face cache"
        >
          <RefreshCwIcon
            className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
          />
          Rescan
        </Button>
      </div>
      <p className="text-sm text-muted-foreground">
        Revisions cached by Hugging Face. Shared files stay until the last
        revision using them is deleted.
      </p>

      {error && (
        <pre className="whitespace-pre-wrap text-sm text-red-600" role="alert">
          {error}
        </pre>
      )}
      {cache.exists === false && (
        <p className="text-sm text-muted-foreground">
          No cache folder yet: {cache.cache_dir}
        </p>
      )}
      {!!cache.warnings?.length && cache.exists && (
        <details className="text-xs">
          <summary className="cursor-pointer text-muted-foreground">
            {cache.warnings.length} warning(s) while scanning
          </summary>
          <pre className="mt-1 whitespace-pre-wrap">
            {cache.warnings.join("\n")}
          </pre>
        </details>
      )}

      {cache.rows.length > 0 && (
        <div
          className="flex items-center gap-1 text-xs"
          role="group"
          aria-label="Sort revisions"
        >
          <span className="mr-1 text-muted-foreground">Sort by</span>
          {SORTS.map((s) => (
            <Button
              key={s.id}
              type="button"
              variant={sort === s.id ? "secondary" : "ghost"}
              size="sm"
              className="h-6 px-2 text-xs"
              aria-pressed={sort === s.id}
              onClick={() => setSort(s.id)}
            >
              {s.label}
            </Button>
          ))}
        </div>
      )}

      {rows.length > 0 && (
        <ul className="flex flex-col gap-2">
          {rows.map((row) => {
            const key = `${row.repo_type}/${row.repo_id}/${row.commit_hash}`;
            const facts = [
              row.repo_type,
              row.refs && `refs ${row.refs}`,
              row.last_accessed_str && `used ${row.last_accessed_str}`,
              row.last_modified_str && `modified ${row.last_modified_str}`,
              row.commit_hash && row.commit_hash.slice(0, 8),
            ]
              .filter(Boolean)
              .join(" · ");
            return (
              <li key={key} className="flex flex-col gap-0.5">
                <div className="flex items-center justify-between gap-3 text-sm">
                  <a
                    href={`https://huggingface.co/${row.repo_id}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex min-w-0 items-center gap-1 truncate underline-offset-2 hover:underline"
                    title={row.repo_id}
                  >
                    <span className="truncate">{row.repo_id}</span>
                    <ExternalLinkIcon className="h-3 w-3 shrink-0 text-muted-foreground" />
                  </a>
                  <span className="flex shrink-0 items-center gap-2">
                    <span className="tabular-nums">
                      {formatBytes(row.revision_size_on_disk)}
                    </span>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-7 gap-1 px-2 text-xs text-red-700 hover:text-red-700 dark:text-red-400"
                      disabled={!!busy}
                      onClick={() => deleteRevision(row)}
                      aria-label={`Delete ${row.repo_id}`}
                    >
                      <Trash2Icon className="h-3.5 w-3.5" />
                      {busy === row.commit_hash ? "Deleting…" : "Delete"}
                    </Button>
                  </span>
                </div>
                <Bar fraction={row.revision_size_on_disk / largest} />
                <span className="text-xs text-muted-foreground">{facts}</span>
              </li>
            );
          })}
        </ul>
      )}

      {cache.rows.length === 0 && !loading && cache.exists !== false && (
        <p className="text-sm text-muted-foreground">
          No Hugging Face revision is cached.
        </p>
      )}
      {loading && cache.rows.length === 0 && (
        <p className="text-sm text-muted-foreground">Counting the cache…</p>
      )}
    </section>
  );
};
