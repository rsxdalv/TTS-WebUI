import React from "react";
import { Template } from "../components/Template";
import { errorText } from "../functions/goData";

/**
 * The audio.cpp model searcher: a page for the standalone catalog server
 * (core/cmd/audiocpp-search), which lists every model audio.cpp knows (all
 * families and tasks, every package) with tags to filter on. For now it talks
 * to that server directly, on its own port; it is not part of the Go server of
 * this app yet. Nothing is downloaded from here.
 *   go run ./cmd/audiocpp-search            (in core/)
 */
const DEFAULT_SERVER = "http://127.0.0.1:8098";

type FileEntry = { rel: string; path: string; sha256: string; size: number; url?: string };

type Pkg = {
  id: string;
  name: string;
  precision?: string;
  format?: string;
  default?: boolean;
  ggufs?: string[];
  files: FileEntry[];
  size_mb: number;
  repo?: string;
  revision?: string;
  repo_url?: string;
  tags?: string[];
  offer: boolean;
  why_not?: string;
};

type Family = {
  family: string;
  name: string;
  description?: string;
  status: string;
  tasks: string[];
  modes: string[];
  languages?: string[];
  voices?: string[];
  license?: string;
  commercial_use?: string;
  source?: string;
  spec?: string;
  tags?: string[];
  no_package_why?: string;
  packages: Pkg[];
};

type Result = { source: string; total: number; items: Family[]; license_doc?: string };

type Facets = {
  families: number;
  packages: number;
  tasks: Record<string, number>;
  statuses: Record<string, number>;
  formats: Record<string, number>;
  tags: Record<string, number>;
  package_tags: string[];
};

const field = "border rounded-sm px-2 py-1 bg-transparent";
const button = "border rounded-sm px-2 py-0.5 bg-gray-100 hover:bg-gray-200 disabled:opacity-50";
const LIMIT = 100;

/** Tags that mean "be careful": shown in colour. */
const WARN = new Set(["broken", "gated", "unsupported", "noncommercial", "no-package"]);
/** The tags the page offers a "hide" box for. */
const HIDEABLE = ["broken", "test-model", "third-party", "gated", "unsupported", "not-gguf", "multi-gguf", "tiny", "noncommercial"];

const getJson = async <T,>(url: string, signal?: AbortSignal): Promise<T> => {
  const response = await fetch(url, { signal });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error ?? `${response.status}`);
  return body as T;
};

const size = (mb: number) => (mb >= 1024 ? `${(mb / 1024).toFixed(1)} GB` : `${mb} MB`);

const TagBadge = ({ tag }: { tag: string }) => (
  <span
    className={`text-xs border rounded-sm px-1 ${WARN.has(tag) ? "border-red-400 text-red-700" : "border-gray-300 text-gray-600"}`}
  >
    {tag}
  </span>
);

const PackageRow = ({ p }: { p: Pkg }) => {
  const [open, setOpen] = React.useState(false);
  return (
    <>
      <tr className="border-t align-top">
        <td className="py-1 pr-3 break-all">
          {p.name}
          {p.default && <span className="ml-2 text-green-700">default</span>}
          {p.offer && (
            <span className="ml-2 text-green-700" title="The app can install this today">
              installable
            </span>
          )}
          <div className="text-xs text-gray-500">{p.id}</div>
        </td>
        <td className="pr-3">{p.precision}</td>
        <td className="pr-3">{p.format}</td>
        <td className="pr-3 text-right whitespace-nowrap">{p.files.some((f) => !f.sha256) ? "?" : size(p.size_mb)}</td>
        <td className="pr-3">
          <div className="flex flex-wrap gap-1">
            {(p.tags ?? []).map((t) => (
              <TagBadge key={t} tag={t} />
            ))}
          </div>
        </td>
        <td className="pr-3 break-all">
          {p.repo_url ? (
            <a className="underline" href={p.repo_url} target="_blank" rel="noreferrer">
              {p.repo}
            </a>
          ) : (
            p.repo
          )}
        </td>
        <td className="whitespace-nowrap">
          <button className={button} onClick={() => setOpen(!open)}>
            {p.files.length} file{p.files.length === 1 ? "" : "s"}
          </button>{" "}
          <button className={button} onClick={() => navigator.clipboard?.writeText(JSON.stringify(p, null, 2))} title="Copy this package as JSON">
            Copy
          </button>
        </td>
      </tr>
      {(p.why_not || p.ggufs) && (
        <tr>
          <td colSpan={7} className="text-xs text-gray-500 pb-1">
            {p.ggufs && <>GGUF files: {p.ggufs.join(", ")}. </>}
            {p.why_not}
          </td>
        </tr>
      )}
      {open && (
        <tr>
          <td colSpan={7} className="pb-2">
            <ul className="text-xs break-all">
              {p.files.map((f) => (
                <li key={f.path}>
                  {f.url ? (
                    <a className="underline" href={f.url} target="_blank" rel="noreferrer">
                      {f.rel}
                    </a>
                  ) : (
                    f.rel
                  )}{" "}
                  · {f.size ? `${(f.size / 1048576).toFixed(1)} MB` : "size unknown"} · sha256 {f.sha256 || "unknown"}
                </li>
              ))}
            </ul>
          </td>
        </tr>
      )}
    </>
  );
};

