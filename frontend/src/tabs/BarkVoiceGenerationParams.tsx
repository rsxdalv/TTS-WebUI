import { updateLocalStorageWithFunction } from "../hooks/useLocalStorage";
import router from "@/shims/router";
import { initialBarkPageState } from "./BarkGenerationParams";
import { toLocalCacheFile } from "../types/LocalCacheFile";

export type BarkVoiceGenerationParams = {
  audio?: string;
  tokenizer?: string;
  use_gpu?: boolean;
};

export const initialState: BarkVoiceGenerationParams = {
  audio: "https://www.mfiles.co.uk/mp3-downloads/gs-cd-track2.mp3",
  tokenizer: "quantifier_hubert_base_ls960.pth @ GitMylo/bark-voice-cloning",
  use_gpu: true,
};

export const barkVoiceGenerationId = "bark_voice_generation-tab";

// The Voice Generation tab of the Bark Bundled page (ext-page.bark-tts); its audio input holds a local cache file.
export const sendToBarkVoiceGeneration = (audio?: string) => {
  if (!audio) return;
  updateLocalStorageWithFunction(
    "ext-page.bark-tts",
    (saved: Record<string, any> = {}) => ({
      ...initialBarkPageState,
      ...saved,
      vg_audio: toLocalCacheFile(audio),
      tab: "voice",
    })
  );
  router.push("/python/bark?stage=bundled");
};
