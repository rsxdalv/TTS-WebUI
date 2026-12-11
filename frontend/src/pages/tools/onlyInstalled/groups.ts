// What Only Installed lists, and in which groups. Pure, so it can be tested: nothing that is not on this computer
// gets past installedGroups.
import type { InstalledPage } from "../../../ext-pages/manage";
import type { AudioCppModel } from "../../../functions/audioCppModels";
import type { AddOnModule } from "../../launcher/extensions/extras";
import { CATEGORIES, categoryOf, isInstalled, isPlatformEntry, matchesText } from "../../launcher/extensions/model";
import type { Ext } from "../../launcher/extensions/types";

export type Item =
  | { type: "ext"; key: string; name: string; ext: Ext }
  | { type: "addon"; key: string; name: string; addon: AddOnModule }
  | { type: "page"; key: string; name: string; page: InstalledPage };

export type Group = { id: string; label: string; items: Item[] };

export const BUILT_IN = "built-in";

/** By what they do (in the sidebar's order), then the add-ons and pages, then what they run on, then what came with the app. */
const ORDER: { id: string; label: string }[] = [
  ...CATEGORIES.filter((c) => c.id !== "platforms"),
  { id: "add-ons", label: "Add-on modules" },
  { id: "extension-pages", label: "Extension pages" },
  { id: "platforms", label: "Platforms" },
  { id: BUILT_IN, label: "Built in" },
];

const matches = (query: string, ...words: (string | undefined)[]) => {
  const q = query.trim().toLowerCase();
  return !q || words.filter(Boolean).join(" ").toLowerCase().includes(q);
};

/** The groups with something in them. `query` is the search box. */
export function installedGroups(
  { entries, addOns, pages, audioCpp }: { entries: Ext[]; addOns: AddOnModule[]; pages: InstalledPage[]; audioCpp?: AudioCppModel[] | null },
  query = "",
): Group[] {
  const byId = new Map<string, Item[]>();
  const add = (id: string, item: Item) => byId.set(id, [...(byId.get(id) ?? []), item]);

  for (const e of entries) {
    if (!isInstalled(e) || !matchesText(e, query)) continue;
    const group = e.builtin ? BUILT_IN : isPlatformEntry(e) ? "platforms" : categoryOf(e, audioCpp);
    add(group, { type: "ext", key: e.package_name, name: e.name, ext: e });
  }
  for (const a of addOns) {
    if (matches(query, a.name, a.id)) add("add-ons", { type: "addon", key: `addon:${a.id}`, name: a.name, addon: a });
  }
  for (const p of pages) {
    const name = p.name ?? p.id;
    if (matches(query, name, p.id, p.pkg)) add("extension-pages", { type: "page", key: `page:${p.id}`, name, page: p });
  }

  return ORDER.flatMap(({ id, label }) => {
    const items = byId.get(id);
    return items ? [{ id, label, items: items.sort((a, b) => a.name.localeCompare(b.name)) }] : [];
  });
}
