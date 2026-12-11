// The Merged Catalog's one list: extensions, models, decorators, add-ons and extension pages as the same kind of item,
// and how it is filtered and ordered for someone looking for something new.
import { aboutFamilies } from "../../../about/groups";
import { FAMILIES, type Family } from "../../../data/families";
import type { Entry } from "../../../components/onnx/search/types";
import type { Extension } from "../../../catalog/types";
import type { InstalledPage } from "../../../ext-pages/manage";
import type { AudioCppModel } from "../../../functions/audioCppModels";
import {
  CATEGORIES,
  blocker,
  categoryOf,
  isInstalled,
  isPlatformEntry,
  platformGroup,
  type AddOnModule,
  type CategoryId,
  type Ext,
} from "../../launcher/extensions";

export const RUNTIMES = ["Python", "ONNX", "audio.cpp", "Decorators", "Add-ons", "Extension pages"] as const;
export type Runtime = (typeof RUNTIMES)[number];

/** The categories the catalog browses by: platforms are not something to discover (they come with what needs them). */
export const BROWSE_CATEGORIES = CATEGORIES.filter((c) => c.id !== "platforms");

/** What the audio.cpp status says beyond what the menu needs. */
export type AudioCppListed = AudioCppModel & { package?: string; size_mb?: number; license?: string };

export type CatalogItem = {
  key: string;
  name: string;
  description: string;
  /** "" for a model with an About page and nothing to install. */
  runtime: Runtime | "";
  category: CategoryId;
  /** The About pages of the model on the card. */
  about?: { id: string; title: string }[];
  /** The extension entries behind the card: several when the builds of one audio.cpp model share it; none for an add-on or a page. */
  builds: Ext[];
  addOn?: AddOnModule;
  page?: InstalledPage;
  /** What the extension catalog says about the extension on the card (author, license, repository, featured, version). */
  info?: Extension;
  /** A model the ONNX searcher found, not installed (see searcher.ts). */
  search?: Entry;
  /** A model family the audio.cpp searcher lists that this app cannot install (see searcher.ts). */
  audioSearch?: { family: string; status: string; why: string; tasks: string[]; sizeMb: number };
  /** In the extension catalog but not in the app's list: it can only be added from JSON. */
  catalogOnly?: boolean;
};

export const isAboutOnly = (item: CatalogItem) => item.runtime === "";

export const isHad = (item: CatalogItem) => !isAboutOnly(item) && !item.search && !item.audioSearch && (item.builds.length === 0 || item.builds.some(isInstalled));

export const isBuiltIn = (item: CatalogItem) => item.builds.length > 0 && item.builds.every((e) => e.builtin);

/** The build a card shows first: one you have, else the first that can be installed. */
export const defaultBuild = (item: CatalogItem): Ext | undefined =>
  item.builds.find(isInstalled) ?? item.builds.find((e) => !blocker(e)) ?? item.builds[0];

/** The runtime has a badge of its own, so a name need not end with it. */
const cardName = (name: string) => name.replace(/\s*\((audio\.cpp|ONNX)\)\s*$/i, "");

/** "Audio/Music Generation" (the sidebar group a page asks for) as a category. */
const categoryOfNav = (group?: string): CategoryId => {
  const slug = (group ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "-");
  return CATEGORIES.find((c) => c.id === slug)?.id ?? "tools";
};

/** The app's list row for an entry only the catalog knows: what the catalog says, and not installed unless it says so. */
const catalogEntry = (x: Extension): Ext => ({
  package_name: x.package_name,
  name: x.name,
  description: x.description,
  website: x.website,
  extension_class: x.extension_class,
  kind: x.extension_type,
  proxy: x.proxy ?? "",
  builtin: false,
  installed: !!x.installed,
  disabled: false,
  can_be_disabled: false,
  requires: [],
  requirements_state: [],
});

