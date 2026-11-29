import React from "react";
import useLocalStorage from "../hooks/useLocalStorage";
import { useHistory } from "../hooks/useHistory";
import { favorite } from "../functions/favorite";
import { useSeedHelper } from "../functions/results/useSeedHelper";
import { interpolate, type Scope } from "./expr";
import type { EnginePageProps, ExtDef, Json, SchemaAction } from "./types";

/** The state, the data, the history and the actions of the page being drawn. Provided by the EnginePage tag. */
export type Runtime = {
  page: EnginePageProps;
  state: Record<string, any>;
  setPath: (path: string, value: unknown) => void;
  merge: (partial: Record<string, unknown>) => void;
  reset: () => void;
  data: Record<string, unknown>;
  /** pending / error of every ext call, by name: `$run.generate.pending` */
  runs: Record<string, { pending: boolean; error?: string }>;
  history: any[];
  setHistory: React.Dispatch<React.SetStateAction<any[]>>;
  /** The callbacks the host's audio and history components take (favorite, use seed, use parameters). */
  funcs: Record<string, (...a: any[]) => any>;
  callExt: (name: string, scope: Scope, opts?: { state?: Record<string, any>; into?: string }) => Promise<unknown>;
  runAction: (action: SchemaAction | undefined, scope: Scope) => Promise<void>;
};

export const RuntimeContext = React.createContext<Runtime | null>(null);
export const useRuntime = () => React.useContext(RuntimeContext);

// ------------------------------------------------------------ state paths

const BLOCKED = new Set(["__proto__", "constructor", "prototype"]);

export const getPath = (obj: unknown, path: string): unknown => {
  let cur: any = obj;
  for (const seg of path.split(".")) {
    if (cur === null || cur === undefined || typeof cur !== "object" || BLOCKED.has(seg)) return undefined;
    if (!Object.prototype.hasOwnProperty.call(cur, seg)) return undefined;
    cur = cur[seg];
  }
  return cur;
};

/** A copy of `obj` with `path` ("a.b.c") set to `value`. Dotted paths copy only the objects along the way. */
export const setPathIn = <T extends Record<string, any>>(obj: T, path: string, value: unknown): T => {
  const segs = path.split(".");
  if (segs.some((s) => !s || BLOCKED.has(s))) return obj;
  const go = (cur: any, i: number): any => {
    const base = cur && typeof cur === "object" ? cur : {};
    const copy = Array.isArray(base) ? [...base] : { ...base };
    copy[segs[i]] = i === segs.length - 1 ? value : go(base[segs[i]], i + 1);
    return copy;
  };
  return go(obj, 0);
};

/** What an input's change event means as a value, as the host's own `parseFormChange` reads it. */
export const eventValue = (e: { target: { value?: any; type?: string; checked?: boolean } }) =>
  e.target.type === "number" || e.target.type === "range"
    ? Number(e.target.value)
    : e.target.type === "checkbox"
      ? !!e.target.checked
      : e.target.value;

const resolveDeep = (v: Json, scope: Scope): Json => {
  if (typeof v === "string") return interpolate(v, scope) as Json;
  if (Array.isArray(v)) return v.map((x) => resolveDeep(x, scope));
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, resolveDeep(x, scope)]));
  return v;
};

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

// ---------------------------------------------------------------- actions

/** What the actions need from the page that owns them. The hook below wires these to React state; a test wires them to plain variables. */
export type ActionDeps = {
  getPage: () => EnginePageProps;
  getState: () => Record<string, any>;
  setState: (update: (s: Record<string, any>) => Record<string, any>) => void;
  /** Replaces the whole state. */
  replaceState: (s: Record<string, any>) => void;
  defaults: Record<string, any>;
  setHistory: (update: (h: any[]) => any[]) => void;
  setData: (update: (d: Record<string, unknown>) => Record<string, unknown>) => void;
  setRuns: (update: (r: Runtime["runs"]) => Runtime["runs"]) => void;
  fetch: typeof fetch;
};

