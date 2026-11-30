/**
 * Pages that extensions bring (documentation/core-rewrite/EXT-PAGES.md). The installer wrote one record per page into
 * <root>/extensions.frontend.json; Go checked the record and answers it at /ext-page/manifest.json (this type). The
 * record is what the user approved: a page may use no more than it says, however much the page file asks for.
 */
export type ExtPageEntry = {
  id: string;
  name?: string;
  /** URL of the page file (schema 1 JSON). */
  page: string;
  /** URL of the page's sandboxed logic (JavaScript), when it has any. */
  logic?: string;
  pkg?: string;
  /** Where each `ext:` function goes. Go refused any endpoint outside the extension's own mount and the host's list. */
  ext: Record<string, { url: string; method?: "GET" | "POST"; omit?: string[] }>;
  permissions: {
    /** The `host:` capabilities the page may use. */
    host: string[];
    /** The capabilities the page's sandboxed code may ask for. */
    logic: string[];
  };
  /** Where it shows in the sidebar: `group` is the text of a top-level entry (for example "Text-to-Speech"); none, or an unknown one, is Tools. Placement, not a permission. */
  nav?: { group?: string };
  build?: string;
  /** The page comes with an installed extension (its package carries it): it shows in that engine's page as the Bundled view, not in the menu, and Remove does not apply. */
  bundled?: boolean;
};
