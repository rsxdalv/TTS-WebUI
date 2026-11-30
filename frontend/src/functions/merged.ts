import { MODEL_GROUPS, type Model, type ModelGroupData } from "../data/models";
import type { GradioTab } from "./gradioTabs";
import { STAGES, registered, stageHref } from "../zero-gradio/registry";
import type { AudioCppModel } from "./audioCppModels";
import { addBuilds, audioCppBuilds } from "./platformBuilds";
import type { OnnxEngine } from "./onnxEngines";
import { enginePageHref } from "./enginePath";
import { addOnnx, onnxStates } from "./mergedOnnx";
import { FAMILIES, familyAboutHref } from "../data/families";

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

/** A page about the model, not a way to run it (/folded's About page): demos, code, weights, papers. */
export type MergedAbout = { label: string; href: string };

export type MergedEntry = {
  title: string;
  description: string;
  /** Where the entry opens: the React page ("on Vite"), or the engine page for an engine-only entry. */
  href: string;
  /** The extension package, when an engine runs it. */
  pkg?: string;
  /** The ways to open it, first the one `href` is. */
  variants: MergedVariant[];
  /** The audio.cpp models that run it: their install state counts as the entry's, with the engine's. */
  audiocpp?: string[];
  /** The ONNX engines that run it (packages): their install state counts as the entry's too (see mergedOnnx). */
  onnx?: string[];
  /** The About page of the model's family in /folded, when it has one. */
  about?: MergedAbout;
  /** "page": a model of the original UI (maybe with an engine); "engine": only in the catalog. */
  kind: "page" | "engine";
  tags?: string[];
};

export type MergedGroup = { id: string; title: string; entries: MergedEntry[] };

export { enginePageHref };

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
export const PYTHON_MANAGE = "Python · Manage";

/**
 * The Zero-Gradio stages of an engine (Mirror, Lite, Custom) as variants, for an engine the Zero-Gradio
 * registry has; none for the others. Named like the other variants, runtime first: "Python · Zero · Classic".
 * A new registry entry (or stage) adds its variants here without an edit.
 */
export const zeroLabel = (stageName: string) => `Python · Zero · ${stageName}`;

const zeroGradio = (pkg?: string): MergedVariant[] => {
  const def = pkg ? registered(pkg) : undefined;
  return def
    ? // Classic is the Gradio tab, which is a variant of its own
      STAGES.filter((s) => s.id !== "classic").map((s) => ({ id: `zero-gradio-${s.id}`, label: zeroLabel(s.name), href: stageHref(def.pkg, s.id) }))
    : [];
};

/** What the Python engine of a package offers: its Gradio tab, its Manage page, and the Zero-Gradio stages it has. */
const pythonVariants = (pkg: string): MergedVariant[] => [
  { id: "python-gradio", label: PYTHON_GRADIO, href: stageHref(pkg, "classic") },
  { id: "python-manage", label: PYTHON_MANAGE, href: enginePageHref(pkg) },
  ...zeroGradio(pkg),
];

export { audioCppName } from "./platformBuilds";

/**
 * What /folded knows about the model the package runs, beside the ways to run it: the Hugging Face Spaces of
 * its family (variants, named as in /folded: "HF Space · owner/name") and its About page. Nothing for a
 * package that is in no family.
 */
export const auxOf = (pkg?: string): { spaces: MergedVariant[]; about?: MergedAbout } => {
  const family = pkg ? FAMILIES.find((f) => f.variants.some((v) => v.pkg === pkg)) : undefined;
  if (!family) return { spaces: [] };
  return {
    spaces: family.variants
      .filter((v) => v.id.startsWith("space-"))
      .map((v) => ({ id: v.id, label: v.label, href: v.href })),
    ...(family.about ? { about: { label: `About ${family.title}`, href: familyAboutHref(family.id) } } : {}),
  };
};

/** The About page of a group of native models that fold into one entry (Pocket TTS): the family with the group's id. */
const aboutOfGroup = (group: string): MergedAbout | undefined => {
  const family = FAMILIES.find((f) => f.id === group);
  return family?.about ? { label: `About ${family.title}`, href: familyAboutHref(family.id) } : undefined;
};