export function buildItems(
  entries: Ext[],
  audioCpp: AudioCppListed[] | null,
  addOns: AddOnModule[] | null,
  pages: InstalledPage[] | null,
  catalog: Extension[] | null = null,
): CatalogItem[] {
  const items: CatalogItem[] = [];
  const info = new Map((catalog ?? []).map((x) => [x.package_name, x]));
  const groups = new Map<string, CatalogItem>();
  const models = new Map((audioCpp ?? []).map((m) => [m.package, m]));

  for (const e of entries) {
    if (isPlatformEntry(e)) continue;
    const runtime = platformGroup(e) as Runtime;
    const model = runtime === "audio.cpp" ? models.get(e.package_name) : undefined;
    const category = categoryOf(e, audioCpp);
    if (model?.group) {
      const key = `audiocpp-group:${model.group}:${category}`;
      const known = groups.get(key);
      if (known) {
        known.builds.push(e);
        continue;
      }
      const item: CatalogItem = { key, name: model.group_title || cardName(e.name), description: e.description, runtime, category, builds: [e], info: info.get(e.package_name) };
      groups.set(key, item);
      items.push(item);
      continue;
    }
    items.push({ key: e.package_name, name: cardName(e.name), description: e.description, runtime, category, builds: [e], info: info.get(e.package_name) });
  }
  // an entry of the extension catalog the app's list does not have: it can be added from JSON, not installed from here
  const listed = new Set(entries.map((e) => e.package_name));
  for (const x of catalog ?? []) {
    if (listed.has(x.package_name)) continue;
    const e = catalogEntry(x);
    items.push({ key: x.package_name, name: x.name, description: x.description, runtime: platformGroup(e) as Runtime, category: categoryOf(e, audioCpp), builds: [e], info: x, catalogOnly: true });
  }
  // a "group" of one build is just that model, under its own name
  for (const item of groups.values()) if (item.builds.length === 1) item.name = cardName(item.builds[0].name);

  for (const a of addOns ?? []) {
    items.push({
      key: `addon:${a.id}`,
      name: a.name,
      description: "An add-on module: trusted code that adds pages of its own to the app.",
      runtime: "Add-ons",
      category: "tools",
      builds: [],
      addOn: a,
    });
  }
  for (const p of pages ?? []) {
    if (p.bundled) continue; // it is part of its extension, which has its own card
    items.push({
      key: `page:${p.id}`,
      name: p.name ?? p.id,
      description: "An extension page: a page the app checks and draws, with any code in a sandbox.",
      runtime: "Extension pages",
      category: categoryOfNav(p.nav?.group),
      builds: [],
      page: p,
    });
  }
  return items;
}

/** Packages that run a model families.ts knows under another package. */
const ALSO_RUNS: Record<string, string> = {
  "extensions.builtin.extension_whisper": "whisper",
  "tts_webui_extension.bark_legacy": "bark",
  "tts_webui_extension.acestep15": "ace-step",
};

/**
 * Gives every card the About pages of its model, and adds a card for each About page no card has: a model we know of
 * but cannot run yet. Those are added only once the audio.cpp list is known (`audioCpp` not null), because some
 * models are matched through it alone and would otherwise show twice.
 */
export function withAbout(items: CatalogItem[], audioCpp: AudioCppListed[] | null, families: Family[] = FAMILIES): CatalogItem[] {
  const pages = aboutFamilies(families);
  const models = new Map((audioCpp ?? []).map((m) => [m.package, m]));
  const covered = new Set<string>();

  const linked = items.map((item) => {
    const packages = new Set<string>();
    const ids = new Set<string>();
    for (const e of item.builds) {
      packages.add(e.package_name);
      if (ALSO_RUNS[e.package_name]) ids.add(ALSO_RUNS[e.package_name]);
      if (e.onnx_model?.build_of) packages.add(e.onnx_model.build_of);
      const model = models.get(e.package_name);
      if (model?.build_of) packages.add(model.build_of);
      if (model?.group) ids.add(model.group);
    }
    const own = item.addOn?.id ?? item.page?.id;
    if (own) ids.add(own);

    const direct = pages.filter(
      (f) => f.variants.some((v) => v.pkg && packages.has(v.pkg)) || [f.id, ...(f.groups ?? [])].some((id) => ids.has(id)),
    );
    const also = direct.flatMap((f) => f.aboutAlso ?? []);
    const about = [...direct, ...pages.filter((f) => also.includes(f.id) && !direct.includes(f))];
    for (const f of about) covered.add(f.id);
    return about.length ? { ...item, about: about.map((f) => ({ id: f.id, title: f.title })) } : item;
  });

  if (!audioCpp) return linked;
  const aboutOnly: CatalogItem[] = pages
    .filter((f) => !covered.has(f.id))
    .map((f) => ({
      key: `about:${f.id}`,
      name: f.title,
      description: f.about?.tagline ?? "",
      runtime: "",
      category: f.group,
      builds: [],
      about: [{ id: f.id, title: f.title }],
    }));
  return [...linked, ...aboutOnly];
}