/** The state changes, the ext calls and the actions of a page, as plain functions. */
export function makeActions(d: ActionDeps) {
  const setPath = (path: string, value: unknown) => d.setState((s) => setPathIn(s, path, value));
  const merge = (partial: Record<string, unknown>) => d.setState((s) => ({ ...s, ...partial }));
  const reset = () => {
    const blank = Object.fromEntries((d.getPage().resetBlank ?? []).map((k) => [k, ""]));
    d.replaceState({ ...d.defaults, ...blank });
  };

  const callExt: Runtime["callExt"] = async (name, scope, opts) => {
    const exts = d.getPage().ext;
    const def: ExtDef | undefined = exts && Object.prototype.hasOwnProperty.call(exts, name) ? exts[name] : undefined;
    if (!def) throw new Error(`the page declares no ext.${name}`);
    const st = opts?.state ?? d.getState();
    const sc: Scope = { ...scope, state: st };
    const url = String(interpolate(def.url, sc) ?? "");
    let body: unknown;
    if (def.body === "state") {
      body = Object.fromEntries(Object.entries(st).filter(([k]) => !(def.omit ?? []).includes(k)));
    } else if (def.body && typeof def.body === "object") {
      body = resolveDeep(def.body, sc);
    }
    const method = def.method ?? (body === undefined ? "GET" : "POST");
    d.setRuns((r) => ({ ...r, [name]: { pending: true } }));
    try {
      const res = await d.fetch(url, { method, body: body === undefined ? undefined : JSON.stringify(body) });
      if (!res.ok) throw new Error(`${name}: ${res.status} ${res.statusText}`.trim());
      const text = await res.text();
      const json = text ? JSON.parse(text) : null;
      const into = opts?.into ?? def.result ?? "none";
      if (into === "history") d.setHistory((h) => [json, ...h]);
      else if (into.startsWith("data:")) d.setData((x) => ({ ...x, [into.slice(5)]: json }));
      d.setRuns((r) => ({ ...r, [name]: { pending: false } }));
      return json;
    } catch (e) {
      d.setRuns((r) => ({ ...r, [name]: { pending: false, error: message(e) } }));
      throw e;
    }
  };

  const runAction: Runtime["runAction"] = async (action, scope) => {
    if (!action) return;
    const a = typeof action === "string" ? { do: action } : action;
    const sc: Scope = { ...scope, state: d.getState() };
    try {
      if (a.do.startsWith("ext:")) await callExt(a.do.slice(4), scope);
      else if (a.do === "state:reset") reset();
      else if (a.do === "state:set") {
        if (typeof a.path === "string") setPath(String(interpolate(a.path, sc)), typeof a.value === "string" ? interpolate(a.value, sc) : a.value);
      } else if (a.do === "state:merge") {
        const v = a.value !== undefined ? resolveDeep(a.value, sc) : undefined;
        if (v && typeof v === "object" && !Array.isArray(v)) merge(v as Record<string, unknown>);
      } else {
        console.warn(`[schema-ui] unknown action "${a.do}"`);
        return;
      }
    } catch (e) {
      // the failure is in $run.<name>.error; the chain stops here
      console.warn("[schema-ui] action failed:", message(e));
      return;
    }
    for (const next of a.then === undefined ? [] : Array.isArray(a.then) ? a.then : [a.then]) await runAction(next, scope);
  };

  return { setPath, merge, reset, callExt, runAction };
}

// ------------------------------------------------------------------ hook

/** Builds the runtime of one page. EnginePage calls it once. */
export function useEnginePageRuntime(page: EnginePageProps): Runtime {
  const defaults = React.useMemo(() => (page.defaults ?? {}) as Record<string, any>, [page.defaults]);
  const [state, setState] = useLocalStorage<Record<string, any>>(page.persist ?? `schema.${page.id}`, defaults, undefined, true);
  const [history, setHistory] = useHistory<any>(page.history ?? page.id);
  const [data, setData] = React.useState<Record<string, unknown>>({});
  const [runs, setRuns] = React.useState<Runtime["runs"]>({});

  // The actions read the newest state and page through refs, so a click never acts on a stale render.
  const stateRef = React.useRef(state);
  stateRef.current = state;
  const pageRef = React.useRef(page);
  pageRef.current = page;

  const actions = React.useMemo(
    () =>
      makeActions({
        getPage: () => pageRef.current,
        getState: () => stateRef.current,
        setState,
        replaceState: setState,
        defaults,
        setHistory,
        setData,
        setRuns,
        fetch: (...a) => fetch(...a),
      }),
    [setState, setHistory, defaults]
  );

  const funcs = React.useMemo(
    () => ({
      favorite: (metadata: any) => (favorite as any)(metadata),
      useSeed: useSeedHelper(setState as any),
      useParameters: (_url: string, entry?: { metadata?: Record<string, any> }) => {
        const params = entry?.metadata;
        if (!params) return;
        setState((s) => ({ ...s, ...params, seed: Number(params.seed) }));
      },
    }),
    [setState]
  );

  return { page, state, data, runs, history, setHistory, funcs, ...actions };
}
