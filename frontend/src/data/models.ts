import { enginePageHref } from "../functions/enginePath";
/**
 * The models the Home page and the three list pages (Text-to-Speech, Audio/Music
 * Generation, Audio Conversion) show, as data: one card each.
 *
 * `pkg` is the extension package that runs the model, when there is one; with
 * it the card shows whether it is installed (see useInstalledEngines).
 */
/** A page or tool that belongs to a model besides its main page (Bark's Voices, Settings, ...); `external` opens in a new tab. */
export type ModelPage = { label: string; href: string; external?: boolean };

export type Model = {
  title: string;
  description: string;
  href: string;
  projectLink?: string;
  pkg?: string;
  tags?: string[];
  /**
   * The React page is turned off in the menus and the merged lists: the entry opens the engine's page instead, and the
   * React page stays reachable at `href` and listed in Engines > React page, labelled disabled.
   */
  disabled?: boolean;
  /** The model's other pages and tools: listed under it in the menu and the lists. */
  pages?: ModelPage[];
};

export type ModelGroupId =
  | "text-to-speech"
  | "speech-to-text"
  | "audio-music-generation"
  | "audio-conversion"
  | "conversational-ai";

export type ModelGroupData = { id: ModelGroupId; title: string; models: Model[] };

const ext = (name: string) => `tts_webui_extension.${name}`;

