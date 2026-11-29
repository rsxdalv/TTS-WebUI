import { MODEL_GROUPS, type Model, type ModelGroupData } from "../data/models";
import type { GradioTab } from "./gradioTabs";
import { STAGES, registered, stageHref } from "../zero-gradio/registry";

/**
 * /merged: the models of the original UI (data/models.ts: a React page each) and
 * the engines of the catalog (an engine page each) in one list. A model and an
 * engine with the same package are one entry: it opens the React page and keeps
 * a link to the engine page. An engine no model has is an entry of its own.
 * Nothing else is mixed in (audio.cpp and ONNX have their own pages).
 */
/**
 * One way to open an entry, named like the variants of /folded: what runs the
 * model first ("Python"), then how it is drawn ("React page" is this app's own
 * page, "Gradio tab" the engine's Gradio page). More builds (Zero-Gradio stages,
 * audio.cpp, ...) are more variants of the same entry; an entry with more than one
 * is a submenu in the menu.
 */
export type MergedVariant = { id: string; label: string; href: string };

export type MergedEntry = {
  title: string;
  description: string;
  /** Where the entry opens: the React page ("on Vite"), or the engine page for an engine-only entry. */
  href: string;
  /** The extension package, when an engine runs it. */
  pkg?: string;
  /** The ways to open it, first the one `href` is. */
  variants: MergedVariant[];
  /** "page": a model of the original UI (maybe with an engine); "engine": only in the catalog. */
  kind: "page" | "engine";
  tags?: string[];
};

export type MergedGroup = { id: string; title: string; entries: MergedEntry[] };

export const enginePageHref = (pkg: string): string => `/tools/engine?pkg=${encodeURIComponent(pkg)}`;

/** The catalog's group (its label slug) -> the model group it belongs with. Others stay a group of their own. */
const CATALOG_GROUP: Record<string, string> = {
  "text-to-speech": "text-to-speech",
  "speech-to-text": "speech-to-text",
  "audio-music": "audio-music-generation",
  transform: "audio-conversion",
  "conversational-ai": "conversational-ai",
};

export const PYTHON_REACT = "Python · React page";
export const PYTHON_GRADIO = "Python · Gradio tab";

/**
 * The Zero-Gradio stages of an engine (Classic, Mirror, Lite, Custom) as variants, for an engine the Zero-Gradio
 * registry has; none for the others. Named like the other variants, runtime first: "Python · Zero · Classic".
 * A new registry entry (or stage) adds its variants here without an edit.
 */
export const zeroLabel = (stageName: string) => `Python · Zero · ${stageName}`;

const zeroGradio = (pkg?: string): MergedVariant[] => {
  const def = pkg ? registered(pkg) : undefined;
  return def
    ? STAGES.map((s) => ({ id: `zero-gradio-${s.id}`, label: zeroLabel(s.name), href: stageHref(def.id, s.id) }))
    : [];
};

const entryOfModel = (m: Model, engines: Set<string>): MergedEntry => ({
  title: m.title,
  description: m.description,
  href: m.href,
  pkg: m.pkg,
  // The model's own page is the React page of its engine; the engine's Gradio page is the second variant.
  variants: [
    { id: "python-react", label: PYTHON_REACT, href: m.href },
    ...(m.pkg && engines.has(m.pkg)
      ? [{ id: "python-gradio", label: PYTHON_GRADIO, href: enginePageHref(m.pkg) }, ...zeroGradio(m.pkg)]
      : []),
  ],
  kind: "page",
  ...(m.tags ? { tags: m.tags } : {}),
});

/**
 * The merged list: a group per model group with its models first, then the
 * engines no model covers; groups that only the catalog has (Tools) follow.
 * `tabs` is null while the catalog is not known: then it is just the models.
 */
export const mergeModelsAndEngines = (
  groups: ModelGroupData[],
  tabs: GradioTab[] | null
): MergedGroup[] => {
  const catalog = (tabs ?? []).flatMap((g) =>
    g.children.filter((t) => t.pkg).map((t) => ({ group: CATALOG_GROUP[g.slug] ?? g.slug, label: g.label, tab: t }))
  );
  const engines = new Set(catalog.map((c) => c.tab.pkg!));
  const covered = new Set(groups.flatMap((g) => g.models.flatMap((m) => (m.pkg ? [m.pkg] : []))));

  const out: MergedGroup[] = groups.map((g) => ({
    id: g.id,
    title: g.title,
    entries: [
      ...g.models.map((m) => entryOfModel(m, engines)),
      ...catalog
        .filter((c) => c.group === g.id && !covered.has(c.tab.pkg!))
        .map(({ tab }) => engineEntry(tab)),
    ],
  }));
  const own = new Map<string, MergedGroup>();
  for (const c of catalog) {
    if (groups.some((g) => g.id === c.group) || covered.has(c.tab.pkg!)) continue;
    const g = own.get(c.group) ?? { id: c.group, title: c.label.replace(/^[^\p{L}\p{N}]+/u, ""), entries: [] };
    g.entries.push(engineEntry(c.tab));
    own.set(c.group, g);
  }
  return [...out, ...own.values()].filter((g) => g.entries.length > 0);
};

const engineEntry = (t: GradioTab): MergedEntry => ({
  title: t.label,
  description: "",
  href: enginePageHref(t.pkg!),
  pkg: t.pkg,
  variants: [{ id: "python-gradio", label: PYTHON_GRADIO, href: enginePageHref(t.pkg!) }, ...zeroGradio(t.pkg)],
  kind: "engine",
  ...(t.tags ? { tags: t.tags } : {}),
});

/**
 * An entry is "here" unless it needs an engine that is known not to be
 * installed: an entry with no engine (a cloud model) and an engine whose state
 * is not known both stay. `installed` is null while nothing is known: then
 * everything is here and there is no More.
 */
export const splitInstalled = (
  entries: MergedEntry[],
  installed: Record<string, boolean> | null
): { here: MergedEntry[]; more: MergedEntry[] } => {
  const isHere = (e: MergedEntry) => !installed || !e.pkg || !(e.pkg in installed) || installed[e.pkg];
  return { here: entries.filter(isHere), more: entries.filter((e) => !isHere(e)) };
};

/** The merged list for the real data. */
export const mergedGroups = (tabs: GradioTab[] | null): MergedGroup[] =>
  mergeModelsAndEngines(MODEL_GROUPS, tabs);
