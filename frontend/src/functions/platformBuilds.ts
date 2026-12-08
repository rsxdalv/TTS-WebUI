import type { MergedAbout, MergedEntry, MergedGroup, MergedVariant } from "./merged";
import { audioCppModelHref, type AudioCppModel } from "./audioCppModels";

/**
 * A model of a native platform (audio.cpp, ONNX) as the merged lists see it: one more way to run a model, or a model
 * of its own. The platform says what it is a build of (`buildOf`, the extension package of the Python model) or which
 * group of models it folds into (`group`); this file only joins. A new platform model, or a new family, is a change in
 * the platform's Go code, not here.
 */
export type PlatformBuild = {
  /** Where the install state is read from: the entry's `audiocpp` or `onnx` list. */
  platform: "audiocpp" | "onnx";
  /** The ids in that list (one build can stand for several models: a family with one link). */
  ids: string[];
  /** The variant: named runtime first ("audio.cpp · Kokoro 82M"). */
  variant: MergedVariant;
  /** The extension package of the entry this is another build of. */
  buildOf?: string;
  /** Models of one group with no entry to join are one entry, titled `groupTitle`. */
  group?: string;
  groupTitle?: string;
  /** When it is an entry of its own. */
  title: string;
  description?: string;
  /** Badges of the entry when it is new (the runtime, "onnx"), not part of its title. */
  tags?: string[];
  /** What the model does ("sfx", "music", "vc", "sep", "asr"; absent or "tts" = speech): picks the menu group of a new entry. */
  task?: string;
};

const TEXT_TO_SPEECH = { id: "text-to-speech", title: "Text-to-Speech" };

/** The menu group a new entry of a task belongs in; a task not listed here (speech, or one not known yet) is speech. */
const TASK_GROUP: Record<string, { id: string; title: string }> = {
  sfx: { id: "audio-music-generation", title: "Audio/Music Generation" },
  music: { id: "audio-music-generation", title: "Audio/Music Generation" },
  vc: { id: "audio-conversion", title: "Audio Conversion" },
  sep: { id: "audio-conversion", title: "Audio Conversion" },
  asr: { id: "speech-to-text", title: "Speech-to-Text" },
};

export const groupOfTask = (task?: string) => (task && TASK_GROUP[task]) || TEXT_TO_SPEECH;

const addToGroup = (merged: MergedGroup[], group: { id: string; title: string }, entries: MergedEntry[]) => {
  if (entries.length === 0) return;
  const target = merged.find((g) => g.id === group.id);
  if (target) target.entries.push(...entries);
  else merged.push({ id: group.id, title: group.title, entries });
};

/**
 * Adds the builds to the merged groups, in place: a variant on the entry it is a build of (its install state counts
 * as the entry's); else one entry per group, with the About page `aboutOf` knows for it; else an entry of its own. The
 * entries that are new go at the end of the menu group of their task: sound effects and music in Audio/Music
 * Generation, voice conversion and separation in Audio Conversion, everything else (speech) in Text-to-Speech.
 */
export const addBuilds = (
  merged: MergedGroup[],
  builds: PlatformBuild[],
  aboutOf: (group: string) => MergedAbout | undefined = () => undefined
) => {
  const entries = merged.flatMap((g) => g.entries);
  const fresh = new Map<string, { group: { id: string; title: string }; entries: MergedEntry[] }>();
  const groups = new Map<string, MergedEntry>();
  const join = (e: MergedEntry, b: PlatformBuild) => {
    e.variants.push(b.variant);
    e[b.platform] = [...(e[b.platform] ?? []), ...b.ids];
  };
  // A build that joins a group of its own (not a Python model) adds its runtime's badge to the group.
  const joinGroup = (e: MergedEntry, b: PlatformBuild) => {
    join(e, b);
    const tags = [...new Set([...(e.tags ?? []), ...(b.tags ?? [])])];
    if (tags.length) e.tags = tags;
  };
  for (const b of builds) {
    const target = b.buildOf ? entries.find((e) => e.pkg === b.buildOf) : undefined;
    if (target) {
      join(target, b);
      continue;
    }
    const existing = b.group ? groups.get(b.group) : undefined;
    if (existing) {
      joinGroup(existing, b);
      continue;
    }
    const about = b.group ? aboutOf(b.group) : undefined;
    const e: MergedEntry = {
      title: b.group ? (b.groupTitle ?? b.title) : b.title,
      description: b.description ?? "",
      href: b.variant.href,
      variants: [b.variant],
      [b.platform]: [...b.ids],
      ...(about ? { about } : {}),
      kind: "engine",
      ...(b.tags?.length ? { tags: b.tags } : {}),
    };
    if (b.group) groups.set(b.group, e);
    // The first build of an entry decides its group; the others of the group join it wherever it is.
    const menu = groupOfTask(b.task);
    const slot = fresh.get(menu.id) ?? { group: menu, entries: [] };
    slot.entries.push(e);
    fresh.set(menu.id, slot);
  }
  for (const { group, entries: es } of fresh.values()) addToGroup(merged, group, es);
};

/**
 * An audio.cpp model's name, without the "(audio.cpp)" it ends with ("Kokoro 82M (audio.cpp)" is "Kokoro 82M"),
 * keeping what else is in the brackets.
 */
export const audioCppName = (m: AudioCppModel) =>
  m.name.replace(/\s*\((?:(.*?),\s*)?audio\.cpp\)\s*$/i, (_, extra?: string) => (extra ? ` (${extra})` : ""));

/** The audio.cpp models as builds: what each is a build of comes from the platform's status. */
export const audioCppBuilds = (models: AudioCppModel[]): PlatformBuild[] =>
  models.map((m) => ({
    platform: "audiocpp",
    ids: [m.id],
    variant: { id: `audiocpp-${m.id}`, label: `audio.cpp · ${m.variant_label ?? audioCppName(m)}`, href: audioCppModelHref(m.id, m.task) },
    buildOf: m.build_of,
    group: m.group,
    groupTitle: m.group_title,
    title: audioCppName(m),
    tags: ["audiocpp"],
    task: m.task,
  }));
