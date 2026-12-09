import React from "react";
import { Link } from "react-router-dom";
import { Template } from "../components/Template";
import { PrivilegeNotice } from "../components/PrivilegeNotice";
import { usePrivileges } from "../functions/privileges";
import { errorText, goGetJson } from "../functions/goData";
import { OnnxEngine, refreshOnnxEngines } from "../functions/onnxEngines";
import { onnxModelHref } from "../functions/onnxRun";

/**
 * The ONNX model searcher: a page for the standalone catalog server
 * (core/cmd/onnx-models), which lists ONNX speech and audio models live from
 * the sherpa-onnx GitHub releases and Hugging Face's model search. The catalog is
 * part of this app's Go server (/api/go-data/onnx/catalog, see
 * core/cmd/onnx-models/README.md); a standalone `go run ./cmd/onnx-models` (in
 * core/) can be typed into the catalog field instead. Installing and removing a
 * model go to this app's own server (/api/go-data/onnx/install, uninstall); install
 * is only accepted on the control port.
 */
/** The catalog is part of this app's Go server (relayed from the control API). A standalone `go run ./cmd/onnx-models` can be typed in the field instead. */
const DEFAULT_SERVER = "/api/go-data/onnx/catalog";

type Entry = {
  name: string;
  origin: string;
  task: string;
  kind: string;
  family: string;
  language: string;
  license: string;
  size: number;
  size_mb: number;
  downloads: number;
  likes: number;
  url: string;
  sha256: string;
  pinned: boolean;
  /** What this app knows about running it: the id once installed, the engine it needs, or why it cannot. */
  package?: string;
  engine?: string;
  runnable: boolean;
  run_note?: string;
};

/** One install in progress or just finished: the lines the Go side reports. */
type Install = { name: string; lines: string[]; state: "running" | "done" | "failed" };

type SourceStatus = {
  name: string;
  count: number;
  fetched_at: string;
  stale: boolean;
  last_error?: string;
  warning?: string;
};

type Result = { sources: SourceStatus[]; total: number; items: Entry[] };
type Facets = { total: number; tasks: Record<string, number>; origins: Record<string, number>; families: Record<string, number> };
type RepoFiles = { name: string; total_mb: number; files: { path: string; size: number; sha256?: string }[] };

/** What each task means, shown in the filter. */
const TASK_LABEL: Record<string, string> = {
  tts: "text to speech",
  stt: "speech to text",
  vad: "voice activity",
  "audio-gen": "music / sound generation",
  "audio-convert": "audio to audio (voice conversion…)",
  enhancement: "noise removal",
  separation: "stem separation",
  speaker: "speaker id / diarization",
  punctuation: "punctuation",
  kws: "keyword spotting",
  tagging: "sound classification",
};

const field = "border rounded-sm px-2 py-1 bg-transparent";
const button = "border rounded-sm px-2 py-0.5 bg-gray-100 hover:bg-gray-200 disabled:opacity-50";
const LIMIT = 100;

const getJson = async <T,>(url: string, signal?: AbortSignal): Promise<T> => {
  const response = await fetch(url, { signal });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error ?? `${response.status}`);
  return body as T;
};

