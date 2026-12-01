/**
 * The page format an extension publishes (schema version 1).
 *
 * A page is data: a tree of nodes drawn by the host's own components, plus the
 * state, data sources and calls it needs. The host renders it; nothing in it is
 * code. See ../README.md for the contract and the trust rules.
 */

export const SCHEMA_VERSION = 1 as const;

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };

/** One element of the tree. Props are JSON; which props are expressions, actions, ... is the vocabulary's call. */
export interface Node {
  type: string;
  props?: Record<string, Json>;
  children?: Array<Node | string>;
}

/** A call the page can make, normalised: "ext:generate" is { call: "ext:generate" }. */
export interface Action {
  /** `ext:<fn>` (the extension's backend), `host:<capability>` (needs a permission) or `logic:<fn>` (the sandboxed logic). */
  call: string;
  /** Argument name -> expression. Without args the call gets the whole state. */
  args?: Record<string, string>;
  /** Actions run after this one succeeds. */
  then?: Action[];
}

/** A named value the host fetches for the page: read as `$data.<id>`. */
export interface DataSource {
  /** `ext:<fn>` or `host:<capability>`. */
  source: string;
  /** State fields whose change refetches it. */
  deps?: string[];
}

export interface Page {
  schema: typeof SCHEMA_VERSION;
  id: string;
  title: string;
  /** Declared state with its initial values: the only names bare identifiers in expressions may use. */
  state: Record<string, Json>;
  /** The history list the page's generations go to, and "send to" targets are drawn from. */
  history?: string;
  /** What `<AudioOutput>` shows when it has no value of its own: a state field. */
  output?: string;
  data: Record<string, DataSource>;
  /** What the page calls, for the install prompt: host capabilities need the user's yes. */
  calls: { ext: string[]; host: string[]; logic: string[] };
  root: Node;
}

// ---------------------------------------------------------------- vocabulary

/**
 * The kinds of prop value the compiler checks.
 *  expr      an expression string (see expr.ts)
 *  template  text with {{expression}} holes
 *  path      a state field (`seed`, `speaker.id`) the input writes to
 *  ident     a new name (loop variable, data id)
 *  action    "ext:fn" | "host:cap" | "logic:fn" | { call, args?, then? } | an array of those
 *  class     Tailwind classes, static
 *  url       a same-origin path or a data URI; never a scheme with a host
 *  options   an array of strings or { value, label?, icon? }, or an expression string that gives one
 *  icon      a lucide icon name in kebab-case ("cpu", "server-off"): only the shape is checked, the host
 *            owns the list of names it draws and shows nothing for an unknown one
 *  enum      one of `values`
 *  string, number, boolean, json
 */
export type PropKind =
  | "expr"
  | "template"
  | "path"
  | "ident"
  | "action"
  | "class"
  | "url"
  | "options"
  | "icon"
  | "enum"
  | "string"
  | "number"
  | "boolean"
  | "json";

export interface PropSpec {
  kind: PropKind;
  required?: boolean;
  /** For kind "enum". */
  values?: readonly string[];
  /** For kind "number": whole numbers only, and the inclusive range. */
  integer?: boolean;
  min?: number;
  max?: number;
}

export type ChildrenRule =
  | "none" //                no children
  | "any" //                 nodes and text (text is a template)
  | readonly string[]; //    only these node types

export interface ComponentSpec {
  props: Record<string, PropSpec>;
  children: ChildrenRule;
  /** The only parent this type may sit directly under. */
  parent?: string;
  /** Group for the docs and the renderer's switch. */
  group: "html" | "flow" | "data" | "input" | "display" | "container" | "page";
}

const req = (p: PropSpec): PropSpec => ({ ...p, required: true });
const cls: PropSpec = { kind: "class" };
const tmpl: PropSpec = { kind: "template" };
const num: PropSpec = { kind: "number" };
const expr: PropSpec = { kind: "expr" };
const action: PropSpec = { kind: "action" };
const bind: PropSpec = req({ kind: "path" });
const icon: PropSpec = { kind: "icon" };

const input = (extra: Record<string, PropSpec> = {}): ComponentSpec => ({
  group: "input",
  children: "none",
  props: { bind, label: tmpl, info: tmpl, disabled: expr, onChange: action, className: cls, ...extra },
});

/** Layout tags a page may use. They take className and children, nothing else. */
export const HTML_TAGS = [
  "div", "span", "p", "h1", "h2", "h3", "h4", "section", "ul", "ol", "li", "label",
  "hr", "br", "small", "strong", "em", "code", "pre",
] as const;

