import { isCategory } from "./model";
import type { CatalogParams } from "./types";

/** A search this long turns the browse list on by itself (the web catalog's rule). */
export const SEARCH_BROWSE_MIN = 2;

/**
 * What the address says: `?search=`, `?category=`, `?browse=true`, `?extension=<package_name>`, the names the web
 * catalog uses (so its links keep working). An unknown category is "all". Browse is on when `browse=true` or the
 * search has at least two characters.
 */
export const parseParams = (query: string): CatalogParams => {
  const p = new URLSearchParams(query);
  const search = p.get("search") ?? "";
  const category = p.get("category") ?? "all";
  return {
    search,
    category: isCategory(category) ? category : "all",
    browse: p.get("browse") === "true" || search.trim().length >= SEARCH_BROWSE_MIN,
    extension: p.get("extension") ?? "",
  };
};

/**
 * The query string after a change, the way the web catalog's updateURL does it: a key set to a value is written,
 * a key set to null is removed, the others are kept. Returns "" or a string that starts with "?".
 */
export const withParams = (query: string, updates: Record<string, string | null>): string => {
  const p = new URLSearchParams(query);
  for (const [key, value] of Object.entries(updates)) {
    if (value) p.set(key, value);
    else p.delete(key);
  }
  const s = p.toString();
  return s ? `?${s}` : "";
};

/** The update for typing in the search box: the text (trimmed; empty removes it) and browse mode on. */
export const searchUpdate = (value: string): Record<string, string | null> => ({
  search: value.trim() || null,
  browse: "true",
});

/** The update for choosing a category tab ("all" is the default and leaves the address). */
export const categoryUpdate = (category: string): Record<string, string | null> => ({
  category: category === "all" ? null : category,
});
