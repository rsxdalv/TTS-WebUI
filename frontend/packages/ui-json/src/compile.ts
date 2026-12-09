/**
 * Turns an authored tree (what the JSX runtime built) into a checked Page.
 *
 * The checks are the point: a page may come from a marketplace, so everything
 * the renderer would otherwise have to trust is verified here, and again by
 * the host when it loads the page (it runs `compile` on the JSON it receives).
 * What is verified:
 *   - every type and prop is in the vocabulary, with the right kind of value
 *   - expressions parse and use only declared names and the allowlisted functions
 *   - `bind` points at declared state, with an initial value the input can show
 *   - calls are `ext:`, `host:` or `logic:`; the host calls are listed in `calls.host`
 *   - no scripts, no off-origin URLs, no classes that cover the host's own UI
 *   - size and depth limits
 */

import {
  type Action,
  type DataSource,
  type Json,
  type Node,
  type Page,
  type PropSpec,
  CALL_SCHEMES,
  LIMITS,
  SCHEMA_VERSION,
  VOCABULARY,
  isKnownType,
} from "./schema";
import { ExprError, RESERVED, type Scope, checkExpr, hasHoles, parseExpr, parseTemplate } from "./expr";

export interface Diagnostic {
  level: "error" | "warning";
  /** Where: `EnginePage/Show[0]/Slider[2]`, with the prop at the end when it is one. */
  path: string;
  message: string;
}

export interface CompileOptions {
  /**
   * The host capabilities this host offers. A page that calls another one does not compile.
   * Leave it out to accept any well-formed name (the page's `calls.host` still lists them).
   */
  hostCapabilities?: readonly string[];
  /**
   * "untrusted" (the default) also refuses classes that can cover the host's own UI (`fixed`, `z-*`).
   * Use "trusted" for a page that ships with the app.
   */
  trust?: "trusted" | "untrusted";
}

export interface CompileResult {
  ok: boolean;
  page?: Page;
  diagnostics: Diagnostic[];
}

const IDENT = /^[A-Za-z_][A-Za-z0-9_]*$/;
const PATH = /^[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z_][A-Za-z0-9_]*)*$/;
const PAGE_ID = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/;
const CALL = /^(ext|host|logic):([A-Za-z_][A-Za-z0-9_.-]{0,63})$/;
const ICON = /^[a-z0-9-]{1,32}$/;
const BLOCKED_SEGMENTS = new Set(["__proto__", "constructor", "prototype"]);

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** Is `url` something a page may show: a path on this origin, or a small inline image? Hosts use it again on values computed at run time. */
export function isSafeUrl(url: string): boolean {
  if (/[\\\u0000-\u001f]/.test(url)) return false;
  if (url.startsWith("/")) return !url.startsWith("//");
  return /^data:image\/(png|jpeg|gif|webp);base64,[A-Za-z0-9+/=]+$/.test(url);
}