/** About-only cards a category shows on the front page, after the others. */
const ABOUT_PREVIEW = 3;

/** A category on the front page: the first `n` cards, then a few about-only ones, which would otherwise never be seen there. */
export const frontCards = (list: CatalogItem[], n: number) => [
  ...list.filter((i) => !isAboutOnly(i)).slice(0, n),
  ...list.filter(isAboutOnly).slice(0, ABOUT_PREVIEW),
];

/** A name that warns off: the catalog says so in words. */
const CAVEAT = /not available yet|\[unstable\]|\(mac\)|\(planned\)/i;

/**
 * New things first: what you can install and expect to work, then what comes with a warning, then what you have, then
 * what cannot be installed here, then built-ins.
 */
const rank = (item: CatalogItem) => {
  if (isAboutOnly(item)) return 5;
  if (item.search) return item.search.runnable ? 0 : 3;
  if (item.audioSearch) return 3;
  if (isBuiltIn(item)) return 4;
  if (isHad(item)) return 2;
  if (item.builds.every((e) => blocker(e))) return 3;
  return CAVEAT.test(item.name) || item.builds.every((e) => e.validation === "unvalidated") ? 1 : 0;
};

/** By rank, then taking turns between runtimes, so the first few of a category are not all one kind. */
export function discoveryOrder(items: CatalogItem[]): CatalogItem[] {
  const byName = [...items].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
  const turns = new Map<string, number>();
  const turn = new Map<CatalogItem, number>();
  for (const item of byName) {
    const lane = `${rank(item)}/${item.category}/${item.runtime}`;
    const n = turns.get(lane) ?? 0;
    turns.set(lane, n + 1);
    turn.set(item, n);
  }
  return byName.sort(
    (a, b) =>
      rank(a) - rank(b) ||
      turn.get(a)! - turn.get(b)! ||
      (RUNTIMES as readonly string[]).indexOf(a.runtime) - (RUNTIMES as readonly string[]).indexOf(b.runtime),
  );
}

export type Filters = { query: string; category: CategoryId | ""; runtime: Runtime | ""; onlyNew: boolean; installed: boolean };

/** Every word of the search must be somewhere in the item. */
const matches = (item: CatalogItem, query: string) => {
  const text = [
    item.name,
    item.description,
    item.runtime,
    ...item.builds.flatMap((e) => [e.name, e.package_name]),
    item.audioSearch?.family,
    ...(item.audioSearch?.tasks ?? []),
    item.search?.name,
    item.search?.task,
    item.search?.language,
    item.info?.author,
    item.info?.extension_author,
    ...(item.about ?? []).flatMap((a) => [a.id, a.title]),
  ]
    .join(" ")
    .toLowerCase();
  return query
    .toLowerCase()
    .split(/\s+/)
    .every((word) => text.includes(word));
};

export const filterItems = (items: CatalogItem[], f: Filters) =>
  items.filter(
    (i) =>
      (!f.category || i.category === f.category) &&
      (!f.runtime || i.runtime === f.runtime) &&
      (!f.onlyNew || !isHad(i)) &&
      (!f.installed || isHad(i)) &&
      matches(i, f.query.trim()),
  );

/** How many items each chip would leave, given the other filters. */
export function countBy<K extends "category" | "runtime">(items: CatalogItem[], f: Filters, key: K) {
  const counts = new Map<CatalogItem[K], number>();
  for (const i of filterItems(items, { ...f, [key]: "" })) counts.set(i[key], (counts.get(i[key]) ?? 0) + 1);
  return counts;
}
