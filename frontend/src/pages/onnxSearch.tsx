import React from "react";
import { Template } from "../components/Template";
import { errorText } from "../functions/goData";

/**
 * The ONNX model searcher: a page for the standalone catalog server
 * (core/cmd/onnx-models), which lists the models of the sherpa-onnx
 * `tts-models` release live from GitHub. For now it talks to that server
 * directly, on its own port; it is not part of the Go server of this app yet.
 *   go run ./cmd/onnx-models            (in core/)
 */
const DEFAULT_SERVER = "http://127.0.0.1:8099";

type Entry = {
  name: string;
  kind: string;
  family: string;
  language: string;
  voice: string;
  quality: string;
  precision: string;
  size_mb: number;
  downloads: number;
  url: string;
  sha256: string;
  pinned: boolean;
};

type Result = {
  source: string;
  fetched_at: string;
  stale: boolean;
  last_error?: string;
  total: number;
  items: Entry[];
};

type Facets = { total: number; families: Record<string, number>; kinds: Record<string, number> };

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
  const [server, setServer] = React.useState(DEFAULT_SERVER);
  const [q, setQ] = React.useState("");
  const [family, setFamily] = React.useState("");
  const [kind, setKind] = React.useState("");
  const [lang, setLang] = React.useState("");
  const [maxMb, setMaxMb] = React.useState("");
  const [sort, setSort] = React.useState("name");
  const [facets, setFacets] = React.useState<Facets | null>(null);
  const [result, setResult] = React.useState<Result | null>(null);
  const [error, setError] = React.useState("");
  const [reload, setReload] = React.useState(0);
  const [pin, setPin] = React.useState<{ name: string; text: string } | null>(null);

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
    const params = new URLSearchParams({ q, family, kind, lang, max_mb: maxMb, sort, limit: String(LIMIT) });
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
          setError(
            `${errorText(e)} Is the catalog server running on ${base}? (go run ./cmd/onnx-models, in core/)`
          );
        });
    }, 200);
    return () => {
      clearTimeout(timer);
      ctl.abort();
    };
  }, [base, q, family, kind, lang, maxMb, sort, reload]);

  const showPin = async (name: string) => {
    try {
      const response = await fetch(`${base}/models/${encodeURIComponent(name)}/pin`);
      const text = await response.text();
      if (!response.ok) throw new Error(text);
      setPin({ name, text });
    } catch (e) {
      setError(errorText(e));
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

  return (
    <Template title="Onnx searcher">
      <div className="flex flex-col gap-4 p-4 w-full max-w-5xl">
        <header className="flex flex-col gap-1">
          <h1 className="text-2xl font-bold">Onnx searcher</h1>
          <p className="text-sm text-gray-600">
            Models of the sherpa-onnx <code>tts-models</code> release, searched live. Nothing is downloaded here: a
            model becomes installable only when it is pinned in <code>pin.go</code>.
          </p>
        </header>

        <div className="flex flex-wrap gap-2 items-center">
          <input
            className={`${field} w-64`}
            placeholder="search: german piper, kokoro, amy"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          <select className={field} value={family} onChange={(e) => setFamily(e.target.value)}>
            <option value="">any family</option>
            {Object.entries(facets?.families ?? {})
              .sort()
              .map(([name, n]) => (
                <option key={name} value={name}>
                  {name} ({n})
                </option>
              ))}
          </select>
          <select className={field} value={kind} onChange={(e) => setKind(e.target.value)}>
            <option value="">any kind</option>
            {Object.entries(facets?.kinds ?? {})
              .sort()
              .map(([name, n]) => (
                <option key={name} value={name}>
                  {name} ({n})
                </option>
              ))}
          </select>
          <input className={`${field} w-28`} placeholder="lang: en, de_DE" value={lang} onChange={(e) => setLang(e.target.value)} />
          <input className={`${field} w-24`} placeholder="max MB" inputMode="decimal" value={maxMb} onChange={(e) => setMaxMb(e.target.value)} />
          <select className={field} value={sort} onChange={(e) => setSort(e.target.value)}>
            <option value="name">name</option>
            <option value="size">smallest first</option>
            <option value="-size">largest first</option>
            <option value="downloads">most downloaded</option>
            <option value="updated">newest</option>
          </select>
          <button className={button} onClick={refresh} title="Ask GitHub for the list now">
            Refresh
          </button>
        </div>

        <label className="text-sm flex gap-2 items-center">
          Catalog server
          <input className={`${field} w-72`} value={server} onChange={(e) => setServer(e.target.value)} />
        </label>

        {error && <div className="text-red-600 whitespace-pre-wrap">{error}</div>}
        {result && (
          <p className="text-sm text-gray-600">
            {result.total} match{result.total === 1 ? "" : "es"}
            {result.total > result.items.length ? `, first ${result.items.length} shown` : ""} · {result.source}, fetched{" "}
            {new Date(result.fetched_at).toLocaleString()}
            {result.stale && <b className="text-red-600"> · stale: {result.last_error}</b>}
          </p>
        )}

        {result && (
          <table className="text-sm w-full">
            <thead>
              <tr className="text-left border-b">
                <th className="py-1 pr-3">Name</th>
                <th className="pr-3">Kind</th>
                <th className="pr-3">Language</th>
                <th className="pr-3 text-right">MB</th>
                <th className="pr-3 text-right">Downloads</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {result.items.map((e) => (
                <tr key={e.name} className="border-b">
                  <td className="py-1 pr-3 break-all">
                    {e.name.replace(/\.tar\.bz2$/, "")}
                    {e.pinned && <span className="ml-2 text-green-700">pinned</span>}
                  </td>
                  <td className="pr-3">{e.kind}</td>
                  <td className="pr-3">{e.language}</td>
                  <td className="pr-3 text-right">{e.size_mb.toFixed(1)}</td>
                  <td className="pr-3 text-right">{e.downloads}</td>
                  <td>
                    <button className={button} onClick={() => showPin(e.name)}>
                      Pin snippet
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {pin && (
          <div className="border rounded-sm p-3 flex flex-col gap-2">
            <div className="flex gap-2 items-center">
              <b className="break-all">{pin.name}</b>
              <button className={button} onClick={() => navigator.clipboard?.writeText(pin.text)}>
                Copy
              </button>
              <button className={button} onClick={() => setPin(null)}>
                Close
              </button>
            </div>
            <pre className="text-xs overflow-x-auto">{pin.text}</pre>
          </div>
        )}
      </div>
    </Template>
  );
};

export default OnnxSearchPage;
