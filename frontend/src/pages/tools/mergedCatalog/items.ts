// The Merged Catalog's one list: extensions, models, decorators, add-ons and extension pages as the same kind of item,
// and how it is filtered and ordered for someone looking for something new.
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
  runtime: Runtime;
  category: CategoryId;
  /** The extension entries behind the card: several when the builds of one audio.cpp model share it; none for an add-on or a page. */
  builds: Ext[];
  addOn?: AddOnModule;
  page?: InstalledPage;
};

export const isHad = (item: CatalogItem) => item.builds.length === 0 || item.builds.some(isInstalled);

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

export function buildItems(
  entries: Ext[],
  audioCpp: AudioCppListed[] | null,
  addOns: AddOnModule[] | null,
  pages: InstalledPage[] | null,
): CatalogItem[] {
  const items: CatalogItem[] = [];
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
      const item = { key, name: model.group_title || cardName(e.name), description: e.description, runtime, category, builds: [e] };
      groups.set(key, item);
      items.push(item);
      continue;
    }
    items.push({ key: e.package_name, name: cardName(e.name), description: e.description, runtime, category, builds: [e] });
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

/** A name that warns off: the catalog says so in words. */
const CAVEAT = /not available yet|\[unstable\]|\(mac\)|\(planned\)/i;

/**
 * New things first: what you can install and expect to work, then what comes with a warning, then what you have, then
 * what cannot be installed here, then built-ins.
 */
const rank = (item: CatalogItem) => {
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
    (a, b) => rank(a) - rank(b) || turn.get(a)! - turn.get(b)! || RUNTIMES.indexOf(a.runtime) - RUNTIMES.indexOf(b.runtime),
  );
}

export type Filters = { query: string; category: CategoryId | ""; runtime: Runtime | ""; onlyNew: boolean };

/** Every word of the search must be somewhere in the item. */
const matches = (item: CatalogItem, query: string) => {
  const text = [item.name, item.description, item.runtime, ...item.builds.flatMap((e) => [e.name, e.package_name])].join(" ").toLowerCase();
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
      matches(i, f.query.trim()),
  );

/** How many items each chip would leave, given the other filters. */
export function countBy<K extends "category" | "runtime">(items: CatalogItem[], f: Filters, key: K) {
  const counts = new Map<CatalogItem[K], number>();
  for (const i of filterItems(items, { ...f, [key]: "" })) counts.set(i[key], (counts.get(i[key]) ?? 0) + 1);
  return counts;
}
