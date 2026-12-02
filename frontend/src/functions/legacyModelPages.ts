import { enginePageHref } from "./enginePath";

/**
 * The model pages that used to be this app's own (/react/<group>/<model>). Each model's page now ships inside its
 * extension and opens as the Bundled view of the engine's page, so the old addresses (bookmarks, the `_source.page` of
 * saved generations) lead there.
 */
const bundled = (name: string) => `${enginePageHref("tts_webui_extension." + name)}?stage=bundled`;

export const LEGACY_MODEL_PAGES: Record<string, string> = {
  "/react/text-to-speech/kokoro": bundled("kokoro"),
  "/react/text-to-speech/chatterbox": bundled("chatterbox"),
  "/react/text-to-speech/maha-tts": bundled("maha_tts"),
  "/react/text-to-speech/mms": bundled("mms"),
  "/react/text-to-speech/tortoise": bundled("tortoise_tts"),
  "/react/text-to-speech/vallex": bundled("vall_e_x"),
  "/react/text-to-speech/bark": bundled("bark"),
  "/react/text-to-speech/bark/generation": bundled("bark"),
  "/react/text-to-speech/bark/bark_voice_generation": bundled("bark"),
  "/react/text-to-speech/bark/voices": bundled("bark"),
  "/react/text-to-speech/bark/bark_settings": bundled("bark"),
  "/react/text-to-speech/bark/vocos_npz": bundled("vocos"),
  "/react/audio-music-generation/musicgen": bundled("musicgen"),
  "/react/audio-music-generation/magnet": bundled("magnet"),
  "/react/audio-music-generation/stable-audio": bundled("stable_audio"),
  "/react/audio-music-generation/ace-step": bundled("ace_step"),
  "/react/audio-conversion/rvc": bundled("rvc"),
  "/react/audio-conversion/demucs": bundled("demucs"),
  "/react/audio-conversion/vocos_wav": bundled("vocos"),
};

/**
 * Where an old model page address now opens, or null for any other path. A query string is ignored; the addresses from
 * before the /react prefix (/text-to-speech/kokoro) count too.
 */
export const legacyModelPage = (path: string): string | null => {
  const bare = path.split("?")[0].replace(/\/+$/, "");
  const full = /^\/(text-to-speech|audio-music-generation|audio-conversion)\//.test(bare) ? "/react" + bare : bare;
  return LEGACY_MODEL_PAGES[full] ?? null;
};
