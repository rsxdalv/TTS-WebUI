/**
 * The schema of a page (lane A): plain JSON that this frontend draws with its
 * own components. An extension serves it (or ships it as a file); a build step
 * may produce it from JSX. The renderer takes only this data, so the same page
 * can come from any source.
 *
 *   { "schema": 1, "page": { "type": "EnginePage", "props": {...}, "children": [...] } }
 *
 * A node is `{ type, props?, children? }`; a string is text. Props: a string
 * with `{expression}` holes is filled in; the props in EXPR_PROPS are one
 * whole expression. See ./expr.ts for the language and ./tags.tsx for the tags.
 */

export type Json = string | number | boolean | null | Json[] | { [key: string]: Json };

export type SchemaNode = string | { type: string; props?: { [key: string]: Json }; children?: SchemaNode[] };

export type SchemaDoc = { schema: 1; page: SchemaNode };

/**
 * What a button, an input or an `ext:` data source does. A string is the
 * short form of `{ do: <string> }`.
 *
 *   ext:<name>   call the endpoint the page declares under `ext.<name>`
 *   state:reset  put the state back to the page's defaults
 *   state:set    set `path` to `value` (a template; a lone `{x}` keeps its type)
 *   state:merge  merge the object `value` into the state
 */
export type SchemaAction = string | { do: string; path?: string; value?: Json; then?: SchemaAction | SchemaAction[] };

/**
 * An endpoint a page declares. `url` is a template; a body of "state" sends the
 * whole state (minus `omit`), an object is a template tree, null sends nothing.
 * `result` says where the JSON answer goes: "history" puts it first in the
 * history (and it is what AudioOutput shows), "data:<id>" fills `$data.<id>`,
 * "none" drops it.
 */
export type ExtDef = {
  url: string;
  method?: "GET" | "POST";
  body?: "state" | { [key: string]: Json } | null;
  omit?: string[];
  result?: "history" | "none" | `data:${string}`;
};

/** The props of the EnginePage tag, the root of a page: it brings the state, the history and the host's page chrome. */
export type EnginePageProps = {
  id: string;
  title?: string;
  /** The state a fresh page starts with. */
  defaults?: { [key: string]: Json };
  /** localStorage key of the state; default `schema.<id>`. Use an existing key to share a built-in page's settings. */
  persist?: string;
  /** localStorage name of the history (without the suffix); default `<id>`. */
  history?: string;
  /** The host's "send to" targets that are this page itself, hidden from its own audio menu. */
  selfSendTo?: string[];
  ext?: { [name: string]: ExtDef };
  /** State keys that state:reset empties (to "") instead of putting back to their default. */
  resetBlank?: string[];
};

/** Props whose string value is one whole expression, not a template. */
export const EXPR_PROPS = new Set(["when", "each", "on", "disabled", "hidden", "options"]);