const FamilyCard = ({ f, defaultOpen }: { f: Family; defaultOpen: boolean }) => {
  const sizes = f.packages.filter((p) => p.size_mb > 0).map((p) => p.size_mb);
  return (
    <details className="border rounded-sm p-2" open={defaultOpen}>
      <summary className="cursor-pointer flex flex-wrap gap-x-3 gap-y-1 items-baseline">
        <b>{f.name}</b>
        <code className="text-xs">{f.family}</code>
        <span className="text-sm text-gray-600">{f.tasks.join(", ")}</span>
        <span className="text-sm text-gray-600">
          {f.packages.length} package{f.packages.length === 1 ? "" : "s"}
          {sizes.length > 0 && ` · ${size(Math.min(...sizes))}${Math.max(...sizes) > Math.min(...sizes) ? ` – ${size(Math.max(...sizes))}` : ""}`}
        </span>
        {(f.tags ?? []).map((t) => (
          <TagBadge key={t} tag={t} />
        ))}
      </summary>
      <div className="flex flex-col gap-2 pt-2">
        {f.description && <p className="text-sm">{f.description}</p>}
        <p className="text-xs text-gray-600">
          licence: {f.license || "?"} (commercial use: {f.commercial_use || "?"})
          {f.source && (
            <>
              {" "}
              ·{" "}
              <a className="underline" href={f.source} target="_blank" rel="noreferrer">
                weights
              </a>
            </>
          )}
          {f.spec && (
            <>
              {" "}
              ·{" "}
              <a className="underline" href={f.spec} target="_blank" rel="noreferrer">
                audio.cpp spec
              </a>
            </>
          )}
          {f.modes.length > 0 && <> · modes: {f.modes.join(", ")}</>}
          {f.languages && f.languages.length > 0 && <> · {f.languages.length} languages</>}
          {f.voices && f.voices.length > 0 && <> · {f.voices.length} built-in voices</>}
        </p>
        {f.no_package_why && <p className="text-sm text-red-700">No package: {f.no_package_why}</p>}
        {f.packages.length > 0 && (
          <table className="text-sm w-full">
            <thead>
              <tr className="text-left">
                <th className="pr-3">Package</th>
                <th className="pr-3">Precision</th>
                <th className="pr-3">Format</th>
                <th className="pr-3 text-right">Size</th>
                <th className="pr-3">Tags</th>
                <th className="pr-3">Repository</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {f.packages.map((p) => (
                <PackageRow key={p.id} p={p} />
              ))}
            </tbody>
          </table>
        )}
      </div>
    </details>
  );
};

