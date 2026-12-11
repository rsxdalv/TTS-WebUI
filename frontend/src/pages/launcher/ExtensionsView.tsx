// ExtensionsView installs, updates, uninstalls, enables and disables engines and extensions: the body of the
// Installed page (/tools/installed, scope "extensions") and of the Platforms page (/tools/platforms, scope
// "platforms": what installs and engines run on, with the disk and system checks). It calls /api/ext/*, which the
// launcher serves from the same Go code the app uses, and for the models installed from the ONNX searcher the onnx
// platform's own routes (onnxUserModels.ts).
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { client } from "./client";
import { PlatformRows } from "./PlatformRows";
import { SystemChecks } from "./SystemChecks";
import { InstallProgress } from "./InstallDialog";
import { applyStepMessage, type StepInfo, type StepMessage } from "./install-steps";
import { getOnnxUserModels, onnxModelRow, removeOnnxModel } from "./onnxUserModels";
import { onnxHref, type OnnxEngine } from "../../functions/onnxEngines";
import { controlUrl, usePrivileges } from "../../functions/privileges";

interface Ext {
  package_name: string;
  name: string;
  description: string;
  website: string;
  extension_class: string;
  kind: "interface" | "decorator" | "host" | "platform";
  proxy: string;
  validation?: string;
  builtin: boolean;
  installed: boolean;
  disabled: boolean;
  can_be_disabled: boolean;
  requires: string[];
  requirements_state: Requirement[];
  /** Set on a model installed from the ONNX searcher: it is opened and removed, not installed or updated. */
  onnx_model?: OnnxEngine;
}

interface Requirement {
  name: string;
  kind: "platform" | "entry";
  state: "ready" | "missing";
  via?: string;
  would?: string;
  installable?: boolean;
}

// GPUAsk is the answer to an install that needs the uv platform before the user
// has chosen the GPU (409, needs: gpu_choice). Nothing was installed.
interface GPUAsk {
  proposed: string;
  reason: string;
  choices: { label: string; row: string; approx_mb: number }[];
  model_cache?: ModelCacheInfo;
}

// Where model downloads go (#489): what each kind would use, and what .env says already.
interface ModelCacheInfo {
  default_dir: string;
  self_contained_dir: string;
  already_set: boolean;
}

type CacheKind = "default" | "self-contained" | "custom";
interface CacheChoice {
  kind: CacheKind;
  path: string;
}

// blocker is the first requirement that installing this entry cannot satisfy:
// a platform that is not there and cannot be installed from here. A platform that can be installed (uv) is installed first.
function blocker(e: Ext): Requirement | undefined {
  return e.requirements_state.find(
    (r) =>
      r.state === "missing" && !r.installable && !(r.would ?? "").startsWith("would install"),
  );
}

function requirementText(r: Requirement): string {
  if (r.state === "ready") return `${r.name} (${r.via})`;
  return `${r.name}: ${r.would ?? "missing"}`;
}

interface ListAnswer {
  extensions: Ext[];
  app_running: boolean;
  warning?: string;
  platform: string;
  platform_ready: boolean;
  platform_detail?: string;
  requires_error?: string;
}

type Op = "install" | "uninstall" | "check-dependencies" | "latest-version";

/** What is shown of the launcher's list on a port that does not serve it. */
const NO_LIST: ListAnswer = { extensions: [], app_running: false, platform: "", platform_ready: false };

// The launcher's API is on the control port only, also when the normal port allows privileged actions
// (Server settings, block off).
function OnControlPort() {
  const privileges = usePrivileges();
  const url = privileges ? controlUrl(privileges) : "";
  return (
    <p className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-100">
      The list of extensions and platforms is on the control port
      {url ? (
        <>
          :{" "}
          <a className="underline" href={url}>
            open this page there
          </a>{" "}
          (<code>{new URL(url).host}</code>).
        </>
      ) : (
        "."
      )}
    </p>
  );
}