const OnnxSearchPage = () => {
  const privileges = usePrivileges();
  const [server, setServer] = React.useState(DEFAULT_SERVER);
  const [q, setQ] = React.useState("");
  const [task, setTask] = React.useState("");
  const [origin, setOrigin] = React.useState("");
  const [family, setFamily] = React.useState("");
  const [lang, setLang] = React.useState("");
  const [license, setLicense] = React.useState("");
  const [maxMb, setMaxMb] = React.useState("");
  const [sort, setSort] = React.useState("downloads");
  const [live, setLive] = React.useState(true);
  const [facets, setFacets] = React.useState<Facets | null>(null);
  const [result, setResult] = React.useState<Result | null>(null);
  const [error, setError] = React.useState("");
  const [reload, setReload] = React.useState(0);
  const [detail, setDetail] = React.useState<{ name: string; text: string } | null>(null);

  const base = server.trim().replace(/\/+$/, "");

  React.useEffect(() => {
    const ctl = new AbortController();
    getJson<Facets>(`${base}/facets`, ctl.signal)
      .then(setFacets)
      .catch(() => setFacets(null));
    return () => ctl.abort();
  }, [base, reload]);

  React.useEffect(() => {
    const ctl = new AbortController();
    const params = new URLSearchParams({ q, task, origin, family, lang, license, max_mb: maxMb, sort, limit: String(LIMIT) });
    if (live) params.set("live", "true");
    for (const [k, v] of [...params]) if (!v) params.delete(k);
    // A pause so typing does not send a request per key: a live search costs Hugging Face requests.
    const timer = setTimeout(() => {
      getJson<Result>(`${base}/models?${params}`, ctl.signal)
        .then((r) => {
          setResult(r);
          setError("");
        })
        .catch((e) => {
          if (ctl.signal.aborted) return;
          setResult(null);
          setError(`${errorText(e)} Is the catalog reachable at ${base}? (It is part of the app's Go server: restart it after an update. A standalone one: go run ./cmd/onnx-models, in core/.)`);
        });
    }, 350);
    return () => {
      clearTimeout(timer);
      ctl.abort();
    };
  }, [base, q, task, origin, family, lang, license, maxMb, sort, live, reload]);

  /** The next step for an entry: a sherpa-onnx file gets a pin.go snippet, a Hugging Face repo its list of files. */
  const open = async (e: Entry) => {
    try {
      if (e.origin === "huggingface") {
        const r = await getJson<RepoFiles>(`${base}/files?name=${encodeURIComponent(e.name)}`);
        const lines = r.files.map((f) => `${(f.size / (1 << 20)).toFixed(1).padStart(8)} MB  ${f.path}${f.sha256 ? `  sha256:${f.sha256.slice(0, 12)}…` : ""}`);
        setDetail({ name: e.name, text: `${r.files.length} files, ${r.total_mb.toFixed(0)} MB in all (every file of the repo, not only the ONNX ones)\n\n${lines.join("\n")}` });
      } else {
        const response = await fetch(`${base}/pin?name=${encodeURIComponent(e.name)}`);
        const text = await response.text();
        if (!response.ok) throw new Error(text);
        setDetail({ name: e.name, text });
      }
    } catch (err) {
      setError(errorText(err));
    }
  };

  const refresh = async () => {
    try {
      const response = await fetch(`${base}/refresh`, { method: "POST" });
      if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error ?? `${response.status}`);
      setReload((n) => n + 1);
    } catch (e) {
      setError(errorText(e));
    }
  };

  /** The models this app has installed (answered by its own Go server, not the catalog's): by package id. */
  const [installed, setInstalled] = React.useState<Record<string, OnnxEngine>>({});
  const [install, setInstall] = React.useState<Install | null>(null);
  const installAbort = React.useRef<AbortController | null>(null);
  const loadInstalled = React.useCallback(() => {
    goGetJson<OnnxEngine[]>("/api/go-data/onnx/engines")
      .then((list) => setInstalled(Object.fromEntries(list.filter((x) => x.installed).map((x) => [x.package, x]))))
      .catch(() => setInstalled({})); // the Go server is not there: nothing is shown as installed
  }, []);
  React.useEffect(loadInstalled, [loadInstalled]);

  /** Installs a catalog model on demand: the engine it needs first if that is missing. The Go side streams one JSON object per line. */
  const installModel = async (e: Entry) => {
    const ctl = new AbortController();
    installAbort.current = ctl;
    const lines: string[] = [];
    const show = (state: Install["state"]) => setInstall({ name: e.name, lines: [...lines], state });
    show("running");
    let ok = false;
    try {
      const response = await fetch("/api/go-data/onnx/install", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: ctl.signal,
        body: JSON.stringify({ name: e.name, url: e.url, sha256: e.sha256, size: e.size }),
      });
      if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error ?? `${response.status}`);
      const reader = response.body!.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let end: number;
        while ((end = buffer.indexOf("\n")) >= 0) {
          const text = buffer.slice(0, end).trim();
          buffer = buffer.slice(end + 1);
          if (!text) continue;
          const message = JSON.parse(text);
          if (message.line) lines.push(message.line);
          if (message.done) ok = message.ok === true;
          show("running");
        }
      }
    } catch (err) {
      lines.push(ctl.signal.aborted ? "Cancelled: nothing was installed." : errorText(err));
    }
    show(ok ? "done" : "failed");
    refreshOnnxEngines();
    loadInstalled();
  };

  const removeModel = async (pkg: string) => {
    try {
      const response = await fetch("/api/go-data/onnx/uninstall", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ package: pkg }),
      });
      if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error ?? `${response.status}`);
      refreshOnnxEngines();
      loadInstalled();
    } catch (err) {
      setError(errorText(err));
    }
  };

  const options = (counts: Record<string, number> | undefined, label?: Record<string, string>) =>
    Object.entries(counts ?? {})
      .filter(([name]) => name)
      .sort()
      .map(([name, n]) => (
        <option key={name} value={name}>
          {label?.[name] ? `${name}: ${label[name]}` : name} ({n})
        </option>
      ));

  const problems = (result?.sources ?? []).filter((s) => s.last_error || s.warning);

  return (
    <Template title="Onnx searcher">
      <div className="flex flex-col gap-4 p-4 w-full max-w-6xl">
        <header className="flex flex-col gap-1">
          <h1 className="text-2xl font-bold">Onnx searcher</h1>
          <p className="text-sm text-gray-600">
            ONNX speech and audio models, searched live in the sherpa-onnx releases (text to speech, speech to text,
            voice activity, separation…) and on Hugging Face (also music generation and voice conversion). Searching downloads
            nothing. A sherpa-onnx model this app can run has an Install button: it is installed on demand, with the
            sherpa-onnx version it needs (the Runs on column), and Open goes to the page that runs it. The others are
            listed with the reason they cannot run yet.
          </p>
        </header>

        <PrivilegeNotice privileges={privileges} what="Installing models" />

        <div className="flex flex-wrap gap-2 items-center">
          <input
            className={`${field} w-64`}
            placeholder="search: whisper tiny, piper, musicgen"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          <select className={field} value={task} onChange={(e) => setTask(e.target.value)}>
            <option value="">any task</option>
            {options(facets?.tasks, TASK_LABEL)}
          </select>
          <select className={field} value={origin} onChange={(e) => setOrigin(e.target.value)}>
            <option value="">any source</option>
            {options(facets?.origins)}
          </select>
          <select className={field} value={family} onChange={(e) => setFamily(e.target.value)}>
            <option value="">any family</option>
            {options(facets?.families)}
          </select>
          <input className={`${field} w-24`} placeholder="lang: en" value={lang} onChange={(e) => setLang(e.target.value)} />
          <input className={`${field} w-28`} placeholder="license: apache" value={license} onChange={(e) => setLicense(e.target.value)} />
          <input className={`${field} w-24`} placeholder="max MB" inputMode="decimal" value={maxMb} onChange={(e) => setMaxMb(e.target.value)} />
          <select className={field} value={sort} onChange={(e) => setSort(e.target.value)}>
            <option value="downloads">most downloaded</option>
            <option value="likes">most liked</option>
            <option value="name">name</option>
            <option value="size">smallest first</option>
            <option value="-size">largest first</option>
            <option value="updated">newest</option>
          </select>
          <label className="text-sm flex gap-1 items-center" title="Also ask Hugging Face's own search for the typed words (3 letters or more), beyond the most downloaded models">
            <input type="checkbox" checked={live} onChange={(e) => setLive(e.target.checked)} />
            Live Hugging Face search
          </label>
          <button className={button} onClick={refresh} title="Ask the sources for the lists now">
            Refresh
          </button>
        </div>

        <label className="text-sm flex gap-2 items-center">
          Catalog (this app's own, or a standalone onnx-models server's address)
          <input className={`${field} w-80`} value={server} onChange={(e) => setServer(e.target.value)} />
        </label>

        {error && <div className="text-red-600 whitespace-pre-wrap">{error}</div>}
        {result && (
          <div className="text-sm text-gray-600 flex flex-col gap-1">
            <p>
              {result.total} match{result.total === 1 ? "" : "es"}
              {result.total > result.items.length ? `, first ${result.items.length} shown` : ""} · {result.sources.length}{" "}
              sources, {result.sources.reduce((n, s) => n + s.count, 0)} models listed
            </p>
            {problems.map((s) => (
              <p key={s.name} className={s.last_error ? "text-red-600" : ""}>
                {s.name}: {s.last_error ? `${s.stale ? "stale, " : ""}${s.last_error}` : s.warning}
              </p>
            ))}
          </div>
        )}

        {result && (
          <table className="text-sm w-full">
            <thead>
              <tr className="text-left border-b">
                <th className="py-1 pr-3">Name</th>
                <th className="pr-3">Task</th>
                <th className="pr-3">Language</th>
                <th className="pr-3">License</th>
                <th className="pr-3 text-right">MB</th>
                <th className="pr-3 text-right">Downloads</th>
                <th className="pr-3">Runs on</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {result.items.map((e) => (
                <tr key={`${e.origin}/${e.name}`} className="border-b">
                  <td className="py-1 pr-3 break-all">
                    {e.origin === "huggingface" ? (
                      <a className="underline" href={e.url} target="_blank" rel="noreferrer">
                        {e.name}
                      </a>
                    ) : (
                      e.name.replace(/\.tar\.bz2$/, "")
                    )}
                    {e.pinned && <span className="ml-2 text-green-700">pinned</span>}
                    {e.origin === "huggingface" && <span className="ml-2 text-gray-500">HF</span>}
                  </td>
                  <td className="pr-3">{e.task}</td>
                  <td className="pr-3">{e.language}</td>
                  <td className="pr-3">{e.license}</td>
                  <td className="pr-3 text-right" title={e.size ? "" : "A Hugging Face repo has many files: see Files"}>
                    {e.size ? e.size_mb.toFixed(1) : "?"}
                  </td>
                  <td className="pr-3 text-right">{e.downloads}</td>
                  <td className="pr-3" title={e.run_note ?? ""}>
                    {e.engine ?? <span className="text-gray-500">not yet</span>}
                  </td>
                  <td className="whitespace-nowrap">
                    <span className="flex gap-1">
                      {e.package && installed[e.package] ? (
                        <>
                          <Link className={button} to={onnxModelHref(installed[e.package])}>
                            Open
                          </Link>
                          {installed[e.package].user && (
                            <button className={button} onClick={() => removeModel(e.package!)}>
                              Remove
                            </button>
                          )}
                        </>
                      ) : e.runnable && !e.pinned ? (
                        <button
                          className={button}
                          disabled={install?.state === "running" || (privileges !== null && !privileges.allowed)}
                          title={privileges && !privileges.allowed ? "Installing is done on the control port" : ""}
                          onClick={() => installModel(e)}
                        >
                          Install
                        </button>
                      ) : null}
                      <button className={button} onClick={() => open(e)}>
                        {e.origin === "huggingface" ? "Files" : "Pin snippet"}
                      </button>
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {install && (
          <div className="border rounded-sm p-3 flex flex-col gap-2">
            <div className="flex gap-2 items-center">
              <b className="break-all">
                Install {install.name.replace(/\.tar\.bz2$/, "")}:{" "}
                {install.state === "running" ? "running" : install.state === "done" ? "installed" : "failed"}
              </b>
              {install.state === "running" ? (
                <button className={button} onClick={() => installAbort.current?.abort()}>
                  Cancel
                </button>
              ) : (
                <button className={button} onClick={() => setInstall(null)}>
                  Close
                </button>
              )}
            </div>
            <pre className="text-xs overflow-auto max-h-48">{install.lines.join("\n")}</pre>
          </div>
        )}

        {detail && (
          <div className="border rounded-sm p-3 flex flex-col gap-2">
            <div className="flex gap-2 items-center">
              <b className="break-all">{detail.name}</b>
              <button className={button} onClick={() => navigator.clipboard?.writeText(detail.text)}>
                Copy
              </button>
              <button className={button} onClick={() => setDetail(null)}>
                Close
              </button>
            </div>
            <pre className="text-xs overflow-auto max-h-96">{detail.text}</pre>
          </div>
        )}
      </div>
    </Template>
  );
};

export default OnnxSearchPage;
