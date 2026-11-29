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
 *
 * These four touch only the page's own state and history, so they are the "local" tier: no data leaves the page.
 */
export const HOST_CAPABILITIES = ["history.add", "history.clear", "state.patch", "state.reset"] as const;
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

export type PageOptions = {
  /** localStorage key of the page's state; default `schema.<id>`. A built-in page's key makes the two share settings. */
  persist?: string;
  resolveExt: ExtResolver;
  /** "trusted" for a page that ships with the app. Default "untrusted". */
  trust?: "trusted" | "untrusted";
};