const btn =
  "px-3 py-1 text-sm rounded border border-gray-300 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-800 disabled:opacity-50 disabled:cursor-not-allowed";
const btnPrimary =
  "px-3 py-1 text-sm rounded bg-sky-600 text-white hover:bg-sky-700 disabled:opacity-50 disabled:cursor-not-allowed";

function title(s: string) {
  return s.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

// runOp streams an install-style operation. Output arrives as NDJSON:
// {"line": "..."} per line, {"plan": [...]} and {"step": {...}} for the steps
// (install-steps.ts), then {"done": true, "ok": bool}.
async function runOp(
  op: Op,
  packageName: string,
  onLine: (line: string) => void,
  gpu?: string,
  signal?: AbortSignal,
  audioRow?: string,
  onStep?: (m: StepMessage) => void,
  cache?: CacheChoice,
): Promise<boolean | GPUAsk> {
  const r = await client(`/api/ext/op/${op}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      package_name: packageName,
      ...(gpu ? { gpu } : {}),
      ...(audioRow ? { audiocpp_row: audioRow } : {}),
      ...(gpu && cache ? { model_cache: cache.kind } : {}),
      ...(gpu && cache?.kind === "custom" ? { model_cache_path: cache.path.trim() } : {}),
    }),
    signal,
  });
  if (op === "latest-version") {
    const body = await r.json();
    onLine(typeof body === "string" ? body : (body.error ?? JSON.stringify(body)));
    return r.ok;
  }
  if (!r.ok || !r.body) {
    const body = await r.json().catch(() => ({}));
    if (r.status === 409 && body.needs === "gpu_choice") return body as GPUAsk;
    onLine(`Error: ${body.error ?? `HTTP ${r.status}`}`);
    return false;
  }
  const reader = r.body.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  let ok = false;
  const handle = (text: string) => {
    if (!text.trim()) return;
    const msg = JSON.parse(text);
    if (typeof msg.line === "string") onLine(msg.line);
    if (msg.plan || msg.step) onStep?.(msg as StepMessage);
    if (msg.done) ok = !!msg.ok;
  };
  for (;;) {
    const { value, done } = await reader.read();
    if (value) buf += decoder.decode(value, { stream: !done });
    const parts = buf.split("\n");
    buf = parts.pop() ?? "";
    parts.forEach(handle);
    if (done) break;
  }
  handle(buf);
  return ok;
}

/** Which entries a view lists: the platforms (and the host), or everything else. */
export type ExtensionsScope = "extensions" | "platforms";

const isPlatformEntry = (e: Ext) => e.kind === "platform" || e.kind === "host";

// The Installed page lists the extensions by what they run on, in this order; decorators are hooks, not a platform.
const GROUP_ORDER = ["Platforms", "Python", "ONNX", "audio.cpp", "Decorators"];
// How many rows of a group show before "Show more" (a search shows every match).
const TOP = 3;

/** The group of an entry: the platform it runs on (its requires say: onnx, audiocpp; the rest is Python, in the main
 * environment or in an own venv), or Decorators. */
export function platformGroup(e: Pick<Ext, "kind" | "extension_class" | "requires">): string {
  if (e.kind === "decorator") return "Decorators";
  if (e.extension_class === "audiocpp" || e.requires.includes("audiocpp")) return "audio.cpp";
  if (e.requires.includes("onnx")) return "ONNX";
  return "Python";
}

export function ExtensionsView({ scope = "extensions" }: { scope?: ExtensionsScope }) {
  const [data, setData] = useState<ListAnswer | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState("");
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [log, setLog] = useState<string[]>([]);
  const [steps, setSteps] = useState<StepInfo[]>([]);
  const [elsewhere, setElsewhere] = useState(false);
  const [onnxModels, setOnnxModels] = useState<OnnxEngine[]>([]);
  const loadList = useCallback(async () => {
    try {
      const r = await client("/api/ext/list");
      if (r.status === 404) {
        setElsewhere(true);
        setData(NO_LIST);
        setError(null);
        return;
      }
      const body = await r.json().catch(() => null);
      if (!r.ok || !body) throw new Error(body?.error ?? `HTTP ${r.status}`);
      setData(body);
      setError(null);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, []);
  const load = useCallback(async () => {
    const models =
      scope === "extensions"
        ? getOnnxUserModels()
            .then(setOnnxModels)
            .catch(() => undefined) // the rest of the page does not depend on it
        : undefined;
    await Promise.all([loadList(), models]);
  }, [loadList, scope]);

  useEffect(() => {
    load();
  }, [load]);

  const [ask, setAsk] = useState<{ ext: Ext; ask: GPUAsk; pick: string; cache: CacheChoice } | null>(
    null,
  );
  const abort = useRef<AbortController | null>(null);
  // The audio.cpp build (cpu or vulkan) is chosen for an install that installs the
  // audiocpp platform: the platform itself, or a model while it is missing.
  const [audioRow, setAudioRow] = useState("cpu");
  const installsAudio = (e: Ext) =>
    e.package_name === "audiocpp" ||
    e.requirements_state.some((r) => r.name === "audiocpp" && r.state === "missing");

  const run = async (ext: Ext, op: Op, gpu?: string, cache?: CacheChoice) => {
    if (op === "uninstall" && !window.confirm(`Uninstall ${ext.name}?`)) return;
    setBusy(ext.package_name);
    setAsk(null);
    setSteps([]);
    const row = op === "install" && installsAudio(ext) ? audioRow : undefined;
    setLog([
      `> ${op} ${ext.package_name}${gpu ? ` (GPU: ${gpu})` : ""}${gpu && cache ? ` (model cache: ${cache.kind})` : ""}${row ? ` (audio.cpp build: ${row})` : ""}`,
    ]);
    abort.current = new AbortController();
    try {
      const res = await runOp(
        op,
        ext.package_name,
        (l) => setLog((prev) => [...prev, l]),
        gpu,
        abort.current.signal,
        row,
        (m) => setSteps((prev) => applyStepMessage(prev, m)),
        cache,
      );
      if (typeof res === "object") {
        // The uv platform is installed first and needs the GPU choice.
        setLog((prev) => [...prev, "The uv platform must be installed first: choose the GPU."]);
        setAsk({ ext, ask: res, pick: res.proposed, cache: { kind: "default", path: "" } });
        return;
      }
      setLog((prev) => [...prev, res ? "Done." : "Failed."]);
    } catch (e: unknown) {
      const cancelled = e instanceof DOMException && e.name === "AbortError";
      setLog((prev) => [
        ...prev,
        cancelled
          ? "Cancelled. Install again to continue; downloads are kept."
          : `Error: ${e instanceof Error ? e.message : String(e)}`,
      ]);
    } finally {
      abort.current = null;
      setBusy(null);
      await load();
    }
  };

  const removeModel = async (ext: Ext) => {
    if (!window.confirm(`Remove ${ext.name}?`)) return;
    setBusy(ext.package_name);
    try {
      await removeOnnxModel(ext.package_name);
    } catch (e: unknown) {
      setLog([`Error: ${e instanceof Error ? e.message : String(e)}`]);
    } finally {
      setBusy(null);
      await load();
    }
  };

  const toggle = async (ext: Ext) => {
    setBusy(ext.package_name);
    try {
      const r = await client("/api/ext/enabled", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ package_name: ext.package_name, enabled: ext.disabled }),
      });
      const body = await r.json();
      if (!r.ok) throw new Error(body.error ?? `HTTP ${r.status}`);
      setLog([`${ext.disabled ? "Enabled" : "Disabled"} ${ext.package_name}`]);
    } catch (e: unknown) {
      setLog([`Error: ${e instanceof Error ? e.message : String(e)}`]);
    } finally {
      setBusy(null);
      await load();
    }
  };

  const groups = useMemo(() => {
    const q = filter.trim().toLowerCase();
    const out = new Map<string, Ext[]>();
    for (const e of [...(data?.extensions ?? []), ...onnxModels.map(onnxModelRow) as Ext[]]) {
      if (isPlatformEntry(e) !== (scope === "platforms")) continue;
      if (q && !`${e.name} ${e.package_name} ${e.description}`.toLowerCase().includes(q)) continue;
      const key = scope === "platforms" ? "Platforms" : platformGroup(e);
      out.set(key, [...(out.get(key) ?? []), e]);
    }
    for (const list of out.values()) {
      list.sort(
        (a, b) => Number(b.installed) - Number(a.installed) || a.name.localeCompare(b.name),
      );
    }
    return [...out.entries()].sort(([a], [b]) => GROUP_ORDER.indexOf(a) - GROUP_ORDER.indexOf(b));
  }, [data, onnxModels, filter, scope]);

  if (error) {
    return (
      <div className="p-4 rounded-lg bg-red-50 dark:bg-red-950 text-red-700 dark:text-red-300 text-sm">
        {error}
      </div>
    );
  }
  if (!data) return <p className="text-gray-500 dark:text-gray-400 text-sm">Reading extensions…</p>;
  if (elsewhere && scope === "platforms") return <OnControlPort />;

  return (
    <div className="flex flex-col gap-4">
      {elsewhere && <OnControlPort />}
      {data.requires_error && (
        <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950 text-red-700 dark:text-red-300 text-sm">
          {data.requires_error}
        </div>
      )}
      {data.warning && (
        <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950 text-amber-800 dark:text-amber-200 text-sm">
          {data.warning}
        </div>
      )}
      <div className="relative">
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400"
          aria-hidden="true"
        >
          <circle cx="11" cy="11" r="7" />
          <path strokeLinecap="round" d="m20 20-3.5-3.5" />
        </svg>
        <input
          type="search"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder={scope === "platforms" ? "Search platforms" : "Search extensions"}
          aria-label={scope === "platforms" ? "Search platforms" : "Search extensions"}
          className="w-full rounded-full border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 py-2.5 pl-10 pr-4 text-sm shadow-sm placeholder:text-gray-400 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/40"
        />
      </div>
      {scope === "platforms" && <SystemChecks filter={filter} />}
      {scope === "platforms" && <PlatformRows installing={!!busy} onChanged={load} filter={filter} />}
      {groups.length === 0 && (filter.trim() || (scope === "extensions" && !elsewhere)) && (
        <p className="text-sm text-gray-500 dark:text-gray-400" data-testid="no-extensions">
          {filter.trim()
            ? `No ${scope === "platforms" ? "platform" : "extension"} matches "${filter.trim()}".`
            : "No extensions are listed."}
        </p>
      )}
      {groups.map(([group, list]) => {
        // The Installed page shows the top few of each platform; a search, or Show more, shows the rest.
        const trimmed = scope === "extensions" && !filter.trim() && !expanded[group] && list.length > TOP;
        const shown = trimmed ? list.slice(0, TOP) : list;
        return (
        <section key={group} className="flex flex-col gap-2" data-testid={`group-${group}`}>
          <h2 className="text-sm font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
            {group}
            {scope === "extensions" && (
              <span className="ml-2 text-xs font-normal normal-case tracking-normal">
                {list.filter((x) => x.installed || x.builtin).length} installed of {list.length}
              </span>
            )}
            {group === "ONNX" && (
              <Link className="ml-3 text-xs font-normal normal-case tracking-normal underline" to="/onnx-search">
                Find more in the ONNX searcher
              </Link>
            )}
          </h2>
          {shown.map((e) => (
            <div
              key={e.package_name}
              className="p-3 rounded-lg border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="font-medium">
                    {e.name}{" "}
                    <span className="text-xs font-normal text-gray-500 dark:text-gray-400">
                      {e.builtin
                        ? "built-in"
                        : e.installed
                          ? e.disabled
                            ? "installed, disabled"
                            : "installed"
                          : "not installed"}
                      {e.proxy === "native" ? " · own venv" : ""}
                      {e.validation === "unvalidated" ? " · unvalidated (installs and starts; no audio checked)" : ""}
                    </span>
                  </div>
                  <p className="text-sm text-gray-600 dark:text-gray-400">{e.description}</p>
                  {e.requires.length > 0 && !e.builtin && !e.onnx_model && (
                    <p className="text-xs text-gray-600 dark:text-gray-400">
                      Requires: {e.requirements_state.map(requirementText).join(", ")}
                      {blocker(e) && (
                        <>
                          {" · "}
                          <Link className="underline" to="/tools/platforms">
                            Platforms
                          </Link>
                        </>
                      )}
                    </p>
                  )}
                  {!e.installed && installsAudio(e) && (
                    <div className="mt-1 mb-1 flex items-center gap-2 text-xs">
                      <label htmlFor={`audio-row-${e.package_name}`}>audio.cpp build to install:</label>
                      <select
                        id={`audio-row-${e.package_name}`}
                        className="px-2 py-1 rounded border border-gray-300 dark:border-gray-700 bg-transparent"
                        value={audioRow}
                        onChange={(ev) => setAudioRow(ev.target.value)}
                      >
                        <option value="cpu">CPU (34 MB, runs anywhere)</option>
                        <option value="vulkan">Vulkan (84 MB, needs a GPU driver with Vulkan)</option>
                      </select>
                    </div>
                  )}
                  <p className="text-xs text-gray-500 dark:text-gray-500">
                    {e.package_name}
                    {e.website && (
                      <>
                        {" · "}
                        <a className="underline" href={e.website} target="_blank" rel="noreferrer">
                          website
                        </a>
                      </>
                    )}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2 justify-end shrink-0">
                  {e.onnx_model ? (
                    <>
                      <Link className={btn} to={onnxHref(e.onnx_model)}>
                        Open
                      </Link>
                      <button className={btn} disabled={!!busy} onClick={() => removeModel(e)}>
                        Remove
                      </button>
                    </>
                  ) : (
                    <>
                  {!e.builtin && !e.installed && (
                    <button
                      className={btnPrimary}
                      disabled={!!busy || !!blocker(e)}
                      title={blocker(e) ? requirementText(blocker(e)!) : undefined}
                      onClick={() => run(e, "install")}
                    >
                      Install
                    </button>
                  )}
                  {!e.builtin && e.installed && (
                    <>
                      {e.kind !== "platform" && (
                        <>
                          <button className={btn} disabled={!!busy} onClick={() => run(e, "latest-version")}>
                            Check update
                          </button>
                          <button className={btn} disabled={!!busy} onClick={() => run(e, "install")}>
                            Update
                          </button>
                        </>
                      )}
                      <button className={btn} disabled={!!busy} onClick={() => run(e, "uninstall")}>
                        Uninstall
                      </button>
                    </>
                  )}
                  {e.can_be_disabled && e.installed && (
                    <button className={btn} disabled={!!busy} onClick={() => toggle(e)}>
                      {e.disabled ? "Enable" : "Disable"}
                    </button>
                  )}
                    </>
                  )}
                </div>
              </div>
            </div>
          ))}
          {scope === "extensions" && !filter.trim() && list.length > TOP && (
            <button
              className={`${btn} self-start`}
              onClick={() => setExpanded((x) => ({ ...x, [group]: !x[group] }))}
              data-testid={`more-${group}`}
            >
              {trimmed ? `Show ${list.length - TOP} more` : "Show fewer"}
            </button>
          )}
        </section>
        );
      })}
      {scope === "extensions" && data.platform_ready && (
        <p className="text-xs text-gray-500 dark:text-gray-400">
          Extensions that run in-process install into <strong>{data.platform}</strong>. Engines with their own
          venv, ONNX and audio.cpp models do not use it.
        </p>
      )}
      {(ask || busy || log.length > 0 || steps.length > 0) && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-label={ask ? "Choose the GPU" : "Install log"}
        >
          <div className="w-full max-w-2xl max-h-[90vh] overflow-auto rounded-xl border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 p-4 shadow-xl flex flex-col gap-3">
      {ask && (
        <div className="text-sm flex flex-col gap-2">
          <strong>Which GPU is this for?</strong>
          <p className="text-gray-700 dark:text-gray-300">
            {`${ask.ext.name} runs on the uv platform, which is installed first: uv, Python and torch for the GPU you choose.`}{" "}
            Proposed: <strong>{ask.ask.proposed}</strong> ({ask.ask.reason}).
            Every engine on the same torch build shares its files; another build is a separate
            download.
          </p>
          <select
            className="px-2 py-1 rounded border border-gray-300 dark:border-gray-700 bg-transparent"
            value={ask.pick}
            onChange={(e) => setAsk({ ...ask, pick: e.target.value })}
          >
            {ask.ask.choices.map((c) => (
              <option key={c.label} value={c.label}>
                {c.label} (torch {c.row}, about {(c.approx_mb / 1000).toFixed(1)} GB)
              </option>
            ))}
          </select>
          {ask.ask.model_cache && (
            <fieldset className="flex flex-col gap-1">
              <legend className="font-medium">Where should model downloads go?</legend>
              <p className="text-gray-700 dark:text-gray-300">
                Models are large. Hugging Face and Torch Hub keep them in your home folder, which is on C:
                for most Windows installs. You can change this later under Settings, Model location.
              </p>
              {(
                [
                  [
                    "default",
                    ask.ask.model_cache.already_set
                      ? "Keep what is already set in .env"
                      : `Default (${ask.ask.model_cache.default_dir})`,
                  ],
                  ["self-contained", `Inside this install (${ask.ask.model_cache.self_contained_dir})`],
                  ["custom", "Another folder"],
                ] as [CacheKind, string][]
              ).map(([kind, label]) => (
                <label key={kind} className="flex items-center gap-2">
                  <input
                    type="radio"
                    name="model-cache"
                    checked={ask.cache.kind === kind}
                    onChange={() => setAsk({ ...ask, cache: { ...ask.cache, kind } })}
                  />
                  <span>{label}</span>
                </label>
              ))}
              {ask.cache.kind === "custom" && (
                <input
                  className="px-2 py-1 rounded border border-gray-300 dark:border-gray-700 bg-transparent"
                  placeholder="Absolute folder, e.g. D:\models"
                  aria-label="Model cache folder"
                  value={ask.cache.path}
                  onChange={(e) => setAsk({ ...ask, cache: { ...ask.cache, path: e.target.value } })}
                />
              )}
            </fieldset>
          )}
          <div className="flex gap-2">
            <button
              className={btnPrimary}
              disabled={ask.cache.kind === "custom" && !ask.cache.path.trim()}
              onClick={() => run(ask.ext, "install", ask.pick, ask.cache)}
            >
              {`Install uv and ${ask.ext.name}`}
            </button>
            <button className={btn} onClick={() => {
                setAsk(null);
                setLog([]);
              }}>
              Not now
            </button>
          </div>
        </div>
      )}
      {!ask && (
        <InstallProgress
          steps={steps}
          log={log}
          busy={!!busy}
          onCancel={() => abort.current?.abort()}
          onClose={() => {
            setLog([]);
            setSteps([]);
          }}
        />
      )}
          </div>
        </div>
      )}
    </div>
  );
}
