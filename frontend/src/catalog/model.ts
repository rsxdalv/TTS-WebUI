import type { Catalog, CategoryKey, Extension } from "./types";

/** The category tabs, in the web catalog's order. */
export const CATEGORIES: { key: CategoryKey; label: string }[] = [
  { key: "all", label: "All Extensions" },
  { key: "text-to-speech", label: "Text-to-Speech" },
  { key: "audio-music-generation", label: "Audio & Music" },
  { key: "audio-conversion", label: "Audio Conversion" },
  { key: "conversational-ai", label: "Conversational AI" },
  { key: "tools", label: "Tools" },
  { key: "settings", label: "Settings" },
  { key: "outputs", label: "Outputs" },
  { key: "tutorials", label: "Tutorials" },
  { key: "decorators", label: "Decorators" },
];

export const isCategory = (key: string): key is CategoryKey => CATEGORIES.some((c) => c.key === key);

/** An entry of the app itself (the web catalog hides them by default). */
export const isBuiltin = (e: Extension): boolean => e.package_name.startsWith("extensions.builtin.");

/** How many entries the featured row holds. */
export const FEATURED_COUNT = 3;

const text = (v: unknown): string => (typeof v === "string" ? v : "");

const toExtension = (raw: unknown, type: Extension["extension_type"]): Extension | null => {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const package_name = text(r.package_name).trim();
  if (!package_name) return null;
  const e: Extension = {
    package_name,
    name: text(r.name) || package_name,
    requirements: text(r.requirements),
    description: text(r.description),
    extension_type: r.extension_type === "decorator" || r.extension_type === "interface" ? r.extension_type : type,
    extension_class: text(r.extension_class),
    author: text(r.author),
    extension_author: text(r.extension_author),
    license: text(r.license),
    website: text(r.website),
    extension_website: text(r.extension_website),
    extension_platform_version: text(r.extension_platform_version),
  };
  if (r.recommended === true) e.recommended = true;
  if (r.featured === true) e.featured = true;
  if (r.hidden === true) e.hidden = true;
  if (typeof r.proxy === "string" && r.proxy) e.proxy = r.proxy;
  if (typeof r.installed === "boolean") e.installed = r.installed;
  if (typeof r.version === "string" && r.version) e.version = r.version;
  return e;
};

const toList = (raw: unknown, type: Extension["extension_type"]): Extension[] =>
  Array.isArray(raw) ? raw.map((x) => toExtension(x, type)).filter((x): x is Extension => x !== null) : [];

/**
 * Reads the catalog document: the web catalog's `lib/extensions.json` shape (`tabsInGroups`, `decorators`) as the Go
 * side merges it. The entries known not to work may be a top-level `broken` list or `tabsInGroups.broken` (the shape
 * of extensions.broken.json); they never count as entries. Anything that is not an entry (no package_name) is dropped,
 * and a text field a catalog entry lacks becomes "" so the search never meets undefined.
 */
export const parseCatalog = (raw: unknown): Catalog => {
  const doc = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const rawGroups = (doc.tabsInGroups && typeof doc.tabsInGroups === "object" ? doc.tabsInGroups : {}) as Record<
    string,
    unknown
  >;
  const groups: Record<string, Extension[]> = {};
  for (const [key, list] of Object.entries(rawGroups)) {
    if (key === "broken") continue;
    groups[key] = toList(list, "interface");
  }
  return {
    groups,
    decorators: toList(doc.decorators, "decorator"),
    broken: [...toList(doc.broken, "interface"), ...toList(rawGroups.broken, "interface")],
    source: text(doc.source) || undefined,
    fetchedAt: text(doc.fetched_at) || undefined,
  };
};

/**
 * Every entry once: the groups in order, then the decorators. An entry named twice keeps its first place (the web
 * catalog never met a duplicate, because its data was merged by hand). Built-ins are left out when `hideBuiltins`;
 * entries marked `hidden` are left out unless `withHidden`.
 */
export const allExtensions = (catalog: Catalog, hideBuiltins: boolean, withHidden = false): Extension[] => {
  const seen = new Set<string>();
  const out: Extension[] = [];
  for (const e of [...Object.values(catalog.groups).flat(), ...catalog.decorators]) {
    if (seen.has(e.package_name)) continue;
    seen.add(e.package_name);
    if (hideBuiltins && isBuiltin(e)) continue;
    if (e.hidden && !withHidden) continue;
    out.push(e);
  }
  return out;
};

/**
 * The entries of a category. "all" is every entry; "decorators" is the decorators list; any other key is the
 * entries whose `extension_class` is that key (not the group they are stored in). As in the web catalog, the
 * decorators category is not filtered by `hideBuiltins`.
 */
export const inCategory = (catalog: Catalog, category: CategoryKey, hideBuiltins: boolean): Extension[] => {
  if (category === "decorators") return catalog.decorators;
  const all = allExtensions(catalog, hideBuiltins);
  return category === "all" ? all : all.filter((e) => e.extension_class === category);
};

/** The entries whose name, description, class or author contain the query (any case). An empty query keeps all. */
export const searchExtensions = (list: Extension[], query: string): Extension[] => {
  const q = query.trim().toLowerCase();
  if (!q) return list;
  return list.filter(
    (e) =>
      e.name.toLowerCase().includes(q) ||
      e.description.toLowerCase().includes(q) ||
      e.extension_class.toLowerCase().includes(q) ||
      e.author.toLowerCase().includes(q)
  );
};

/** The category's entries narrowed by the search: what the list under the tabs shows. */
export const filterExtensions = (
  catalog: Catalog,
  opts: { category: CategoryKey; search: string; hideBuiltins: boolean }
): Extension[] => searchExtensions(inCategory(catalog, opts.category, opts.hideBuiltins), opts.search);

/** The featured row: the first entries marked `featured`. */
export const featuredExtensions = (catalog: Catalog, hideBuiltins: boolean): Extension[] =>
  allExtensions(catalog, hideBuiltins)
    .filter((e) => e.featured)
    .slice(0, FEATURED_COUNT);

/** How many entries each category tab holds (before any search). */
export const categoryCounts = (catalog: Catalog, hideBuiltins: boolean): Record<CategoryKey, number> => {
  const counts = {} as Record<CategoryKey, number>;
  for (const c of CATEGORIES) counts[c.key] = inCategory(catalog, c.key, hideBuiltins).length;
  return counts;
};

/** The entry with this package name, in the catalog (built-ins, decorators and hidden entries included), or null. */
export const findExtension = (catalog: Catalog, packageName: string): Extension | null =>
  allExtensions(catalog, false, true).find((e) => e.package_name === packageName) ?? null;
