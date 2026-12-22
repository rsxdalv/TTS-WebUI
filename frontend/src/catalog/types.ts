/**
 * The native extension catalog: what the Go side serves and what the page works with. The data is the web catalog's
 * (rsxdalv/tts-webui-extension-catalog, lib/types.ts); see documentation/core-rewrite/NATIVE-CATALOG.md.
 */

/** One catalog entry. The text fields are always strings here (parseCatalog fills a missing one with ""). */
export type Extension = {
  package_name: string;
  name: string;
  requirements: string;
  description: string;
  extension_type: "interface" | "decorator";
  extension_class: string;
  author: string;
  extension_author: string;
  license: string;
  website: string;
  extension_website: string;
  extension_platform_version: string;
  recommended?: boolean;
  featured?: boolean;
  /** The catalog keeps the entry but the page does not list it (its repository is gone). Found by package name only. */
  hidden?: boolean;
  /** "native": the extension runs in its own venv. */
  proxy?: string;
  /** What the Go side knows about this machine (the Installed page's state), when it says. */
  installed?: boolean;
  version?: string;
};

/** The catalog as the page uses it: the entries by group, the decorators, and the ones known not to work. */
export type Catalog = {
  /** The groups of `tabsInGroups` in the document's order, except `broken`. */
  groups: Record<string, Extension[]>;
  decorators: Extension[];
  broken: Extension[];
  /** Where the data came from and when it was fetched, if the document says (the backend's copy of the catalog). */
  source?: string;
  fetchedAt?: string;
};

/** A category tab: a `key` is an `extension_class`, "all" (everything) or "decorators". */
export type CategoryKey =
  | "all"
  | "text-to-speech"
  | "audio-music-generation"
  | "audio-conversion"
  | "conversational-ai"
  | "tools"
  | "settings"
  | "outputs"
  | "tutorials"
  | "decorators";

/** What the address of the catalog page says (the query string; same names as the web catalog's). */
export type CatalogParams = {
  search: string;
  category: CategoryKey;
  /** Browse mode: the list is shown instead of the featured row. */
  browse: boolean;
  /** The package_name of the entry whose details are open, or "". */
  extension: string;
};