const AudioCppSearchPage = () => {
  const [server, setServer] = React.useState(DEFAULT_SERVER);
  const [q, setQ] = React.useState("");
  const [task, setTask] = React.useState("");
  const [status, setStatus] = React.useState("");
  const [format, setFormat] = React.useState("");
  const [lang, setLang] = React.useState("");
  const [maxMb, setMaxMb] = React.useState("");
  const [sort, setSort] = React.useState("name");
  const [hide, setHide] = React.useState<string[]>([]);
  const [offered, setOffered] = React.useState(false);
  const [facets, setFacets] = React.useState<Facets | null>(null);
  const [result, setResult] = React.useState<Result | null>(null);
  const [error, setError] = React.useState("");

  const base = server.trim().replace(/\/+$/, "");

  React.useEffect(() => {
    const ctl = new AbortController();
    getJson<Facets>(`${base}/facets`, ctl.signal)
      .then(setFacets)
      .catch(() => setFacets(null));
    return () => ctl.abort();
  }, [base]);

  React.useEffect(() => {
    const ctl = new AbortController();
    const params = new URLSearchParams({
      q,
      task,
      status,
      format,
      lang,
      max_mb: maxMb,
      sort,
      no_tag: hide.join(","),
      offered: offered ? "1" : "",
      limit: String(LIMIT),
    });
    for (const [k, v] of [...params]) if (!v) params.delete(k);
    // A short pause so typing does not send a request per key.
    const timer = setTimeout(() => {
      getJson<Result>(`${base}/models?${params}`, ctl.signal)
        .then((r) => {
          setResult(r);
          setError("");
        })
        .catch((e) => {
          if (ctl.signal.aborted) return;
          setResult(null);
          setError(`${errorText(e)} Is the catalog server running on ${base}? (go run ./cmd/audiocpp-search, in core/)`);
        });
    }, 200);
    return () => {
      clearTimeout(timer);
      ctl.abort();
    };
  }, [base, q, task, status, format, lang, maxMb, sort, hide, offered]);

  const toggleHide = (tag: string) => setHide((h) => (h.includes(tag) ? h.filter((t) => t !== tag) : [...h, tag]));
  const packages = result?.items.reduce((n, f) => n + f.packages.length, 0) ?? 0;

  return (
    <Template title="audio.cpp searcher">
      <div className="flex flex-col gap-4 p-4 w-full max-w-6xl">
        <header className="flex flex-col gap-1">
          <h1 className="text-2xl font-bold">audio.cpp searcher</h1>
          <p className="text-sm text-gray-600">
            Every model audio.cpp knows, of every task, with its packages and tags. Nothing is downloaded here: a package is
            installable only when the app's audio.cpp page offers it.
          </p>
        </header>

        <div className="flex flex-wrap gap-2 items-center">
          <input
            className={`${field} w-64`}
            placeholder="search: piper, voice cloning, german, whisper"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          <select className={field} value={task} onChange={(e) => setTask(e.target.value)}>
            <option value="">any task</option>
            {Object.entries(facets?.tasks ?? {})
              .sort()
              .map(([name, n]) => (
                <option key={name} value={name}>
                  {name} ({n})
                </option>
              ))}
          </select>
          <select className={field} value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">any status</option>
            {Object.entries(facets?.statuses ?? {})
              .sort()
              .map(([name, n]) => (
                <option key={name} value={name}>
                  {name} ({n})
                </option>
              ))}
          </select>
          <select className={field} value={format} onChange={(e) => setFormat(e.target.value)}>
            <option value="">any format</option>
            {Object.entries(facets?.formats ?? {})
              .sort()
              .map(([name, n]) => (
                <option key={name} value={name}>
                  {name} ({n})
                </option>
              ))}
          </select>
          <input className={`${field} w-24`} placeholder="lang: en" value={lang} onChange={(e) => setLang(e.target.value)} />
          <input className={`${field} w-24`} placeholder="max MB" inputMode="decimal" value={maxMb} onChange={(e) => setMaxMb(e.target.value)} />
          <select className={field} value={sort} onChange={(e) => setSort(e.target.value)}>
            <option value="name">name</option>
            <option value="size">smallest first</option>
            <option value="-size">largest first</option>
          </select>
        </div>

        <div className="flex flex-wrap gap-x-4 gap-y-1 items-center text-sm">
          <span className="text-gray-600">Hide:</span>
          {HIDEABLE.map((t) => (
            <label key={t} className="flex gap-1 items-center">
              <input type="checkbox" checked={hide.includes(t)} onChange={() => toggleHide(t)} />
              {t}
              {facets?.tags[t] !== undefined && <span className="text-gray-500">({facets.tags[t]})</span>}
            </label>
          ))}
          <label className="flex gap-1 items-center">
            <input type="checkbox" checked={offered} onChange={(e) => setOffered(e.target.checked)} />
            only what the app installs today
          </label>
        </div>

        <label className="text-sm flex gap-2 items-center">
          Catalog server
          <input className={`${field} w-72`} value={server} onChange={(e) => setServer(e.target.value)} />
        </label>

        {error && <div className="text-red-600 whitespace-pre-wrap">{error}</div>}
        {result && (
          <p className="text-sm text-gray-600">
            {result.total} famil{result.total === 1 ? "y" : "ies"}
            {result.total > result.items.length ? `, first ${result.items.length} shown` : ""} · {packages} package
            {packages === 1 ? "" : "s"} · {result.source}
            {facets && ` · ${facets.families} families and ${facets.packages} packages in all`}
          </p>
        )}

        {result && (
          <div className="flex flex-col gap-2">
            {result.items.map((f) => (
              <FamilyCard key={f.family} f={f} defaultOpen={result.items.length === 1} />
            ))}
          </div>
        )}
      </div>
    </Template>
  );
};

export default AudioCppSearchPage;