/** Why a class string is refused, or "". */
export function classProblem(value: string, trust: "trusted" | "untrusted"): string {
  if (value.length > LIMITS.maxClassLength) return `longer than ${LIMITS.maxClassLength} characters`;
  if (value.includes("{{")) return "classes are static; {{ }} holes are not allowed here";
  if (/url\(|image-set\(|@import|expression\(|javascript:/i.test(value)) return "a class loads something (url(), @import, ...) and could leak data";
  if (trust === "untrusted") {
    for (const c of value.split(/\s+/).filter(Boolean)) {
      const base = c.split(":").pop()!.replace(/^!/, "").replace(/^-/, "");
      if (base === "fixed") return `'${c}' pins an element over the host's own UI`;
      if (/^z-/.test(base)) return `'${c}' sets a stacking order, which could cover the host's own UI`;
    }
  }
  return "";
}

export function compile(root: Node, opts: CompileOptions = {}): CompileResult {
  const trust = opts.trust ?? "untrusted";
  const diagnostics: Diagnostic[] = [];
  const error = (path: string, message: string) => diagnostics.push({ level: "error", path, message });
  const warn = (path: string, message: string) => diagnostics.push({ level: "warning", path, message });
  const done = (page?: Page): CompileResult => ({ ok: !diagnostics.some((d) => d.level === "error"), page, diagnostics });

  if (!isObj(root) || (root as unknown as Node).type !== "EnginePage") {
    error("", "the page's root must be <EnginePage>");
    return done();
  }
  const rootProps: Record<string, unknown> = isObj(root.props) ? root.props : {};

  // ---- header
  const rootPath = "EnginePage";
  const jsonProblem = (v: unknown, depth = 0): string => {
    if (depth > LIMITS.maxDepth) return "nested too deeply";
    if (v === null || typeof v === "string" || typeof v === "boolean") return "";
    if (typeof v === "number") return Number.isFinite(v) ? "" : "numbers must be finite";
    if (typeof v === "function") return "a function: pages hold no code, use an action string like 'ext:name'";
    if (Array.isArray(v)) {
      for (const x of v) {
        const p = jsonProblem(x, depth + 1);
        if (p) return p;
      }
      return "";
    }
    if (isObj(v)) {
      for (const [k, x] of Object.entries(v)) {
        if (BLOCKED_SEGMENTS.has(k)) return `the key '${k}' is not allowed`;
        const p = jsonProblem(x, depth + 1);
        if (p) return p;
      }
      return "";
    }
    return `${typeof v} is not JSON`;
  };

  const pageId = rootProps.id;
  if (typeof pageId !== "string" || !PAGE_ID.test(pageId)) error(`${rootPath} (id)`, "id must be 1-64 characters: letters, digits, '.', '_' or '-'");
  const title = rootProps.title;
  if (typeof title !== "string" || !title.trim()) error(`${rootPath} (title)`, "title is required");

  const state: Record<string, Json> = {};
  const rawState = rootProps.state ?? {};
  if (!isObj(rawState)) error(`${rootPath} (state)`, "state must be an object of initial values");
  else {
    for (const [k, v] of Object.entries(rawState)) {
      if (!IDENT.test(k) || RESERVED.has(k) || BLOCKED_SEGMENTS.has(k)) error(`${rootPath} (state.${k})`, `'${k}' cannot be a state field name`);
      const p = jsonProblem(v);
      if (p) error(`${rootPath} (state.${k})`, p);
      else state[k] = v as Json;
    }
  }
  const stateKeys = new Set(Object.keys(state));

  let history: string | undefined;
  if (rootProps.history !== undefined) {
    if (typeof rootProps.history !== "string" || !PAGE_ID.test(rootProps.history)) error(`${rootPath} (history)`, "history must be a name like 'tortoise'");
    else history = rootProps.history;
  }
  let output: string | undefined;
  if (rootProps.output !== undefined) {
    if (typeof rootProps.output !== "string" || !PATH.test(rootProps.output) || !stateKeys.has(rootProps.output.split(".")[0])) {
      error(`${rootPath} (output)`, "output must name a declared state field");
    } else output = rootProps.output;
  }
  for (const k of Object.keys(rootProps)) {
    if (!["id", "title", "state", "history", "output"].includes(k)) error(`${rootPath} (${k})`, `unknown prop '${k}'`);
  }

  // ---- calls
  const calls = { ext: new Set<string>(), host: new Set<string>(), logic: new Set<string>() };
  const noteCall = (path: string, call: string, allowed: readonly string[]): boolean => {
    const m = CALL.exec(call);
    if (!m) {
      error(path, `'${call}' is not a call: write ext:<name>, host:<capability> or logic:<name>`);
      return false;
    }
    const scheme = m[1] as (typeof CALL_SCHEMES)[number];
    if (!allowed.includes(scheme)) {
      error(path, `'${scheme}:' is not allowed here`);
      return false;
    }
    if (scheme === "host" && opts.hostCapabilities && !opts.hostCapabilities.includes(m[2])) {
      error(path, `this host has no capability '${m[2]}'`);
      return false;
    }
    calls[scheme].add(m[2]);
    return true;
  };

  // ---- pass 1: the <Data> sources, wherever they sit
  const data: Record<string, DataSource> = {};
  const dataIds = new Set<string>();
  const collectData = (n: unknown, path: string, inFor: boolean): void => {
    if (!isObj(n) || !Array.isArray((n as unknown as Node).children)) return;
    (n.children as unknown[]).forEach((c, i) => {
      if (!isObj(c)) return;
      const t = c.type as string;
      const p = `${path}/${t}[${i}]`;
      if (t === "Data") {
        const props: Record<string, unknown> = isObj(c.props) ? c.props : {};
        if (inFor) error(p, "<Data> cannot sit inside <For>: it is fetched once for the page");
        const id = props.id;
        if (typeof id !== "string" || !IDENT.test(id) || RESERVED.has(id)) {
          error(`${p} (id)`, "id must be a plain name like 'voices'");
          return;
        }
        if (dataIds.has(id)) {
          error(`${p} (id)`, `<Data id="${id}"> appears twice`);
          return;
        }
        dataIds.add(id);
        const source = props.source;
        if (typeof source !== "string" || !noteCall(`${p} (source)`, source, ["ext", "host"])) return;
        const entry: DataSource = { source };
        if (props.deps !== undefined) {
          if (!Array.isArray(props.deps) || props.deps.some((d) => typeof d !== "string" || !stateKeys.has(d))) {
            error(`${p} (deps)`, "deps must be an array of declared state fields");
          } else entry.deps = props.deps as string[];
        }
        data[id] = entry;
        for (const k of Object.keys(props)) if (!["id", "source", "deps"].includes(k)) error(`${p} (${k})`, `unknown prop '${k}'`);
      } else collectData(c, p, inFor || t === "For");
    });
  };
  collectData(root, rootPath, false);

  // ---- pass 2: everything else
  let nodeCount = 0;
  // <HyperParameters> draws the host's Generate button, which calls the page's own ext:generate.
  let usesHyperParameters = false;
  const nodeIsh = (n: unknown): n is Node => isObj(n) && typeof n.type === "string";

  const exprProblem = (src: string, scope: Scope): string => {
    try {
      const errs = checkExpr(parseExpr(src), scope);
      return errs[0] ?? "";
    } catch (e) {
      if (e instanceof ExprError) return `${e.message} (at ${e.pos} in '${src}')`;
      throw e;
    }
  };
  const templateProblem = (src: string, scope: Scope): string => {
    try {
      for (const part of parseTemplate(src)) {
        if (typeof part === "string") continue;
        const errs = checkExpr(part, scope);
        if (errs.length) return errs[0];
      }
      return "";
    } catch (e) {
      if (e instanceof ExprError) return `${e.message} (at ${e.pos} in '${src}')`;
      throw e;
    }
  };

  /** Resolves a state path against the initial values: undefined when it leaves what is declared. */
  const initialOf = (p: string): Json | undefined => {
    let cur: Json | undefined = state[p.split(".")[0]];
    for (const seg of p.split(".").slice(1)) {
      if (!isObj(cur) || !Object.prototype.hasOwnProperty.call(cur, seg)) return undefined;
      cur = (cur as Record<string, Json>)[seg];
    }
    return cur;
  };

  const normAction = (v: unknown, path: string, scope: Scope, depth = 0): Action | undefined => {
    if (depth > 8) {
      error(path, "actions nested too deeply");
      return undefined;
    }
    if (typeof v === "string") return noteCall(path, v, ["ext", "host", "logic"]) ? { call: v } : undefined;
    if (Array.isArray(v)) {
      // an action after the first (in a list, or in `then`) may read `result`: the answer of the one before it
      const chained = { ...scope, locals: new Set([...scope.locals, "result"]) };
      const list = v.map((x, i) => normAction(x, path, i === 0 ? scope : chained, depth + 1));
      if (!v.length) {
        error(path, "an empty list of actions");
        return undefined;
      }
      if (list.some((a) => !a)) return undefined;
      const [first, ...rest] = list as Action[];
      return rest.length ? { ...first, then: [...(first.then ?? []), ...rest] } : first;
    }
    if (!isObj(v) || typeof v.call !== "string") {
      error(path, "an action is 'ext:name', 'host:capability', 'logic:name', or { call, args?, then? }");
      return undefined;
    }
    for (const k of Object.keys(v)) if (!["call", "args", "then"].includes(k)) error(path, `unknown action key '${k}'`);
    if (!noteCall(path, v.call, ["ext", "host", "logic"])) return undefined;
    const out: Action = { call: v.call };
    if (v.args !== undefined) {
      if (!isObj(v.args)) error(path, "args must be an object of argument name -> expression");
      else {
        out.args = {};
        for (const [k, x] of Object.entries(v.args)) {
          if (!IDENT.test(k)) error(path, `'${k}' is not a valid argument name`);
          else if (typeof x !== "string") error(path, `args.${k} must be an expression string`);
          else {
            const p = exprProblem(x, scope);
            if (p) error(`${path} (args.${k})`, p);
            else out.args[k] = x;
          }
        }
      }
    }
    if (v.then !== undefined) {
      const thens = Array.isArray(v.then) ? v.then : [v.then];
      const chained = { ...scope, locals: new Set([...scope.locals, "result"]) };
      const list = thens.map((x) => normAction(x, path, chained, depth + 1));
      if (list.every(Boolean)) out.then = list as Action[];
    }
    return out;
  };

  const checkProp = (type: string, name: string, value: unknown, spec: PropSpec, path: string, scope: Scope): Json | undefined => {
    const at = `${path} (${name})`;
    const bad = (m: string): undefined => {
      error(at, m);
      return undefined;
    };
    const j = jsonProblem(value);
    if (j) return bad(j);
    switch (spec.kind) {
      case "string":
        return typeof value === "string" ? value : bad("must be a string");
      case "number": {
        if (typeof value !== "number" || !Number.isFinite(value)) return bad("must be a number");
        if (spec.integer && !Number.isInteger(value)) return bad("must be a whole number");
        if ((spec.min !== undefined && value < spec.min) || (spec.max !== undefined && value > spec.max)) {
          return bad(`must be between ${spec.min ?? "-infinity"} and ${spec.max ?? "infinity"}`);
        }
        return value;
      }
      case "icon":
        return typeof value === "string" && ICON.test(value) ? value : bad("must be a lucide icon name in kebab-case, like 'cpu' or 'server-off'");
      case "boolean":
        return typeof value === "boolean" ? value : bad("must be true or false");
      case "enum":
        return typeof value === "string" && spec.values!.includes(value) ? value : bad(`must be one of ${spec.values!.join(", ")}`);
      case "json": {
        if (type === "History" && name === "filter") {
          if (!Array.isArray(value) || value.some((x) => typeof x !== "string")) return bad("filter must be an array of names");
        }
        return value as Json;
      }
      case "expr": {
        if (typeof value !== "string") return bad("must be an expression string");
        const p = exprProblem(value, scope);
        return p ? bad(p) : value;
      }
      case "template": {
        if (typeof value !== "string") return bad("must be a string");
        const p = hasHoles(value) ? templateProblem(value, scope) : "";
        return p ? bad(p) : value;
      }
      case "path": {
        if (typeof value !== "string" || !PATH.test(value)) return bad("must name a state field, like 'temperature' or 'speaker.id'");
        const segs = value.split(".");
        if (segs.some((s) => BLOCKED_SEGMENTS.has(s))) return bad(`'${value}' is not allowed`);
        if (scope.locals.has(segs[0])) return bad(`'${segs[0]}' is a loop variable; bind to a state field`);
        if (!stateKeys.has(segs[0])) return bad(`'${segs[0]}' is not declared in <EnginePage state>`);
        return value;
      }
      case "ident": {
        if (typeof value !== "string" || !IDENT.test(value) || RESERVED.has(value)) return bad("must be a plain name like 'item'");
        return value;
      }
      case "action": {
        const a = normAction(value, at, scope);
        return a as unknown as Json | undefined;
      }
      case "class": {
        if (typeof value !== "string") return bad("must be a string");
        const p = classProblem(value, trust);
        return p ? bad(p) : value;
      }
      case "url": {
        if (typeof value !== "string") return bad("must be a string");
        if (hasHoles(value)) {
          const p = templateProblem(value, scope);
          if (p) return bad(p);
          if (!value.startsWith("/") || value.startsWith("//")) return bad("a url with {{ }} must start with a single '/': pages may only point at this origin");
          return value;
        }
        return isSafeUrl(value) ? value : bad("pages may only point at this origin (a path starting with '/') or a small inline image");
      }
      case "options": {
        if (typeof value === "string") {
          const p = exprProblem(value, scope);
          return p ? bad(p) : value;
        }
        if (!Array.isArray(value)) return bad("must be an array of strings or { value, label }, or an expression that gives one");
        for (const o of value) {
          const ok =
            typeof o === "string" ||
            (isObj(o) &&
              (typeof o.value === "string" || typeof o.value === "number") &&
              (o.label === undefined || typeof o.label === "string") &&
              (o.icon === undefined || (typeof o.icon === "string" && ICON.test(o.icon))) &&
              Object.keys(o).every((k) => ["value", "label", "icon"].includes(k)));
          if (!ok) return bad("an option is a string or { value, label?, icon? } (icon: a lucide name like 'cpu')");
        }
        return value as Json;
      }
    }
  };

  /** What the initial value of the bound field must look like for this input. */
  const bindShape: Record<string, "number" | "string" | "boolean"> = {
    Slider: "number",
    NumberInput: "number",
    TextInput: "string",
    TextArea: "string",
    Toggle: "boolean",
  };

  const checkNode = (n: unknown, path: string, parent: string, scope: Scope, depth: number): Node | string | undefined => {
    if (typeof n === "string") return n;
    if (!nodeIsh(n)) {
      error(path, "a child must be a node or text");
      return undefined;
    }
    if (++nodeCount > LIMITS.maxNodes) {
      if (nodeCount === LIMITS.maxNodes + 1) error(path, `more than ${LIMITS.maxNodes} nodes`);
      return undefined;
    }
    if (depth > LIMITS.maxDepth) {
      error(path, `nested deeper than ${LIMITS.maxDepth}`);
      return undefined;
    }
    const type = n.type;
    if (type === "Data") return undefined; // hoisted in pass 1
    if (type === "HyperParameters") usesHyperParameters = true;
    if (type === "EnginePage") {
      error(path, "<EnginePage> can only be the root");
      return undefined;
    }
    if (!isKnownType(type)) {
      error(path, `unknown element <${type}>. Use a layout tag (div, span, ...) or one of the host components`);
      return undefined;
    }
    const spec = VOCABULARY[type];
    if (spec.parent && spec.parent !== parent) error(path, `<${type}> only goes directly inside <${spec.parent}>`);

    // props
    const rawProps: Record<string, unknown> = isObj(n.props) ? n.props : {};
    const props: Record<string, Json> = {};
    for (const [k, v] of Object.entries(rawProps)) {
      if (v === undefined) continue;
      const ps = spec.props[k];
      if (!ps) {
        error(
          `${path} (${k})`,
          /^on[A-Z]/.test(k) || /^on[a-z]/.test(k)
            ? `unknown prop '${k}' on <${type}>: pages hold no code, so event handlers are actions like onClick="ext:name" on the components that have them`
            : `unknown prop '${k}' on <${type}>`,
        );
        continue;
      }
      const out = checkProp(type, k, v, ps, path, scope);
      if (out !== undefined) props[k] = out;
    }
    for (const [k, ps] of Object.entries(spec.props)) {
      if (ps.required && rawProps[k] === undefined) error(path, `<${type}> needs '${k}'`);
    }

    // input specifics
    if (spec.group === "input" && typeof props.bind === "string") {
      const want = bindShape[type];
      const init = initialOf(props.bind);
      // a NumberInput may start empty (null): an empty number box, as Gradio's own number field starts when it has no value
      if (want && init !== undefined && typeof init !== want && !(type === "NumberInput" && init === null)) {
        error(`${path} (bind)`, `'${props.bind}' starts as ${JSON.stringify(init)}, but <${type}> needs ${want === "number" ? "a number" : want === "string" ? "text" : "true or false"}`);
      }
      if (want && init === undefined && !props.bind.includes(".")) error(`${path} (bind)`, `'${props.bind}' has no initial value in <EnginePage state>`);
    }
    if ((type === "Slider" || type === "NumberInput") && typeof props.min === "number" && typeof props.max === "number" && props.min > props.max) {
      error(path, "min is bigger than max");
    }
    if ((type === "Slider" || type === "NumberInput") && typeof props.step === "number" && props.step <= 0) error(`${path} (step)`, "step must be above 0");
    if (type === "For" && props.as !== undefined && props.as === props.index) error(`${path} (index)`, "index and as must be different names");

    // scope for the children
    let childScope = scope;
    if (type === "For" && typeof props.as === "string") {
      const locals = new Set(scope.locals);
      if (stateKeys.has(props.as)) warn(`${path} (as)`, `'${props.as}' hides the state field of the same name inside this loop`);
      locals.add(props.as);
      if (typeof props.index === "string") locals.add(props.index);
      childScope = { ...scope, locals };
    }

    // children
    const out: Node = { type };
    if (Object.keys(props).length) out.props = props;
    const kids = Array.isArray(n.children) ? n.children : [];
    const children: Array<Node | string> = [];
    let defaults = 0;
    const tabIds = new Set<string>();
    kids.forEach((c, i) => {
      const cp = typeof c === "string" ? `${path}/"${c.slice(0, 20)}"` : `${path}/${isObj(c) ? String(c.type) : "?"}[${i}]`;
      if (typeof c === "string") {
        if (spec.children === "none") return error(cp, `<${type}> takes no children`);
        if (Array.isArray(spec.children)) {
          if (c.trim()) error(cp, `<${type}> only holds ${spec.children.map((x) => `<${x}>`).join(" and ")}, not text`);
          return;
        }
        const p = hasHoles(c) ? templateProblem(c, childScope) : "";
        if (p) error(cp, p);
        else children.push(c);
        return;
      }
      if (spec.children === "none") return error(cp, `<${type}> takes no children`);
      if (Array.isArray(spec.children) && isObj(c) && !spec.children.includes(String(c.type))) {
        return error(cp, `<${type}> only holds ${spec.children.map((x) => `<${x}>`).join(" and ")}`);
      }
      if (isObj(c) && c.type === "Default" && ++defaults > 1) error(cp, "only one <Default>");
      if (isObj(c) && c.type === "Tab" && isObj(c.props) && typeof c.props.id === "string") {
        if (tabIds.has(c.props.id)) error(cp, `<Tab id="${c.props.id}"> appears twice`);
        tabIds.add(c.props.id);
      }
      const r = checkNode(c, cp, type, childScope, depth + 1);
      if (r !== undefined) children.push(r);
    });
    if (children.length) out.children = children;
    return out;
  };

  const baseScope: Scope = { state: stateKeys, data: dataIds, locals: new Set() };
  const rootChildren: Array<Node | string> = [];
  (Array.isArray(root.children) ? root.children : []).forEach((c, i) => {
    const cp = typeof c === "string" ? `${rootPath}/"${c.slice(0, 20)}"` : `${rootPath}/${isObj(c) ? String((c as Node).type) : "?"}[${i}]`;
    if (typeof c === "string") {
      const p = hasHoles(c) ? templateProblem(c, baseScope) : "";
      if (p) error(cp, p);
      else rootChildren.push(c);
      return;
    }
    const r = checkNode(c, cp, "EnginePage", baseScope, 1);
    if (r !== undefined) rootChildren.push(r);
  });

  if (usesHyperParameters) calls.ext.add("generate");

  const page: Page = {
    schema: SCHEMA_VERSION,
    id: typeof pageId === "string" ? pageId : "",
    title: typeof title === "string" ? title : "",
    state,
    ...(history ? { history } : {}),
    ...(output ? { output } : {}),
    data,
    calls: { ext: [...calls.ext].sort(), host: [...calls.host].sort(), logic: [...calls.logic].sort() },
    root: { type: "div", ...(rootChildren.length ? { children: rootChildren } : {}) },
  };
  const bytes = JSON.stringify(page).length;
  if (bytes > LIMITS.maxBytes) error("", `the page is ${bytes} bytes; the limit is ${LIMITS.maxBytes}`);
  return done(page);
}

/** A page as the JSON file an extension publishes. */
export const serializePage = (page: Page): string => JSON.stringify(page, null, 2) + "\n";

/** Checks a page that arrived as JSON (from a marketplace, an extension's /ui) by compiling it again. */
export function checkPageJson(json: unknown, opts: CompileOptions = {}): CompileResult {
  if (!isObj(json) || json.schema !== SCHEMA_VERSION) {
    return { ok: false, diagnostics: [{ level: "error", path: "", message: `not a schema ${SCHEMA_VERSION} page` }] };
  }
  const j = json as unknown as Page;
  // Re-wrap it as the authored form, so the same checks run on what the renderer will draw.
  const data: Node[] = Object.entries(j.data ?? {}).map(([id, d]) => ({ type: "Data", props: { id, source: d.source, ...(d.deps ? { deps: d.deps } : {}) } }));
  const rootChildren = Array.isArray(j.root?.children) ? j.root.children : [];
  const wrapped: Node = {
    type: "EnginePage",
    props: { id: j.id, title: j.title, state: j.state, ...(j.history ? { history: j.history } : {}), ...(j.output ? { output: j.output } : {}) },
    children: [...data, ...rootChildren],
  };
  return compile(wrapped, opts);
}
