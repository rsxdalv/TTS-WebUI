import type { Page } from "./contract";

/**
 * What the host decides for a page: which capabilities exist, and where an
 * extension's functions live. The page names them (`host:history.add`,
 * `ext:generate`); it never names a URL.
 */

/**
 * The `host:` capabilities this host offers. A page that lists any other one does not pass the check
 * (checkPageJson gets this list), and the install prompt shows the page's `calls.host`.
 *
 *   history.add    put an item first in the page's history. `args.item`, else what the call before it in the
 *                  `then` chain returned (its `history` field if it has one).
 *   history.clear  empty the page's history.
 *   state.patch    set state fields: each arg is a declared field and an expression for its new value.
 *   state.reset    put the state back to the page's declared values.
 *   text.split     `args.field` (a declared text field): split its text into lines of a good length for speech, sentences kept
 *                  whole, as the built-in Tortoise page's "Split prompt into lines by length" does.
 *
 * These touch only the page's own state and history, so they are the "local" tier: no data leaves the page.
 */
export const HOST_CAPABILITIES = ["history.add", "history.clear", "state.patch", "state.reset", "text.split"] as const;
export type HostCapability = (typeof HOST_CAPABILITIES)[number];

/** Where `ext:<fn>` goes. */
export type ExtEndpoint = {
  url: string;
  /** Default POST. A GET sends no body. */
  method?: "GET" | "POST";
  /**
   * The endpoint is one of the app's own engines, which answer with the history item itself
   * (`{ audio, metadata }`) rather than the envelope `{ state?, output?, history? }`.
   */
  legacy?: boolean;
  /** State fields left out of the body (the engines do not take `use_random_seed`). */
  omit?: string[];
};

export type ExtResolver = (fn: string) => ExtEndpoint | undefined;

/**
 * The sandboxed logic of a page (lane B), as the renderer sees it. The sandbox itself (where the page's code runs,
 * with no network and no access to the app) is the host's to build; the renderer only needs this much of it.
 * One LogicHost serves one open page.
 */
export interface LogicHost {
  /** The current values of `$logic.<name>`. Must return the same object until a value changes, so the page redraws only then. */
  values(): Record<string, unknown>;
  /** Calls `listener` whenever `values()` changes. Returns the unsubscribe function. */
  subscribe(listener: () => void): () => void;
  /**
   * Runs `logic:<fn>`: `body` is the call's `args` evaluated, or the whole state when it has none. The answer is
   * treated like an `ext:` answer: an envelope `{ state?, output?, history? }` is applied, anything else is
   * returned to the next step of a `then` chain.
   */
  call(fn: string, body: Record<string, unknown>): Promise<unknown>;
  /** The page was closed: stop the sandbox. */
  dispose(): void;
}

export type PageOptions = {
  /** localStorage key of the page's state; default `schema.<id>`. A built-in page's key makes the two share settings. */
  persist?: string;
  resolveExt: ExtResolver;
  /** "trusted" for a page that ships with the app. Default "untrusted". */
  trust?: "trusted" | "untrusted";
  /** Starts the sandbox for a page that opens. Without it, `logic:` calls fail and `$logic` is empty. */
  createLogic?: (page: Page) => LogicHost;
};
