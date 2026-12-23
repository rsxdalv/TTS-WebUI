import React from "react";
import useLocalStorage from "../hooks/useLocalStorage";
import { useHistory } from "../hooks/useHistory";
import { favorite } from "../functions/favorite";
import { gradioFetch } from "../functions/gradioProgress";
import { useSeedHelper } from "../functions/results/useSeedHelper";
import { splitAndRecombineText } from "../data/split-and-recombine";
import { ev } from "./eval";
import { HOST_CAPABILITIES, type LogicHost, type PageOptions } from "./host";
import type { Action, EvalContext, Page } from "./contract";

/** The state, the data, the history and the actions of the page being drawn. */
export type Runtime = {
  page: Page;
  options: PageOptions;
  state: Record<string, any>;
  data: Record<string, unknown>;
  /** `$logic.<name>` values from the page's sandboxed logic, when the host started one. */
  logic: Record<string, unknown>;
  history: any[];
  setHistory: React.Dispatch<React.SetStateAction<any[]>>;
  /** The callbacks the host's audio and history components take (favorite, use seed, use parameters). */
  funcs: Record<string, (...a: any[]) => any>;
  /** The last failed call or action, as text; "" when the last one worked. */
  error: string;
  /** Actions started by the page's own buttons are running. (<HyperParameters> shows its own runs.) */
  busy: boolean;
  /** "Send to" entries of this page itself, hidden from its own audio menus (the History tag's `filter`). */
  sendToFilter: string[];
  setPath: (path: string, value: unknown) => void;
  runAction: (action: unknown, locals?: Record<string, unknown>) => Promise<void>;
  /** Calls `ext:generate` and puts its result first in the history (the host's Generate button does this). */
  generate: (state?: Record<string, any>) => Promise<unknown>;
  /** Loads `$data.<id>` from the page's declared source. */
  loadData: (id: string) => Promise<void>;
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

/** A copy of `obj` with `path` ("a.b.c") set to `value`. Only the objects and lists along the way are copied. */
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

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

// ---------------------------------------------------------------- actions

/** What the actions need from the page that owns them. The hook below wires these to React state; a test wires them to plain variables. */
export type ActionDeps = {
  page: Page;
  options: PageOptions;
  getState: () => Record<string, any>;
  getData: () => Record<string, unknown>;
  /** The page's sandboxed logic, once the host has started it. */
  getLogic?: () => LogicHost | undefined;
  setState: (update: (s: Record<string, any>) => Record<string, any>) => void;
  /** Replaces the whole state. */
  replaceState: (s: Record<string, any>) => void;
  setHistory: (update: (h: any[]) => any[]) => void;
  setData: (update: (d: Record<string, unknown>) => Record<string, unknown>) => void;
  setError: (message: string) => void;
  /** +1 when a button's or an input's actions start, -1 when they are done. */
  setRunning?: (change: 1 | -1) => void;
  fetch: typeof fetch;
};

/** "ext:x", { call, args?, then? } or a list of those, as a list of actions. */
export const normalizeActions = (a: unknown): Action[] =>
  Array.isArray(a) ? a.flatMap(normalizeActions) : typeof a === "string" ? [{ call: a }] : isObj(a) && typeof a.call === "string" ? [a as unknown as Action] : [];

/** The state changes, the calls and the actions of a page, as plain functions. */
export function makeActions(d: ActionDeps) {
  const { page, options } = d;
  const declared = new Set(Object.keys(page.state ?? {}));
  const ctxOf = (locals?: Record<string, unknown>): EvalContext => ({ state: d.getState(), data: d.getData(), logic: d.getLogic?.()?.values(), locals });

  const setPath = (path: string, value: unknown) => d.setState((s) => setPathIn(s, path, value));

  /** Calls `ext:<fn>` on the endpoint the host maps it to, and applies what comes back. Returns the answer. */
  const callExt = async (fn: string, body?: Record<string, unknown>): Promise<unknown> => {
    if (!page.calls.ext.includes(fn)) throw new Error(`the page does not list ext:${fn}`);
    const ep = options.resolveExt(fn);
    if (!ep) throw new Error(`no endpoint for ext:${fn}`);
    const method = ep.method ?? "POST";
    // The app's own engines take a missing field, not a null one (the built-in pages send undefined as nothing).
    const sent = Object.fromEntries(Object.entries(body ?? d.getState()).filter(([k, v]) => !(ep.omit ?? []).includes(k) && !(ep.legacy && v === null)));
    const res = await d.fetch(ep.url, { method, body: method === "GET" ? undefined : JSON.stringify(sent) });
    if (!res.ok) {
      // The host's engine routes say what the engine said in a header (URL-encoded).
      const said = res.headers?.get("X-Engine-Error");
      throw new Error(`ext:${fn}: ${said ? decodeURIComponent(said) : `${res.status} ${res.statusText}`}`.trim());
    }
    const text = await res.text();
    const json: unknown = text ? JSON.parse(text) : null;
    if (ep.legacy) return { history: json };
    applyEnvelope(json);
    return json;
  };

  /** An answer that is an envelope `{ state?, output?, history? }` patches the declared state fields and the output field. */
  const applyEnvelope = (json: unknown) => {
    if (isObj(json) && ("state" in json || "output" in json || "history" in json)) {
      if (isObj(json.state)) {
        const patch = Object.fromEntries(Object.entries(json.state).filter(([k]) => declared.has(k)));
        d.setState((s) => ({ ...s, ...patch }));
      }
      if ("output" in json && page.output) setPath(page.output, json.output);
    }
  };

  /** What `host:history.add` adds for an answer: its `history` field, or the answer itself. */
  const historyItem = (answer: unknown) => (isObj(answer) && "history" in answer ? answer.history : answer);

  /** Puts an item first in the history; a list (one entry per chunk, as Tortoise answers) adds each entry, in order. */
  const addHistory = (item: unknown) => {
    if (item === null || item === undefined) return;
    d.setHistory((h) => (Array.isArray(item) ? [...item, ...h] : [item, ...h]));
  };

  const generate = async (state?: Record<string, any>) => {
    const answer = await callExt("generate", state);
    const item = historyItem(answer);
    addHistory(item);
    return item;
  };

  const runOne = async (a: Action, locals: Record<string, unknown> | undefined, prev: unknown): Promise<unknown> => {
    const at = a.call.indexOf(":");
    const scheme = a.call.slice(0, at);
    const name = a.call.slice(at + 1);
    // `result` is the answer of the action before this one in the chain (the first action of a chain has none)
    const here = prev === undefined ? locals : { ...locals, result: prev };
    const args = a.args ? Object.fromEntries(Object.entries(a.args).map(([k, src]) => [k, ev(src, ctxOf(here))])) : undefined;
    if (scheme === "ext") return callExt(name, args);
    if (scheme === "host") {
      if (!(HOST_CAPABILITIES as readonly string[]).includes(name)) throw new Error(`this host has no capability host:${name}`);
      if (!page.calls.host.includes(name)) throw new Error(`the page does not list host:${name}`);
      switch (name) {
        case "history.add": {
          const item = args && "item" in args ? args.item : historyItem(prev);
          addHistory(item);
          return item;
        }
        case "history.clear":
          d.setHistory(() => []);
          return null;
        case "state.patch": {
          const patch = Object.fromEntries(Object.entries(args ?? {}).filter(([k]) => declared.has(k)));
          d.setState((s) => ({ ...s, ...patch }));
          return patch;
        }
        case "state.reset":
          d.replaceState({ ...(page.state as Record<string, any>) });
          return null;
        case "text.split": {
          const field = typeof args?.field === "string" ? args.field : "";
          if (!declared.has(field)) throw new Error(`host:text.split: "${field}" is not a field of this page`);
          const text = d.getState()[field];
          if (typeof text !== "string") throw new Error(`host:text.split: "${field}" is not text`);
          const split = splitAndRecombineText(text).join("\n");
          d.setState((s) => ({ ...s, [field]: split }));
          return null;
        }
      }
    }
    if (scheme === "logic") {
      if (!page.calls.logic.includes(name)) throw new Error(`the page does not list logic:${name}`);
      const logic = d.getLogic?.();
      if (!logic) throw new Error("this page needs sandboxed logic, which this host did not start");
      const answer = await logic.call(name, args ?? d.getState());
      applyEnvelope(answer);
      return answer;
    }
    throw new Error(`${a.call}: unknown kind of call`);
  };

  const runChain = async (actions: Action[], locals: Record<string, unknown> | undefined, prev: unknown): Promise<void> => {
    for (const a of actions) {
      const result = await runOne(a, locals, prev);
      if (a.then) await runChain(normalizeActions(a.then), locals, result);
    }
  };

  /** Runs an action (or a list). A failing step stops its chain; the failure is reported through setError, never thrown. */
  const runAction = async (action: unknown, locals?: Record<string, unknown>) => {
    const actions = normalizeActions(action);
    if (!actions.length) return;
    d.setError("");
    d.setRunning?.(1);
    try {
      await runChain(actions, locals, undefined);
    } catch (e) {
      d.setError(message(e));
      console.warn("[schema-ui] action failed:", message(e));
    } finally {
      d.setRunning?.(-1);
    }
  };

  /** Fills `$data.<id>` from the page's declared source. Only `ext:` sources load; a `host:` one has no provider yet. */
  const loadData = async (id: string) => {
    const spec = page.data?.[id];
    if (!spec) return;
    const [scheme, name] = [spec.source.slice(0, spec.source.indexOf(":")), spec.source.slice(spec.source.indexOf(":") + 1)];
    if (scheme !== "ext") {
      d.setError(`data "${id}": this host has no provider for ${spec.source}`);
      return;
    }
    try {
      const state = d.getState();
      const answer = await callExt(name, Object.fromEntries((spec.deps ?? []).map((k) => [k, state[k]])));
      d.setData((x) => ({ ...x, [id]: answer }));
    } catch (e) {
      d.setError(message(e));
    }
  };

  return { setPath, callExt, generate, runAction, loadData };
}

// ------------------------------------------------------------------ hook

const NO_VALUES: Record<string, unknown> = {};
/** Page state that is not saved with the page's settings: a field with one of these names holds a secret. */
const NEVER_STORED = ["token"];

/** Builds the runtime of one page. */
export function useEnginePageRuntime(page: Page, options: PageOptions) {
  const initial = React.useMemo(() => page.state as Record<string, any>, [page]);
  const [state, setStateRaw] = useLocalStorage<Record<string, any>>(options.persist ?? `schema.${page.id}`, initial, undefined, true, NEVER_STORED);
  const [history, setHistory] = useHistory<any>(page.history ?? page.id);
  const [data, setData] = React.useState<Record<string, unknown>>({});
  const [error, setError] = React.useState("");
  const [running, setRunningCount] = React.useState(0);

  // The sandbox starts when the page opens and stops when it closes (an effect, so React's double mount in
  // development stops the first one and starts a second).
  const [logicHost, setLogicHost] = React.useState<LogicHost | undefined>();
  React.useEffect(() => {
    const host = options.createLogic?.(page);
    setLogicHost(host);
    return () => {
      host?.dispose();
      setLogicHost(undefined);
    };
  }, [page, options]);
  const logicRef = React.useRef(logicHost);
  logicRef.current = logicHost;
  const logic = React.useSyncExternalStore(
    React.useCallback((listener: () => void) => logicHost?.subscribe(listener) ?? (() => {}), [logicHost]),
    () => logicHost?.values() ?? NO_VALUES,
    () => NO_VALUES
  );

  // The actions read the newest state through refs, so a click never acts on a stale render, and the input that
  // runs an `onChange` action has already changed the state the action reads.
  const stateRef = React.useRef(state);
  stateRef.current = state;
  const dataRef = React.useRef(data);
  dataRef.current = data;

  const actions = React.useMemo(
    () =>
      makeActions({
        page,
        options,
        getState: () => stateRef.current,
        getData: () => dataRef.current,
        getLogic: () => logicRef.current,
        setState: (u) => {
          stateRef.current = u(stateRef.current);
          setStateRaw(u);
        },
        replaceState: (s) => {
          stateRef.current = s;
          setStateRaw(s);
        },
        setHistory,
        setData,
        setError,
        setRunning: (change) => setRunningCount((n) => n + change),
        fetch: ((url: string, init?: RequestInit) => gradioFetch(url, init)) as typeof fetch,
      }),
    [page, options, setStateRaw, setHistory]
  );

  const funcs = React.useMemo(
    () => ({
      favorite: (metadata: any) => (favorite as any)(metadata),
      useSeed: useSeedHelper(setStateRaw as any),
      useParameters: (_url: string, entry?: { metadata?: Record<string, any> }) => {
        const params = entry?.metadata;
        if (!params) return;
        // Only the page's own fields: an answer's metadata may carry keys the page never declared (Magnet's version, hash, model),
        // and the state is what Generate sends, so a stray key would make the engine refuse the next request.
        const own = Object.fromEntries(Object.entries(params).filter(([k]) => k in (page.state ?? {})));
        setStateRaw((s) => ({ ...s, ...own, ...("seed" in own ? { seed: Number(own.seed) } : {}) }));
      },
    }),
    [setStateRaw, page]
  );

  const sendToFilter = React.useMemo(() => findHistoryFilter(page.root), [page]);

  const runtime: Runtime = { page, options, state, data, logic, history, setHistory, funcs, error, busy: running > 0, sendToFilter, setPath: actions.setPath, runAction: actions.runAction, generate: actions.generate, loadData: actions.loadData };
  return runtime;
}

/** The `filter` of the first <History> in the tree: the page's own "send to" entries. */
function findHistoryFilter(node: unknown): string[] {
  if (!isObj(node)) return [];
  if (node.type === "History" && isObj(node.props) && Array.isArray(node.props.filter)) return node.props.filter.map(String);
  for (const c of Array.isArray(node.children) ? node.children : []) {
    const f = findHistoryFilter(c);
    if (f.length) return f;
  }
  return [];
}
