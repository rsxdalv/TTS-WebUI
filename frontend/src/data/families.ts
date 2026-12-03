/**
 * What the app knows about a model beside the ways to run it: its About page and the Hugging Face Spaces of its
 * family, found by the model's extension package (`variants[].pkg`) or, for native models with no Python build
 * (Pocket TTS), by the group id the platform sends (the family's id). The ways to run a model are not here: the
 * engines and the native platforms (audio.cpp, ONNX) list their own.
 *
 * The catalog (extensions.json) has no `family` field yet.
 */
import { parseSpaceId, spaceHref } from "../functions/hfSpace";
import hfSpaces from "./hf-spaces.json";
import type { ModelGroupId } from "./models";
import { enginePageHref } from "../functions/enginePath";
import type { AboutBody } from "../about/schema";

export type Variant = {
  id: string;
  /** Short name in the menu. */
  label: string;
  /** The page that exists for it today. */
  href: string;
  /** The extension package behind it, when installing it is a separate step. */
  pkg?: string;
};

export type { AboutKind, AboutLink } from "../about/schema";

export type Family = {
  id: string;
  title: string;
  group: ModelGroupId;
  variants: Variant[];
  /** The About page written here, in the app: what the model is, where it comes from, and a warning when one is due. */
  about?: AboutBody;
  /**
   * The family has a page in the About library (`<id>.json`, see about/library.ts): every build of the model, the
   * Python extension or a native one, links to it. When `about` is also set it is what shows while the library
   * answers, and when it does not.
   */
  library?: boolean;
};

const ext = (name: string) => `tts_webui_extension.${name}`;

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
      href: spaceHref(s.id),
    }));

export const FAMILIES: Family[] = [
  {
    // Its About page is in the library (public/about-library/bark.json): the Python extension and any native Bark build show the same one.
    id: "bark",
    title: "Bark",
    group: "text-to-speech",
    variants: [{ id: "python-engine", label: "Python · Engine", href: enginePageHref(ext("bark")), pkg: ext("bark") }],
    library: true,
  },
  {
    id: "kokoro",
    title: "Kokoro",
    group: "text-to-speech",
    variants: [
      {
        id: "python-react",
        label: "Python · React page",
        href: enginePageHref(ext("kokoro")) + "?stage=bundled",
        pkg: ext("kokoro"),
      },
      {
        id: "python-engine",
        label: "Python · Engine",
        href: enginePageHref(ext("kokoro")),
        pkg: ext("kokoro"),
      },
      ...spaceVariants("kokoro"),
    ],
    library: true,
  },
  {
    id: "pocket-tts",
    title: "Pocket TTS",
    group: "text-to-speech",
    variants: [],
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
    variants: [
      {
        id: "python-react",
        label: "Python · React page",
        href: enginePageHref(ext("chatterbox")) + "?stage=bundled",
        pkg: ext("chatterbox"),
      },
      ...spaceVariants("chatterbox"),
    ],
    library: true,
  },
];

export const familyAboutHref = (id: string) => `/about/${id}`;
