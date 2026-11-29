/**
 * Model families, for the "Folded" menu demo: one entry per model (Kokoro), and
 * under it the ways this app can run or open it (variants). A variant is a build
 * or a page, not a model: the same weights in another runtime, or the same
 * engine drawn by another UI.
 *
 * Demo only: the menu and the Folded pages read this file; the catalog
 * (extensions.json) has no `family` field yet. Variants link to the pages that
 * already exist, so nothing here duplicates a page.
 */
import { STAGES, stageHref, type StageId } from "../zero-gradio/registry";
import { parseSpaceId, spaceHref } from "../functions/hfSpace";
import hfSpaces from "./hf-spaces.json";
import type { ModelGroupId } from "./models";

export type Variant = {
  id: string;
  /** Short name in the menu and the dropdown. */
  label: string;
  /** What runs the model: the first thing that tells two builds apart. */
  runtime: string;
  blurb: string;
  /** The page that exists for it today. */
  href: string;
  /** The extension package behind it, when installing it is a separate step. */
  pkg?: string;
};

/** A link on a family's About page: where to read more about the model. */
export type AboutLink = {
  label: string;
  /** https only (the page opens it in a new tab, no referrer). */
  href: string;
  note: string;
};

export type Family = {
  id: string;
  title: string;
  group: ModelGroupId;
  blurb: string;
  variants: Variant[];
  /** The About page: what the model is, where it comes from, and a warning when one is due. */
  about?: {
    summary: string;
    links: AboutLink[];
    caution?: string;
  };
};

const ext = (name: string) => `tts_webui_extension.${name}`;

const STAGE_RUNTIME: Record<StageId, string> = {
  classic: "Python engine with Gradio",
  mirror: "Python engine with Gradio",
  lite: "Python shim, no Gradio",
  custom: "Python shim if running, else Gradio",
};

/**
 * Zero-Gradio's stages (Classic, Mirror, Lite, Custom) as variants of an engine,
 * one each, so the menu lists them beside the other builds instead of behind one
 * entry. Taken from STAGES, so a new stage shows up here without an edit.
 */
const zeroGradioVariants = (engine: string, pkg: string): Variant[] =>
  STAGES.map((s) => ({
    id: `zero-gradio-${s.id}`,
    label: `Zero-Gradio · ${s.name}`,
    runtime: STAGE_RUNTIME[s.id],
    blurb: `Zero-Gradio, stage ${s.name}: ${s.blurb}.`,
    href: stageHref(engine, s.id),
    pkg,
  }));

/**
 * Hugging Face Spaces of a family (hf-spaces.json) as variants: the model runs on
 * Hugging Face, and the page is /spaces/<owner>/<name>. A growing list lives in
 * that file rather than in extensions.json, which lists installable code.
 */
const spaceVariants = (family: string): Variant[] =>
  (hfSpaces as { id: string; family: string; note?: string }[])
    .filter((s) => s.family === family && parseSpaceId(s.id))
    .map((s) => ({
      id: `space-${s.id.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
      label: `HF Space · ${s.id}`,
      runtime: "Hugging Face Space (their server)",
      blurb: s.note ?? "A Hugging Face Space, shown in a sandboxed frame or opened on huggingface.co.",
      href: spaceHref(s.id),
    }));

export const FAMILIES: Family[] = [
  {
    id: "kokoro",
    title: "Kokoro",
    group: "text-to-speech",
    blurb: "Kokoro 82M by hexgrad: a small, fast TTS model. Same weights, several ways to run and open it.",
    variants: [
      {
        id: "python-react",
        label: "Python · React page",
        runtime: "Python engine (own venv)",
        blurb: "The engine process of the Kokoro extension, driven by this app's own page.",
        href: "/text-to-speech/kokoro",
        pkg: ext("kokoro"),
      },
      {
        id: "python-gradio",
        label: "Python · Gradio tab",
        runtime: "Python engine (own venv)",
        blurb: "The same engine drawn by Gradio's own page (needs the Gradio host).",
        href: "/gradio/kokoro",
        pkg: ext("kokoro"),
      },
      ...zeroGradioVariants("kokoro", ext("kokoro")),
      {
        id: "audiocpp-q8",
        label: "audio.cpp · q8 GGUF",
        runtime: "audio.cpp server, no Python",
        blurb: "181 MB quantized weights, 49 voices in seven languages, run by the audio.cpp server.",
        href: "/audiocpp",
        pkg: "audiocpp_kokoro_82m",
      },
      ...spaceVariants("kokoro"),
    ],
    // Links taken from the model card at huggingface.co/hexgrad/Kokoro-82M (read 2026-11-29).
    about: {
      summary:
        "Kokoro is an open-weight text-to-speech model with 82 million parameters, made by hexgrad. It is built on the StyleTTS 2 architecture with an ISTFTNet decoder, and it is small and fast enough to run on a laptop GPU or a CPU.",
      links: [
        {
          label: "Official demo (Hugging Face Space)",
          href: "https://huggingface.co/spaces/hexgrad/Kokoro-TTS",
          note: "The author's own Space. It cannot be shown inside this app (it refuses framing), so it opens on huggingface.co.",
        },
        {
          label: "GitHub: hexgrad/kokoro",
          href: "https://github.com/hexgrad/kokoro",
          note: "The kokoro Python package, usage and advanced options.",
        },
        {
          label: "Model card: hexgrad/Kokoro-82M",
          href: "https://huggingface.co/hexgrad/Kokoro-82M",
          note: "The weights, the voice list, samples, evaluation and the license. This is the project's home page.",
        },
        {
          label: "Paper: StyleTTS 2",
          href: "https://arxiv.org/abs/2306.07691",
          note: "Li et al. 2023, the architecture Kokoro is built on. Kokoro has no paper of its own.",
        },
        {
          label: "Paper: ISTFTNet",
          href: "https://arxiv.org/abs/2203.02395",
          note: "The decoder design the model card cites.",
        },
        {
          label: "GitHub: hexgrad/misaki",
          href: "https://github.com/hexgrad/misaki",
          note: "The grapheme-to-phoneme library Kokoro uses to turn text into phonemes.",
        },
      ],
      caution:
        "Kokoro has no official website. Its model card warns that sites with \"kokoro\" in the domain name (such as kokorottsai and kokorotts) are not owned by or affiliated with the author, and are likely scams.",
    },
  },
];

export const familyHref = (id: string) => `/folded/${id}`;
export const familyAboutHref = (id: string) => `/folded/${id}/about`;

const key = (family: string) => `folded:${family}`;

/** The variant the user picked last for a family (kept in this browser only). */
export const savedVariant = (family: Family): string | null => {
  try {
    const id = localStorage.getItem(key(family.id));
    return family.variants.some((v) => v.id === id) ? id : null;
  } catch {
    return null;
  }
};

export const saveVariant = (family: string, id: string) => {
  try {
    localStorage.setItem(key(family), id);
  } catch {
    /* private window or blocked storage: the pick lasts until the page closes */
  }
};
