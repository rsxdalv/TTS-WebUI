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

export const onnxVariant = (e: OnnxEngine): MergedVariant => ({
  id: `onnx-${e.package}`,
  label: ONNX_REACT,
  href: onnxEngineHref(e.package),
});

/**
 * Adds the engines to the merged groups, in place: a variant (and its package in the entry's `onnx` list, which
 * is where its install state is read from) on the entry it is a build of; else an entry of its own at the end of
 * Text-to-Speech, where the ONNX platform's speech models belong.
 */
export const addOnnx = (groups: MergedGroup[], engines: OnnxEngine[]) => {
  const lonely: MergedEntry[] = [];
  for (const e of engines) {
    const pkg = ONNX_BUILD_OF[e.package];
    const target = pkg ? groups.flatMap((g) => g.entries).find((x) => x.pkg === pkg) : undefined;
    if (target) {
      target.variants.push(onnxVariant(e));
      target.onnx = [...(target.onnx ?? []), e.package];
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
