import type { MergedEntry, MergedGroup, MergedVariant } from "./merged";
import { onnxEngineHref, type OnnxEngine } from "./onnxEngines";

/**
 * The ONNX engines in /merged: another build of a model the catalog already has
 * (a variant after the Python ones), or an entry of their own. Named runtime first
 * like the other variants: "ONNX · React page" (the platform's own page, /onnx/<package>).
 */
export const ONNX_REACT = "ONNX · React page";

/**
 * An ONNX engine that is another build of a catalog entry, by package: ONNX package -> the extension package of
 * the entry it joins. Explicit, because the names differ ("Kitten TTS nano 0.8 (ONNX)" and "Kitten TTS").
 * Engines not listed are entries of their own.
 */
export const ONNX_BUILD_OF: Record<string, string> = {
  "tts_webui_onnx.kitten_nano": "tts_webui_extension.kitten_tts",
};

/** The Kitten TTS entry: every ONNX model of the kitten family (nano, micro, mini) is another build of it. */
const KITTEN_PKG = "tts_webui_extension.kitten_tts";

/** The extension package of the entry an engine is another build of, if any: the pinned ones by name, a Kitten model by family. */
const buildOf = (e: OnnxEngine): string | undefined =>
  ONNX_BUILD_OF[e.package] ?? (e.family === "kitten" ? KITTEN_PKG : undefined);

/**
 * The folder an engine goes in when it has no entry to join: its family ("piper") for a model installed from the
 * catalog, so hundreds of voices are one folder and not hundreds of entries. None for a pinned one or one whose
 * family is not known (it is an entry of its own).
 */
const folderOf = (e: OnnxEngine): string | undefined => (!buildOf(e) && e.user && e.family ? e.family : undefined);

/** A folder family that is another build of an entry the catalog already has: its voices go in that entry's submenu. */
const FOLDER_JOINS: Record<string, string> = { piper: "tts_webui_extension.piper_tts" };

const cap = (s: string) => s.slice(0, 1).toUpperCase() + s.slice(1);

/** The pinned model is "ONNX · React page"; a model installed from the catalog says which one, as several join an entry. */
const variantLabel = (e: OnnxEngine) => (e.user ? `ONNX · ${e.name}` : ONNX_REACT);

/** A variant of a folder's entry: the voice's name within its language, and the language it is listed under. */
export type OnnxVariant = MergedVariant & { language?: string };
/** An entry that is a folder of voices of one family (see onnxSubmenu). */
export type OnnxFolderEntry = MergedEntry & { folder?: string; onnxVoices?: OnnxVariant[] };

export const onnxVariant = (e: OnnxEngine): MergedVariant => ({
  id: `onnx-${e.package}`,
  label: variantLabel(e),
  href: onnxEngineHref(e.package),
});

/** "Piper en_US, amy, low" in the en_US folder is "amy, low". */
const voiceName = (e: OnnxEngine) => {
  const at = e.language ? e.name.indexOf(`${e.language}, `) : -1;
  return at >= 0 ? e.name.slice(at + e.language.length + 2) : e.name;
};

const folderVariant = (e: OnnxEngine): OnnxVariant => ({
  id: `onnx-${e.package}`,
  label: voiceName(e),
  href: onnxEngineHref(e.package),
  language: e.language || "other",
});

const folderEntry = (family: string, engines: OnnxEngine[]): OnnxFolderEntry => {
  const languages = new Set(engines.map((e) => e.language || "other"));
  return {
    title: `${cap(family)} (ONNX)`,
    description: `${engines.length} ${engines.length === 1 ? "voice" : "voices"} · ${languages.size} ${languages.size === 1 ? "language" : "languages"}`,
    href: "/onnx",
    variants: engines.map(folderVariant),
    onnx: engines.map((e) => e.package),
    kind: "engine",
    folder: family,
  };
};

/** A node of the sidebar below an entry: a link, or a folder of links. */
export type OnnxNode = { href: string; text: string; subroutes?: OnnxNode[] };

/** The voices of a folder by language, languages in order, each voice a link. */
const languageNodes = (family: string, variants: { language?: string; label: string; href: string }[]): OnnxNode[] => {
  const by = new Map<string, OnnxNode[]>();
  for (const v of variants) {
    const l = v.language || "other";
    by.set(l, [...(by.get(l) ?? []), { href: v.href, text: v.label }]);
  }
  return [...by.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([l, voices]) => ({
      href: `/onnx#${family}-${l}`,
      text: `${l} (${voices.length})`,
      subroutes: voices.sort((a, b) => a.text.localeCompare(b.text)),
    }));
};

