import type { MergedEntry, MergedGroup, MergedVariant } from "./merged";
import { addBuilds, type PlatformBuild } from "./platformBuilds";
import { onnxEngineHref, type OnnxEngine } from "./onnxEngines";

/**
 * The ONNX engines in the merged lists: another build of a model the catalog already has
 * (a variant after the Python ones), or an entry of their own. Named runtime first
 * like the other variants: "ONNX · React page" (the platform's own page, /onnx/<package>).
 */
export const ONNX_REACT = "ONNX · React page";

const cap = (s: string) => s.slice(0, 1).toUpperCase() + s.slice(1);

/** The pinned model is "ONNX · React page"; a model installed from the catalog says which one, as several join an entry. */
const variantLabel = (e: OnnxEngine) => (e.user ? `ONNX · ${e.name}` : ONNX_REACT);

export const onnxVariant = (e: OnnxEngine): MergedVariant => ({
  id: `onnx-${e.package}`,
  label: variantLabel(e),
  href: onnxEngineHref(e.package),
});

/** The model of a family the link opens: the first installed one, else the first. */
const firstOf = (list: OnnxEngine[]) => list.find((e) => e.installed) ?? list[0];

/** One link for a whole family (hundreds of Piper voices, the Kitten sizes): its page picks language, voice or size, and precision. */
const familyVariant = (family: string, list: OnnxEngine[]): MergedVariant => ({
  id: `onnx-family-${family}`,
  label: `ONNX · ${cap(family)}`,
  href: onnxEngineHref(firstOf(list).package),
});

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
  const inLang = list.filter((e) => lang(e) === lang(current));
  const ofVoice = inLang.filter((e) => choiceOf(e) === choiceOf(current));
  return {
    languages: uniq(list.map(lang)),
    /** What the second picker is called. */
    voiceLabel: current.size ? "Size" : "Model voice",
    voices: uniq(inLang.map(choiceOf)),
    precisions: uniq(ofVoice.map((e) => e.precision || "default")),
    /** The engine for a choice: the same voice and build when it exists, else the nearest. */
    pick: (language: string, voice?: string, precision?: string): OnnxEngine | undefined => {
      const l = list.filter((e) => lang(e) === language);
      const v = voice === undefined ? l : l.filter((e) => choiceOf(e) === voice);
      const p = precision === undefined ? v : v.filter((e) => (e.precision || "default") === precision);
      return p[0] ?? v[0] ?? l[0];
    },
  };
};

/** The family an engine is picked from on its page (Piper, Kitten), if the server says one: its link is one for the family. */
export const folderOf = (e: OnnxEngine): string | undefined => e.family || undefined;

/** A node of the sidebar below an entry. */
export type OnnxNode = { href: string; text: string };

/**
 * What is under the ONNX entry of the menu: a link per model, except a family of catalog voices (Piper), which is one
 * link; its page has the pickers.
 */
export const onnxMenu = (engines: OnnxEngine[]): OnnxNode[] => {
  const folders = new Map<string, OnnxEngine[]>();
  const out: OnnxNode[] = [];
  for (const e of engines) {
    const f = folderOf(e);
    if (f) folders.set(f, [...(folders.get(f) ?? []), e]);
    else out.push({ href: onnxEngineHref(e.package), text: e.name });
  }
  for (const [f, list] of folders) out.push({ href: familyVariant(f, list).href, text: `${cap(f)} (${list.length})` });
  return out;
};

/**
 * The engines as builds for the merged lists (see platformBuilds): the model of a family (Piper voices, the Kitten
 * sizes) is one link, a model with no family a variant of its own. What each is a build of is the platform's `build_of`.
 */
export const onnxBuilds = (engines: OnnxEngine[]): PlatformBuild[] => {
  const families = new Map<string, OnnxEngine[]>();
  const out: PlatformBuild[] = [];
  for (const e of engines) {
    const f = folderOf(e);
    if (f) families.set(f, [...(families.get(f) ?? []), e]);
    else
      out.push({
        platform: "onnx",
        ids: [e.package],
        variant: onnxVariant(e),
        buildOf: e.build_of,
        title: e.name,
        description: [e.language && `Language: ${e.language}`, e.voices ? `${e.voices} voices` : "", e.license]
          .filter(Boolean)
          .join(" · "),
      });
  }
  for (const [family, list] of families)
    out.push({
      platform: "onnx",
      ids: list.map((e) => e.package),
      variant: familyVariant(family, list),
      buildOf: list.find((e) => e.build_of)?.build_of,
      group: family,
      groupTitle: `${cap(family)} (ONNX)`,
      title: `${cap(family)} (ONNX)`,
      description: `${list.length} ${list.length === 1 ? "voice" : "voices"}`,
    });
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
