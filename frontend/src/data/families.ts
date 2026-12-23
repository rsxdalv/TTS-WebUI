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
  /**
   * Groups of native models, beside the one named like the family, that show the same About page ("cosyvoice3" for
   * CosyVoice). Only the page is shared: the menu keeps its own grouping.
   */
  groups?: string[];
  /**
   * Other families whose About pages the same menu entry also links (AudioGen runs inside the MusicGen extension, so
   * the one MusicGen entry shows both pages): their ids.
   */
  aboutAlso?: string[];
};

const ext = (name: string) => `tts_webui_extension.${name}`;

/** The Python engine of a package as a family's variant. A name with a dot is a package of its own prefix. */
const engine = (name: string): Variant => {
  const pkg = name.includes(".") ? name : ext(name);
  return { id: "python-engine", label: "Python · Engine", href: enginePageHref(pkg), pkg };
};

/** A family known by its library page: [id, title, group, Python packages, other native groups]. */
type LibraryRow = [id: string, title: string, group: ModelGroupId, packages: string[], groups?: string[]];

/** A family whose menu entry also links the About page of another family that has no entry of its own. */
const ABOUT_ALSO: Record<string, string[]> = { musicgen: ["audiogen"] };

const LIBRARY_FAMILIES: LibraryRow[] = [
  ["bluetts", "BlueTTS", "text-to-speech", []],
  ["tortoise", "Tortoise", "text-to-speech", ["tortoise_tts"]],
  ["maha", "Maha TTS", "text-to-speech", ["maha_tts"]],
  ["mms", "MMS", "text-to-speech", ["mms"]],
  ["vall-e-x", "VALL-E X", "text-to-speech", ["vall_e_x"]],
  ["styletts2", "StyleTTS 2", "text-to-speech", ["styletts2"]],
  ["seamless-m4t", "SeamlessM4T", "text-to-speech", ["seamless_m4t"]],
  ["f5", "F5-TTS", "text-to-speech", ["f5_tts"]],
  ["xtts", "XTTS", "text-to-speech", ["xtts_simple"], ["xtts-v2"]],
  ["parler", "Parler-TTS", "text-to-speech", ["parler_tts"]],
  ["cosyvoice", "CosyVoice", "text-to-speech", ["cosyvoice"], ["cosyvoice3"]],
  ["mars5", "MARS5", "text-to-speech", ["mars5"]],
  ["dia", "Dia", "text-to-speech", ["dia"]],
  ["gpt-sovits", "GPT-SoVITS", "text-to-speech", ["gpt_sovits"]],
  ["openvoice", "OpenVoice", "text-to-speech", ["openvoice", "openvoice_v2"], ["tone-color-vc"]],
  ["piper", "Piper", "text-to-speech", ["piper_tts"]],
  ["higgs-audio", "Higgs Audio", "text-to-speech", ["higgs_v2"]],
  ["vibevoice", "VibeVoice", "text-to-speech", ["vibevoice", "vibevoice_realtime"]],
  ["kitten", "Kitten TTS", "text-to-speech", ["kitten_tts", "tts_webui_onnx.kitten_nano"], ["kitten-tts2"]],
  ["index-tts", "IndexTTS", "text-to-speech", ["index_tts"], ["index-tts2"]],
  ["voxcpm", "VoxCPM", "text-to-speech", ["vox_cpm"]],
  ["fireredtts", "FireRedTTS", "text-to-speech", ["fireredtts2"], ["fireredtts3"]],
  ["megatts3", "MegaTTS 3", "text-to-speech", ["megatts3"]],
  ["kyutai-tts", "Kyutai TTS", "text-to-speech", ["kyutai_tts"]],
  ["orpheus", "Orpheus TTS", "text-to-speech", ["orpheus"]],
  ["musicgen", "MusicGen", "audio-music-generation", ["musicgen", "audiocraft_mac"]],
  ["audiogen", "AudioGen", "audio-music-generation", []],
  ["magnet", "MAGNeT", "audio-music-generation", ["magnet"]],
  ["stable-audio", "Stable Audio", "audio-music-generation", ["stable_audio"]],
  ["mmaudio", "MMAudio", "audio-music-generation", ["mmaudio"]],
  ["moss-soundeffect", "MOSS-SoundEffect", "audio-music-generation", []],
  ["tangoflux", "TangoFlux", "audio-music-generation", ["tangoflux"]],
  ["magenta-realtime", "Magenta RealTime", "audio-music-generation", ["tts_webui_extension.magenta_rt3"], ["magenta-realtime-2", "magenta-realtime-3"]],
  ["ace-step", "ACE-Step", "audio-music-generation", ["ace_step"]],
  ["riffusion", "Riffusion", "audio-music-generation", ["riffusion"]],
  ["songbloom", "SongBloom", "audio-music-generation", ["songbloom"]],
  ["rvc", "RVC", "audio-conversion", ["rvc"]],
  ["demucs", "Demucs", "audio-conversion", ["demucs"], ["htdemucs", "htdemucs-6stems"]],
  ["vocos", "Vocos", "audio-conversion", ["vocos"]],
  ["audio-separator", "Audio Separator", "audio-conversion", ["audio_separator"]],
  ["karafan", "KaraFan", "audio-conversion", ["karafan"]],
  ["ultrasinger", "UltraSinger", "audio-conversion", ["ultrasinger"]],
  ["resemble-enhance", "Resemble Enhance", "audio-conversion", ["resemble_enhance"]],
  ["ap-bwe", "AP-BWE", "audio-conversion", ["ap_bwe"]],
  ["rnnoise", "RNNoise", "audio-conversion", ["pyrnnoise"]],
  ["playdiffusion", "PlayDiffusion", "audio-conversion", ["tts_webui_extension.playdiffusion"]],
  ["whisper", "Whisper", "speech-to-text", ["whisper"]],
  ["kitten-asr", "Kitten-ASR", "speech-to-text", ["tts_webui_extension.kitten_asr", "tts_webui_onnx.kitten_asr_small_enhanced"]],
  ["kimi-audio", "Kimi Audio", "conversational-ai", ["kimi_audio"]],
  ["mimo-audio", "MiMo-Audio", "conversational-ai", ["mimo_audio"]],
];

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
    library: true,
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
  ...LIBRARY_FAMILIES.map(
    ([id, title, group, packages, groups]): Family => ({
      id,
      title,
      group,
      variants: [...packages.map(engine), ...spaceVariants(id)],
      library: true,
      ...(groups ? { groups } : {}),
      ...(ABOUT_ALSO[id] ? { aboutAlso: ABOUT_ALSO[id] } : {}),
    })
  ),
];

export const familyAboutHref = (id: string) => `/about/${id}`;