const htmlSpec = (): ComponentSpec => ({ group: "html", children: "any", props: { className: cls } });

export const VOCABULARY: Record<string, ComponentSpec> = {
  ...Object.fromEntries(HTML_TAGS.map((t) => [t, htmlSpec()])),

  // The root: one per page. Its props become the page header; its children the tree.
  EnginePage: {
    group: "page",
    children: "any",
    props: {
      id: req({ kind: "string" }),
      title: req({ kind: "string" }),
      state: { kind: "json" },
      history: { kind: "string" },
      output: { kind: "path" },
    },
  },

  // Control flow and data.
  Show: { group: "flow", children: "any", props: { when: req({ kind: "expr" }) } },
  For: {
    group: "flow",
    children: "any",
    props: { each: req({ kind: "expr" }), as: req({ kind: "ident" }), index: { kind: "ident" } },
  },
  Match: { group: "flow", children: ["Case", "Default"], props: { value: req({ kind: "expr" }) } },
  Case: { group: "flow", children: "any", parent: "Match", props: { is: req({ kind: "expr" }) } },
  Default: { group: "flow", children: "any", parent: "Match", props: {} },
  Data: {
    group: "data",
    children: "none",
    props: { id: req({ kind: "ident" }), source: req({ kind: "string" }), deps: { kind: "json" } },
  },

  // Inputs: every one writes the state field named by `bind`.
  Slider: input({
    min: req(num),
    max: req(num),
    step: num,
    /** Default horizontal. */
    orientation: { kind: "enum", values: ["horizontal", "vertical"] },
    /** Digits shown on the value and the end labels; the default comes from `step`. */
    decimals: { kind: "number", integer: true, min: 0, max: 6 },
  }),
  NumberInput: input({ min: num, max: num, step: num }),
  TextInput: input({ placeholder: tmpl }),
  TextArea: input({ placeholder: tmpl, rows: num }),
  Select: input({ options: req({ kind: "options" }) }),
  Radio: input({ options: req({ kind: "options" }) }),
  Toggle: input({ icon }),
  SeedInput: input({ randomBind: { kind: "path" } }),
  FileInput: input({ accept: { kind: "string" } }),

  // Display.
  Text: { group: "display", children: "none", props: { value: req({ kind: "expr" }), className: cls } },
  Markdown: { group: "display", children: "none", props: { value: req(tmpl), className: cls } },
  Image: { group: "display", children: "none", props: { src: req({ kind: "url" }), alt: tmpl, className: cls } },
  AudioOutput: { group: "display", children: "none", props: { value: expr, label: tmpl, className: cls } },
  History: { group: "display", children: "none", props: { filter: { kind: "json" }, labelKey: { kind: "string" }, className: cls } },
  HyperParameters: { group: "display", children: "none", props: { className: cls } },
  Button: {
    group: "input",
    children: "any",
    props: {
      onClick: req(action),
      icon,
      /** The tooltip; an icon-only button (no children) needs one to be reachable. */
      title: tmpl,
      disabled: expr,
      variant: { kind: "enum", values: ["default", "secondary", "ghost", "destructive"] },
      className: cls,
    },
  },

  // Containers.
  Card: { group: "container", children: "any", props: { title: tmpl, description: tmpl, className: cls } },
  Group: { group: "container", children: "any", props: { title: tmpl, className: cls } },
  Accordion: { group: "container", children: "any", props: { title: req(tmpl), open: { kind: "boolean" }, className: cls } },
  Tabs: { group: "container", children: ["Tab"], props: { bind: { kind: "path" }, className: cls } },
  Tab: { group: "container", children: "any", parent: "Tabs", props: { id: req({ kind: "string" }), label: req(tmpl) } },
  Separator: { group: "container", children: "none", props: { className: cls } },
};

export const isKnownType = (t: string): boolean => Object.prototype.hasOwnProperty.call(VOCABULARY, t);

/** The names a call may start with. */
export const CALL_SCHEMES = ["ext", "host", "logic"] as const;
export type CallScheme = (typeof CALL_SCHEMES)[number];

/** Limits a page must stay within (a page may come from anywhere). */
export const LIMITS = {
  maxBytes: 262_144,
  maxNodes: 5_000,
  maxDepth: 50,
  maxExprLength: 1_000,
  maxExprDepth: 40,
  maxExprNodes: 400,
  maxClassLength: 1_000,
} as const;
