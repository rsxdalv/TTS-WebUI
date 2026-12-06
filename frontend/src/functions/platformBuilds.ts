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
};

const textToSpeech = (merged: MergedGroup[], entries: MergedEntry[]) => {
  if (entries.length === 0) return;
  const tts = merged.find((g) => g.id === "text-to-speech");
  if (tts) tts.entries.push(...entries);
  else merged.push({ id: "text-to-speech", title: "Text-to-Speech", entries });
};

/**
 * Adds the builds to the merged groups, in place: a variant on the entry it is a build of (its install state counts
 * as the entry's); else one entry per group, with the About page `aboutOf` knows for it; else an entry of its own. The
 * entries that are new go at the end of Text-to-Speech, which is where all native speech models belong today.
 */
export const addBuilds = (
  merged: MergedGroup[],
  builds: PlatformBuild[],
  aboutOf: (group: string) => MergedAbout | undefined = () => undefined
) => {
  const entries = merged.flatMap((g) => g.entries);
  const fresh: MergedEntry[] = [];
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
    fresh.push(e);
  }
  textToSpeech(merged, fresh);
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
  }));