/**
 * The links under an entry in the menu: its About page first, then its variants, as in /folded. Empty when the
 * entry opens directly (one variant, nothing about it).
 */
export const submenuOf = (e: MergedEntry): { href: string; text: string }[] =>
  e.variants.length > 1 || e.about
    ? [...(e.about ? [{ href: e.about.href, text: e.about.label }] : []), ...e.variants.map((v) => ({ href: v.href, text: v.label }))]
    : [];

const onEnginePage = (m: Model) => !!m.pkg && m.href === enginePageHref(m.pkg);

const entryOfModel = (m: Model, engines: Set<string>): MergedEntry => ({
  title: m.title,
  description: m.description,
  href: m.href,
  pkg: m.pkg,
  // The model's own page is the React page of its engine; the engine's Gradio page is the second variant.
  variants: [
    // A model whose page is the engine's own page (Whisper, Kimi, MiMo) has no React page of its own.
    ...(onEnginePage(m) ? [] : [{ id: "python-react", label: PYTHON_REACT, href: m.href }]),
    ...(m.pkg && (engines.has(m.pkg) || onEnginePage(m))
      ? pythonVariants(m.pkg)
      : []),
    ...auxOf(m.pkg).spaces,
  ],
  ...(auxOf(m.pkg).about ? { about: auxOf(m.pkg).about } : {}),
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
  tabs: GradioTab[] | null,
  audioCpp: AudioCppModel[] | null = null,
  onnx: OnnxEngine[] | null = null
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
  const merged = [...out, ...own.values()];
  addBuilds(merged, audioCppBuilds(audioCpp ?? []), aboutOfGroup);
  addOnnx(merged, onnx ?? []);
  return merged.filter((g) => g.entries.length > 0);
};

const engineEntry = (t: GradioTab): MergedEntry => ({
  title: t.label,
  description: "",
  href: enginePageHref(t.pkg!),
  pkg: t.pkg,
  variants: [
    ...pythonVariants(t.pkg!),
    ...auxOf(t.pkg).spaces,
  ],
  ...(auxOf(t.pkg).about ? { about: auxOf(t.pkg).about } : {}),
  kind: "engine",
  ...(t.tags ? { tags: t.tags } : {}),
});

/**
 * Whether an entry is installed: the engine's state and the audio.cpp models'
 * states, whichever are known; installed if any of them is. Null when none is
 * known (a cloud model, or the state is not in yet).
 */
export const installedState = (
  e: MergedEntry,
  installed: Record<string, boolean> | null,
  audioCpp: AudioCppModel[] | null = null,
  onnx: OnnxEngine[] | null = null
): boolean | null => {
  const known: boolean[] = [];
  if (e.pkg && installed && e.pkg in installed) known.push(installed[e.pkg]);
  if (e.audiocpp && audioCpp) {
    for (const id of e.audiocpp) {
      const m = audioCpp.find((x) => x.id === id);
      if (m) known.push(m.installed);
    }
  }
  known.push(...onnxStates(e, onnx));
  return known.length === 0 ? null : known.some(Boolean);
};

/**
 * An entry is "here" unless it is known not to be installed: an entry with no
 * engine (a cloud model) and one whose state is not known both stay. While
 * nothing is known everything is here and there is no More.
 */
export const splitInstalled = (
  entries: MergedEntry[],
  installed: Record<string, boolean> | null,
  audioCpp: AudioCppModel[] | null = null,
  onnx: OnnxEngine[] | null = null
): { here: MergedEntry[]; more: MergedEntry[] } => {
  const isHere = (e: MergedEntry) => installedState(e, installed, audioCpp, onnx) !== false;
  return { here: entries.filter(isHere), more: entries.filter((e) => !isHere(e)) };
};

/** The merged list for the real data. */
export const mergedGroups = (
  tabs: GradioTab[] | null,
  audioCpp: AudioCppModel[] | null = null,
  onnx: OnnxEngine[] | null = null
): MergedGroup[] => mergeModelsAndEngines(MODEL_GROUPS, tabs, audioCpp, onnx);
