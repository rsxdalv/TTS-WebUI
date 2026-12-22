import type { MergedEntry, MergedGroup, MergedVariant } from "./merged";
import { addBuilds, type PlatformBuild } from "./platformBuilds";
import { familyTitle, isSpeech, onnxHref, type OnnxEngine, type OnnxShape } from "./onnxEngines";

/**
 * The ONNX engines in the merged lists: another build of a model the catalog already has
 * (a variant after the Python ones), or an entry of their own. Named runtime first
 * like the other variants: "ONNX · React page" (the platform's own page: /onnx/<package> for
 * speech, the page of its shape for the others).
 */
export const ONNX_REACT = "ONNX · React page";

/** The pinned model is "ONNX · React page"; a model installed from the catalog says which one, as several join an entry. */
const variantLabel = (e: OnnxEngine) => (e.user ? `ONNX · ${e.name}` : ONNX_REACT);

export const onnxVariant = (e: OnnxEngine): MergedVariant => ({
  id: `onnx-${e.package}`,
  label: variantLabel(e),
  href: onnxHref(e),
});

/** The model of a family the link opens: the first installed one, else the first. */
const firstOf = (list: OnnxEngine[]) => list.find((e) => e.installed) ?? list[0];

/** One link for a whole family (hundreds of Piper voices, the Kitten sizes): its page picks language, voice or size, and precision. */
const familyVariant = (family: string, list: OnnxEngine[]): MergedVariant => ({
  id: isSpeech(list[0]) ? `onnx-family-${family}` : `onnx-family-${list[0].shape}-${family}`,
  label: `ONNX · ${familyTitle(family)}`,
  href: onnxHref(firstOf(list)),
});

/** What a model that is not speech does, as the merged lists name tasks (see groupOfTask): the menu group it goes in. */
const SHAPE_TASK: Partial<Record<OnnxShape, string>> = {
  transcribe: "asr",
  analyze: "asr",
  punctuate: "asr",
  process: "sep",
};

/** A family whose task is not its shape's: audio to MIDI turns audio into something else. */
const FAMILY_TASK: Record<string, string> = { "basic-pitch": "vc" };

/** The engines the page's pickers choose among: the installed ones of the same family, for a family that has pickers. */
export const familyEngines = (engines: OnnxEngine[], of: OnnxEngine): OnnxEngine[] => {
  const f = folderOf(of);
  return f ? engines.filter((e) => folderOf(e) === f) : [];
};

/** What the second picker chooses: the voice of a Piper model, the size of a Kitten one, else the model itself. */
export const choiceOf = (e: OnnxEngine) => e.voice || e.size || e.name;

const SIZES = ["nano", "micro", "mini", "small", "base", "large"];
/** Sizes in the order of their size, anything else alphabetical. */
const bySize = (a: string, b: string) => {
  const r = (s: string) => SIZES.indexOf(s.split(" ")[0]);
  return (r(a) < 0 ? SIZES.length : r(a)) - (r(b) < 0 ? SIZES.length : r(b)) || a.localeCompare(b);
};

/**
 * The choices of a family, each narrowing the next: the languages, the voices of the chosen language, the builds of
 * the chosen voice. Each list is sorted, a build without a mark is "default". Picking one moves to the first engine
 * that fits, so a change of language lands on a voice that exists.
 */
export const pickers = (list: OnnxEngine[], current: OnnxEngine) => {
  const uniq = (xs: string[]) => [...new Set(xs)].sort(bySize);
  const lang = (e: OnnxEngine) => e.language || "other";
  const build = (e: OnnxEngine) => e.precision || "default";
  // Two models the catalog names alike (vits-zh-aishell3 and vits-icefall-zh-aishell3) go by their archives,
  // or only one of them could be picked.
  const label = (e: OnnxEngine) =>
    list.some((o) => o.package !== e.package && lang(o) === lang(e) && choiceOf(o) === choiceOf(e) && build(o) === build(e))
      ? e.package.replace(/^onnx:/, "")
      : choiceOf(e);
  const inLang = list.filter((e) => lang(e) === lang(current));
  const ofVoice = inLang.filter((e) => label(e) === label(current));
  return {
    languages: uniq(list.map(lang)),
    /** What the second picker is called. */
    voiceLabel: current.size ? "Size" : "Model voice",
    voices: uniq(inLang.map(label)),
    /** The chosen one of `voices`. */
    voice: label(current),
    precisions: uniq(ofVoice.map(build)),
    /** The engine for a choice: the same voice and build when it exists, else the nearest. */
    pick: (language: string, voice?: string, precision?: string): OnnxEngine | undefined => {
      const l = list.filter((e) => lang(e) === language);
      const v = voice === undefined ? l : l.filter((e) => label(e) === voice);
      const p = precision === undefined ? v : v.filter((e) => build(e) === precision);
      return p[0] ?? v[0] ?? l[0];
    },
  };
};