/**
 * What is under a folder entry in the menu: its voices by language. Null for an entry that is not a folder (it has
 * the ordinary submenu).
 */
export const onnxSubmenu = (e: MergedEntry, base: { href: string; text: string }[] = []): OnnxNode[] | null => {
  const { folder: f, onnxVoices } = e as OnnxFolderEntry;
  if (!f) return null;
  if (!onnxVoices) return languageNodes(f, e.variants as OnnxVariant[]);
  // the voices join an entry that has its own ways to open (its variants): the folder is one more item after them
  const own = base.length > 0 ? base : e.variants.map((v) => ({ href: v.href, text: v.label }));
  return [...own, { href: `/onnx#${f}`, text: `ONNX · ${cap(f)} (${onnxVoices.length})`, subroutes: languageNodes(f, onnxVoices) }];
};

/**
 * What is under the ONNX entry of the menu: a link per model, except the voices of a family (Piper), which are one
 * folder with the languages in it.
 */
export const onnxMenu = (engines: OnnxEngine[]): OnnxNode[] => {
  const folders = new Map<string, OnnxEngine[]>();
  const out: OnnxNode[] = [];
  for (const e of engines) {
    const f = folderOf(e);
    if (f) folders.set(f, [...(folders.get(f) ?? []), e]);
    else out.push({ href: onnxEngineHref(e.package), text: e.name });
  }
  for (const [f, list] of folders) {
    out.push({ href: `/onnx#${f}`, text: `${cap(f)} (${list.length})`, subroutes: languageNodes(f, list.map(folderVariant)) });
  }
  return out;
};

/**
 * Adds the engines to the merged groups, in place: a variant (and its package in the entry's `onnx` list, which
 * is where its install state is read from) on the entry it is a build of (a Kitten model joins Kitten TTS); the
 * models of one family installed from the catalog (Piper) in one folder entry; else an entry of its own at the end of
 * Text-to-Speech, where the ONNX platform's speech models belong.
 */
export const addOnnx = (groups: MergedGroup[], engines: OnnxEngine[]) => {
  const lonely: MergedEntry[] = [];
  const folders = new Map<string, OnnxEngine[]>();
  for (const e of engines) {
    const pkg = buildOf(e);
    const target = pkg ? groups.flatMap((g) => g.entries).find((x) => x.pkg === pkg) : undefined;
    if (target) {
      target.variants.push(onnxVariant(e));
      target.onnx = [...(target.onnx ?? []), e.package];
    } else if (folderOf(e)) {
      folders.set(folderOf(e)!, [...(folders.get(folderOf(e)!) ?? []), e]);
    } else {
      lonely.push({
        title: e.name,
        description: [e.language && `Language: ${e.language}`, e.voices ? `${e.voices} voices` : "", e.license]
          .filter(Boolean)
          .join(" · "),
        href: onnxEngineHref(e.package),
        variants: [onnxVariant(e)],
        onnx: [e.package],
        kind: "engine",
      });
    }
  }
  for (const [family, list] of folders) {
    const pkg = FOLDER_JOINS[family];
    const target = pkg ? groups.flatMap((g) => g.entries).find((x) => x.pkg === pkg) : undefined;
    if (target) {
      Object.assign(target, { folder: family, onnxVoices: list.map(folderVariant) });
      target.onnx = [...(target.onnx ?? []), ...list.map((e) => e.package)];
    } else lonely.push(folderEntry(family, list));
  }
  if (lonely.length === 0) return;
  const tts = groups.find((g) => g.id === "text-to-speech");
  if (tts) tts.entries.push(...lonely);
  else groups.push({ id: "text-to-speech", title: "Text-to-Speech", entries: lonely });
};

/** The install state of the ONNX builds an entry has, whichever are known; null when it has none or none is known. */
export const onnxStates = (e: MergedEntry, engines: OnnxEngine[] | null): boolean[] =>
  e.onnx && engines
    ? e.onnx.flatMap((p) => {
        const m = engines.find((x) => x.package === p);
        return m ? [m.installed] : [];
      })
    : [];
