import useLocalStorage, {
  updateLocalStorageWithFunction,
} from "../hooks/useLocalStorage";
import router from "@/shims/router";
import { GradioFile } from "../types/GradioFile";
import { LocalCacheFile, toLocalCacheFile } from "../types/LocalCacheFile";

export type EncodecParamsNPZ = {
  npz_file?: LocalCacheFile;
};

export const initialState: EncodecParamsNPZ = {
  npz_file: toLocalCacheFile(
    "https://www.mfiles.co.uk/mp3-downloads/gs-cd-track2.mp3"
  ),
};

export type VocosResultNPZ = GradioFile;

export const vocosIdNPZ = "vocos_npz-tab";

// The NPZ tab of the Vocos page (vocos-tts, saved under ext-page.vocos-tts); its file input holds the file's address.
export const sendToVocosNPZ = (npz_file?: string) => {
  if (!npz_file) return;
  updateLocalStorageWithFunction(
    "ext-page.vocos-tts",
    (saved: Record<string, any> = {}) => ({
      audio: toLocalCacheFile("https://www.mfiles.co.uk/mp3-downloads/gs-cd-track2.mp3"),
      bandwidth: "1.5",
      wav_output: null,
      npz_output: null,
      encodec_output: null,
      ...saved,
      npz_file,
      tab: "npz",
    })
  );
  router.push("/python/vocos?stage=bundled");
};

export const useVocosParamsNPZ = () =>
  useLocalStorage<EncodecParamsNPZ>(vocosIdNPZ, initialState);

export const useVocosResultsNPZ = () =>
  useLocalStorage<VocosResultNPZ | null>(vocosIdNPZ + ".output", null);