/** The family an engine is picked from on its page (Piper, Kitten), if the server says one: its link is one for the family. */
export const folderOf = (e: OnnxEngine): string | undefined => e.family || undefined;

/**
 * The engines as builds for the merged lists (see platformBuilds): the model of a family (Piper voices, the Kitten
 * sizes) is one link, a model with no family a variant of its own. What each is a build of is the platform's `build_of`.
 * A model that is not speech goes in the group of what it does (Speech-to-Text, Audio Conversion); its family folds
 * only with models of the same shape, and one alone in its family keeps its own name.
 */
export const onnxBuilds = (engines: OnnxEngine[]): PlatformBuild[] => {
  const keyOf = (e: OnnxEngine) => `${e.shape ?? "speech"}|${folderOf(e)}`;
  const sizeOfFamily = new Map<string, number>();
  for (const e of engines) sizeOfFamily.set(keyOf(e), (sizeOfFamily.get(keyOf(e)) ?? 0) + 1);
  const families = new Map<string, OnnxEngine[]>();
  const out: PlatformBuild[] = [];
  const taskOf = (e: OnnxEngine) => {
    const task = isSpeech(e) ? undefined : (FAMILY_TASK[folderOf(e) ?? ""] ?? SHAPE_TASK[e.shape!]);
    return task ? { task } : {};
  };
  for (const e of engines) {
    if (folderOf(e) && (isSpeech(e) || sizeOfFamily.get(keyOf(e))! > 1))
      families.set(keyOf(e), [...(families.get(keyOf(e)) ?? []), e]);
    else
      out.push({
        platform: "onnx",
        ids: [e.package],
        variant: onnxVariant(e),
        buildOf: e.build_of,
        // the runtime is the badge, not part of the name ("Kitten TTS nano 0.8 (ONNX)")
        title: e.name.replace(/\s*\(ONNX[^)]*\)\s*$/i, ""),
        tags: ["onnx"],
        description: [e.language && `Language: ${e.language}`, e.voices ? `${e.voices} voices` : "", e.license]
          .filter(Boolean)
          .join(" · "),
        ...taskOf(e),
      });
  }
  for (const list of families.values()) {
    const family = folderOf(list[0])!;
    const speech = isSpeech(list[0]);
    const noun = speech ? "voice" : "model";
    out.push({
      platform: "onnx",
      ids: list.map((e) => e.package),
      variant: familyVariant(family, list),
      buildOf: list.find((e) => e.build_of)?.build_of,
      group: speech ? family : `onnx-${list[0].shape}-${family}`,
      groupTitle: familyTitle(family),
      title: familyTitle(family),
      tags: ["onnx"],
      description: `${list.length} ${list.length === 1 ? noun : `${noun}s`}`,
      ...taskOf(list[0]),
    });
  }
  return out;
};

/** Adds the engines to the merged groups, in place (see addBuilds). */
export const addOnnx = (groups: MergedGroup[], engines: OnnxEngine[]) => addBuilds(groups, onnxBuilds(engines));

/** The install state of the ONNX builds an entry has, whichever are known; null when it has none or none is known. */
export const onnxStates = (e: MergedEntry, engines: OnnxEngine[] | null): boolean[] =>
  e.onnx && engines
    ? e.onnx.flatMap((p) => {
        const m = engines.find((x) => x.package === p);
        return m ? [m.installed] : [];
      })
    : [];