export const MODEL_GROUPS: ModelGroupData[] = [
  {
    id: "text-to-speech",
    title: "Text-to-Speech",
    models: [
      {
        title: "Kokoro",
        description:
          "Kokoro is a fast and lightweight TTS model with 82 million parameters. Small but comparable in quality to larger models.",
        href: "/react/text-to-speech/kokoro",
        projectLink: "https://github.com/hexgrad/kokoro",
        pkg: ext("kokoro"),
        tags: ["Fast", "82M parameters"],
        // the engine page (its Bundled view is the React page) is the way in; the old React page is kept for now
        disabled: true,
      },
      {
        title: "Chatterbox",
        description:
          "Expressive text-to-speech model with reference audio support for voice cloning.",
        href: "/react/text-to-speech/chatterbox",
        projectLink: "https://github.com/resemble-ai/chatterbox",
        pkg: ext("chatterbox"),
        tags: ["Voice cloning", "Expressive"],
        // the engine page (its Bundled view is the React page) is the way in; the old React page is kept for now
        disabled: true,
      },
      {
        title: "Bark",
        description: "Bark is a text-to-speech model that can generate speech from text.",
        href: "/react/text-to-speech/bark/generation",
        projectLink: "https://github.com/suno-ai/bark",
        pkg: ext("bark"),
        tags: ["Speech", "Voices"],
        // the helper pages of the original UI's Bark menu (the Vocos NPZ one is its own entry, under Audio Conversion)
        pages: [
          { label: "Voice Generation", href: "/react/text-to-speech/bark/bark_voice_generation" },
          { label: "Voices", href: "/react/text-to-speech/bark/voices" },
          { label: "Settings", href: "/react/text-to-speech/bark/bark_settings" },
          { label: "More Voices", href: "https://ttswebui.com/promptecho/?utm_source=react_ui", external: true },
        ],
      },
      {
        title: "Tortoise",
        description: "Tortoise is a text-to-speech model that can generate speech from text.",
        href: "/react/text-to-speech/tortoise",
        projectLink: "https://github.com/neonbjb/tortoise-tts",
        pkg: ext("tortoise_tts"),
        tags: ["Speech"],
        // the engine's own page (and its Bundled view) is the way in; the React page is kept for now
        disabled: true,
      },
      {
        title: "Maha TTS",
        description:
          "Maha TTS is a text-to-speech model that can generate speech from text, supports many Indian languages.",
        href: "/react/text-to-speech/maha-tts",
        projectLink: "https://github.com/dubverse-ai/MahaTTS",
        pkg: ext("maha_tts"),
        // the engine page (its Bundled view is the React page) is the way in; the old React page is kept for now
        disabled: true,
        tags: ["Indian languages"],
      },
      {
        title: "MMS",
        description: "Fairseq based text-to-speech model that supports 1000+ languages",
        href: "/react/text-to-speech/mms",
        projectLink: "https://github.com/facebookresearch/fairseq/blob/main/examples/mms/README.md",
        pkg: ext("mms"),
        tags: ["1000+ languages"],
        // the engine page (its Bundled view is the React page) is the way in; the old React page is kept for now
        disabled: true,
      },
      {
        title: "VALL-E X",
        description:
          "Multilingual TTS: Speak in three languages - English, Chinese, and Japanese - with natural and expressive speech synthesis.",
        href: "/react/text-to-speech/vallex",
        projectLink: "https://github.com/Plachtaa/VALL-E-X",
        pkg: ext("vall_e_x"),
        tags: ["English", "Chinese", "Japanese"],
        // the engine page (its Bundled view is the React page) is the way in; the old React page is kept for now
        disabled: true,
      },
    ],
  },
  {
    id: "speech-to-text",
    title: "Speech-to-Text",
    models: [
      {
        title: "Whisper",
        description: "Whisper allows transcribing audio files.",
        href: enginePageHref("tts_webui_extension.whisper"),
        projectLink: "https://github.com/rsxdalv/tts_webui_extension.whisper",
        pkg: ext("whisper"),
        tags: ["Transcription"],
      },
    ],
  },
  {
    id: "audio-music-generation",
    title: "Audio & music generation",
    models: [
      {
        title: "Musicgen",
        description: "MusicGen is a state-of-the-art controllable text-to-music model.",
        href: "/react/audio-music-generation/musicgen",
        projectLink: "https://github.com/facebookresearch/audiocraft",
        pkg: ext("musicgen"),
        tags: ["Text-to-music"],
        // the engine page (its Bundled view is the React page) is the way in; the old React page is kept for now
        disabled: true,
      },
      {
        title: "MAGNeT",
        description:
          "A state-of-the-art non-autoregressive model for text-to-music and text-to-sound.",
        href: "/react/audio-music-generation/magnet",
        projectLink: "https://github.com/facebookresearch/audiocraft",
        pkg: ext("magnet"),
        tags: ["Text-to-music", "Text-to-sound"],
        // the engine page (its Bundled view is the React page) is the way in; the old React page is kept for now
        disabled: true,
      },
      {
        title: "Stable Audio",
        description:
          "A state-of-the-art non-autoregressive model for text-to-music and text-to-sound.",
        href: "/react/audio-music-generation/stable-audio",
        projectLink: "https://github.com/facebookresearch/audiocraft",
        pkg: ext("stable_audio"),
        tags: ["Text-to-music", "Text-to-sound"],
        // the engine page (its Bundled view is the React page) is the way in; the old React page is kept for now
        disabled: true,
      },
      {
        title: "ACE-Step",
        description: "ACE-Step: A Step Towards Music Generation Foundation Model.",
        href: "/react/audio-music-generation/ace-step",
        projectLink: "https://github.com/ACE-Step/ACE-Step",
        pkg: ext("ace_step"),
        tags: ["Music"],
        // the engine page (its Bundled view is the React page) is the way in; the old React page is kept for now
        disabled: true,
      },
    ],
  },
  {
    id: "audio-conversion",
    title: "Audio conversion",
    models: [
      {
        title: "RVC",
        description: "An easy-to-use voice conversion framework based on VITS.",
        href: "/react/audio-conversion/rvc",
        projectLink: "https://github.com/RVC-Project/Retrieval-based-Voice-Conversion-WebUI",
        pkg: ext("rvc"),
        tags: ["Voice conversion"],
        // the engine page (its Bundled view is the React page) is the way in; the old React page is kept for now
        disabled: true,
      },
      {
        title: "Demucs",
        description: "Demucs is a post-processing model for Music Source Separation.",
        href: "/react/audio-conversion/demucs",
        projectLink: "https://github.com/facebookresearch/demucs",
        pkg: ext("demucs"),
        tags: ["Source separation"],
        // the engine page (its Bundled view is the React page) is the way in; the old React page is kept for now
        disabled: true,
      },
      {
        title: "Vocos Wav",
        description:
          "Vocos Wav is a post-processing model that can refine the output of a text-to-speech model.",
        href: "/react/audio-conversion/vocos_wav",
        projectLink: "https://github.com/gemelo-ai/vocos",
        pkg: ext("vocos"),
        tags: ["Post-processing"],
        // the engine page (its Bundled view is the Wav and NPZ page) is the way in; the old React page is kept for now
        disabled: true,
      },
      {
        title: "Vocos NPZ",
        description: "Vocos NPZ is a post-processing model that can refine the output of a Bark.",
        href: "/react/text-to-speech/bark/vocos_npz",
        projectLink: "https://github.com/gemelo-ai/vocos",
        pkg: ext("vocos"),
        tags: ["Post-processing", "Bark"],
        // the same Bundled page, NPZ tab
        disabled: true,
      },
    ],
  },
  {
    id: "conversational-ai",
    title: "Conversational AI",
    models: [
      {
        title: "Kimi Audio",
        description:
          "Kimi Audio is a powerful text-to-speech and speech-to-text model by Moonshot AI.",
        href: enginePageHref("tts_webui_extension.kimi_audio"),
        projectLink: "https://github.com/moonshotai/Kimi-Audio",
        pkg: ext("kimi_audio"),
        tags: ["Speech-to-text", "Text-to-speech"],
      },
      {
        title: "MiMo-Audio",
        description: "MiMo-Audio is an audio language model from Xiaomi.",
        href: enginePageHref("tts_webui_extension.mimo_audio"),
        projectLink: "https://github.com/XiaomiMiMo/MiMo-Audio",
        pkg: ext("mimo_audio"),
        tags: ["Audio language model"],
      },
    ],
  },
];

/** A model matches when every word of the query is in its title, description or tags. */
export const matchesModel = (m: Model, query: string): boolean => {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const text = `${m.title} ${m.description} ${(m.tags ?? []).join(" ")}`.toLowerCase();
  return words.every((w) => text.includes(w));
};
