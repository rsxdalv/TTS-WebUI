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
import { enginePageHref } from "../functions/enginePath";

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
  /** The audio.cpp model id, when audio.cpp runs it: its installed state comes from audio.cpp, not from pkg. */
  audiocpp?: string;
};

/** What a link on the About page is: it decides the section, the icon and the colour. */
export type AboutKind = "demo" | "code" | "weights" | "library" | "paper" | "article";

/** A link on a family's About page: where to read more about the model. */
export type AboutLink = {
  kind: AboutKind;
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
    /** One line under the title. */
    tagline: string;
    summary: string;
    /** Short facts shown as chips under the title. */
    facts: string[];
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
        href: "/react/text-to-speech/kokoro",
        pkg: ext("kokoro"),
      },
      {
        id: "python-gradio",
        label: "Python · Gradio tab",
        runtime: "Python engine (own venv)",
        blurb: "The same engine drawn by Gradio's own page, in its own process.",
        href: enginePageHref("tts_webui_extension.kokoro"),
        pkg: ext("kokoro"),
      },
      ...zeroGradioVariants("kokoro", ext("kokoro")),
      {
        id: "audiocpp-q8",
        label: "audio.cpp · q8 GGUF",
        runtime: "audio.cpp server, no Python",
        blurb: "181 MB quantized weights, 49 voices in seven languages, run by the audio.cpp server.",
        href: "/audiocpp/kokoro-82m",
        pkg: "audiocpp_kokoro_82m",
        audiocpp: "kokoro-82m",
      },
      ...spaceVariants("kokoro"),
    ],
    // Links taken from the model card at huggingface.co/hexgrad/Kokoro-82M (read 2026-11-29).
    about: {
      tagline: "A small, fast, open-weight text-to-speech model.",
      summary:
        "Kokoro has 82 million parameters and is made by hexgrad. It is built on the StyleTTS 2 architecture with an ISTFTNet decoder. The model card is its home page: there is no separate website, and no paper of Kokoro's own.",
      facts: ["82M parameters", "StyleTTS 2", "ISTFTNet decoder", "by hexgrad"],
      links: [
        {
          kind: "demo",
          label: "Official demo",
          href: "https://huggingface.co/spaces/hexgrad/Kokoro-TTS",
          note: "The author's own Hugging Face Space. It refuses to be shown inside other sites, so it opens on huggingface.co.",
        },
        {
          kind: "code",
          label: "kokoro on GitHub",
          href: "https://github.com/hexgrad/kokoro",
          note: "The Python package, with usage and advanced options.",
        },
        {
          kind: "weights",
          label: "Model card",
          href: "https://huggingface.co/hexgrad/Kokoro-82M",
          note: "The weights, voices, samples, evaluation and license.",
        },
        {
          kind: "library",
          label: "Misaki on GitHub",
          href: "https://github.com/hexgrad/misaki",
          note: "The grapheme-to-phoneme library that turns text into phonemes for Kokoro.",
        },
        {
          kind: "paper",
          label: "StyleTTS 2",
          href: "https://arxiv.org/abs/2306.07691",
          note: "Li et al., 2023. The architecture Kokoro is built on.",
        },
        {
          kind: "paper",
          label: "ISTFTNet",
          href: "https://arxiv.org/abs/2203.02395",
          note: "The decoder design the model card cites.",
        },
      ],
    },
  },
  {
    id: "pocket-tts",
    title: "Pocket TTS",
    group: "text-to-speech",
    blurb: "Kyutai's Pocket TTS: a 100M-parameter text-to-speech model with voice cloning that runs on a CPU.",
    variants: [
      {
        id: "audiocpp-en-q8",
        label: "audio.cpp · English q8",
        runtime: "audio.cpp server, no Python",
        blurb: "The 100M English model as a q8 GGUF with three voices, run by the audio.cpp server. Cancel works mid-generation.",
        href: "/audiocpp/pocket-tts-en",
        pkg: "audiocpp_pocket_tts_en",
        audiocpp: "pocket-tts-en",
      },
      {
        id: "audiocpp-small-18m",
        label: "audio.cpp · Small 18M (experimental)",
        runtime: "audio.cpp server, no Python",
        blurb: "An English 18M-parameter small model (ReFL, f32 GGUF, 110 MB). audio.cpp marks it experimental.",
        href: "/audiocpp/pocket-tts-small-english-18m-refl-f32",
        pkg: "audiocpp_pocket_tts_small_english_18m_refl_f32",
        audiocpp: "pocket-tts-small-english-18m-refl-f32",
      },
    ],
    // From Kyutai's README (github.com/kyutai-labs/pocket-tts) and the model's Hugging Face metadata, read 2026-11-29.
    about: {
      tagline: "A tiny text-to-speech model that runs in real time on a CPU.",
      summary:
        "Pocket TTS is Kyutai's lightweight TTS, built so that you do not need a GPU. The main model has 100 million parameters and there are English models down to 1.9 million. It streams audio with about 200 ms to the first chunk, runs about 6 times faster than real time on a MacBook Air M4 using two CPU cores, supports voice cloning, and can take very long texts. It speaks English, French, German, Portuguese, Italian, Spanish and Dutch.",
      facts: ["100M parameters", "Runs on CPU", "~200 ms to first audio", "Voice cloning", "CC-BY-4.0", "by Kyutai"],
      links: [
        {
          kind: "demo",
          label: "Try it in the browser",
          href: "https://kyutai.org/pocket-tts/",
          note: "Kyutai's own demo page: type text, pick a voice and generate, with nothing to install.",
        },
        {
          kind: "code",
          label: "pocket-tts on GitHub",
          href: "https://github.com/kyutai-labs/pocket-tts",
          note: "A Python API and a command line, installed with pip install pocket-tts. No GPU build of PyTorch needed.",
        },
        {
          kind: "weights",
          label: "Model card",
          href: "https://huggingface.co/kyutai/pocket-tts",
          note: "The weights, under CC-BY-4.0. Gated: you need a Hugging Face account and must accept Kyutai's terms.",
        },
        {
          kind: "paper",
          label: "Continuous Audio Language Models",
          href: "https://arxiv.org/abs/2509.06926",
          note: "The paper that the model card and the README list for Pocket TTS.",
        },
        {
          kind: "article",
          label: "A high-quality TTS with voice cloning that runs on CPU",
          href: "https://kyutai.org/blog/2026-01-13-pocket-tts/",
          note: "Kyutai's announcement and first tech report, January 2026.",
        },
        {
          kind: "article",
          label: "Building a Pocket TTS with a drifting objective",
          href: "https://kyutai.org/blog/2026-09-28-pocket-tts-drifting/",
          note: "Tech report, September 2026.",
        },
        {
          kind: "article",
          label: "The tiny TTS was actually 10x too big",
          href: "https://kyutai.org/blog/2026-10-20-pocket-tts-small/",
          note: "Tech report on the small models, October 2026.",
        },
      ],
      caution:
        "The weights on Hugging Face are gated. Kyutai's terms of use prohibit, among other things, cloning a voice without explicit and lawful consent and presenting generated audio as a real recording.",
    },
  },
  {
    id: "chatterbox",
    title: "Chatterbox",
    group: "text-to-speech",
    blurb: "Resemble AI's open-source Chatterbox family: expressive speech with zero-shot voice cloning, in English and 23+ languages.",
    variants: [
      {
        id: "python-react",
        label: "Python · React page",
        runtime: "Python engine (own venv)",
        blurb: "The engine process of the Chatterbox extension, driven by this app's own page: expressive speech with reference-audio voice cloning.",
        href: "/react/text-to-speech/chatterbox",
        pkg: ext("chatterbox"),
      },
      {
        id: "audiocpp-q8",
        label: "audio.cpp · Q8_0",
        runtime: "audio.cpp server, no Python",
        blurb: "The multilingual Chatterbox as a q8 GGUF, about 2 GB: text-to-speech, voice cloning and voice conversion, run by the audio.cpp server.",
        href: "/audiocpp/chatterbox-q8-0",
        pkg: "audiocpp_chatterbox_q8_0",
        audiocpp: "chatterbox-q8-0",
      },
      {
        id: "audiocpp-turbo-q8",
        label: "audio.cpp · Turbo Q8_0",
        runtime: "audio.cpp server, no Python",
        blurb: "Chatterbox Turbo, the distilled 350M English model, as a q8 GGUF (666 MB), run by the audio.cpp server. audio.cpp lists it as testing.",
        href: "/audiocpp/chatterbox-turbo-q8-0",
        pkg: "audiocpp_chatterbox_turbo_q8_0",
        audiocpp: "chatterbox-turbo-q8-0",
      },
      ...spaceVariants("chatterbox"),
    ],
    // From the official README (github.com/resemble-ai/chatterbox) and the models' Hugging Face metadata, read 2026-11-29.
    about: {
      tagline: "A family of open-source text-to-speech models with zero-shot voice cloning.",
      summary:
        "Chatterbox is a family of open-source TTS models from Resemble AI. The original has 500 million parameters and lets you tune exaggeration and guidance. Chatterbox-Turbo (350M, English) is built for low-latency voice agents and understands tags such as [laugh] and [cough]. Chatterbox-Nano (110M, English) targets CPUs. Multilingual V3 (500M) covers 23 or more languages, and six single-language finetunes exist for Chinese, Spanish (Latin America and Spain), Portuguese (Brazil and Portugal) and Hindi. The reference code puts Resemble AI's Perth watermark in everything it generates.",
      facts: ["500M / 350M / 110M models", "23+ languages", "Zero-shot voice cloning", "Perth watermark", "MIT license", "by Resemble AI"],
      links: [
        {
          kind: "demo",
          label: "Original Chatterbox demo",
          href: "https://huggingface.co/spaces/ResembleAI/Chatterbox",
          note: "Resemble AI's own Hugging Face Space for the original model. It opens on huggingface.co.",
        },
        {
          kind: "demo",
          label: "Chatterbox-Turbo demo",
          href: "https://huggingface.co/spaces/ResembleAI/chatterbox-turbo-demo",
          note: "The English Turbo model, with paralinguistic tags such as [laugh]. Also in the Folded menu, where it opens inside this app.",
        },
        {
          kind: "demo",
          label: "Listen to samples",
          href: "https://resemble-ai.github.io/chatterbox_demopage/",
          note: "Audio samples from the original model, on Resemble AI's demo page.",
        },
        {
          kind: "code",
          label: "chatterbox on GitHub",
          href: "https://github.com/resemble-ai/chatterbox",
          note: "The Python package, installed with pip install chatterbox-tts. Kept as a public archive: no support or updates.",
        },
        {
          kind: "weights",
          label: "Model card: Chatterbox",
          href: "https://huggingface.co/ResembleAI/chatterbox",
          note: "The original and multilingual weights. MIT license, not gated.",
        },
        {
          kind: "weights",
          label: "Model card: Chatterbox-Turbo",
          href: "https://huggingface.co/ResembleAI/chatterbox-turbo",
          note: "The 350M English model, distilled for speed.",
        },
        {
          kind: "weights",
          label: "Model card: Chatterbox-Nano",
          href: "https://huggingface.co/ResembleAI/chatterbox-nano",
          note: "The 110M model for on-device and CPU use.",
        },
        {
          kind: "library",
          label: "Perth on GitHub",
          href: "https://github.com/resemble-ai/perth",
          note: "Resemble AI's watermarker, used to mark generated audio and to detect the mark.",
        },
        {
          kind: "article",
          label: "Why Resemble AI went all in on deepfake detection",
          href: "https://www.resemble.ai/resources/why-a-former-voice-ai-company-went-all-in-on-deepfake-detection",
          note: "Resemble AI's account of why it moved away from voice AI, the reason Chatterbox is retired.",
        },
      ],
      caution:
        "Chatterbox is retired. As of August 2026 its README calls it retired research that is no longer maintained, and says Resemble AI no longer sells text-to-speech or voice cloning. The code and weights stay public under the MIT license, with no support or updates.",
    },
  },
];

export const familyHref = (id: string) => `/folded/${id}`;
/** The About page of a family: /about/kokoro. (It was /folded/kokoro/about; that address redirects here.) */
export const familyAboutHref = (id: string) => `/about/${id}`;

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
