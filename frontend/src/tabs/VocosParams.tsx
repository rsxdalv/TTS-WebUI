import useLocalStorage, {
  readLocalStorage,
  updateLocalStorageWithFunction,
} from "../hooks/useLocalStorage";
import router from "@/shims/router";
import { GradioFile } from "../types/GradioFile";
import { LocalCacheFile, toLocalCacheFile } from "../types/LocalCacheFile";

export type VocosParams = {
  audio?: LocalCacheFile;
  bandwidth?: string;
};

export const initialState: VocosParams = {
  audio: toLocalCacheFile(
    "https://www.mfiles.co.uk/mp3-downloads/gs-cd-track2.mp3"
  ),
  bandwidth: "1.5",
};

export type VocosResult = GradioFile;

// What the Bundled page (examples/ext-page-vocos-react) declares as its state, for a page that was never opened.
const initialVocosPageState = { ...initialState, npz_file: "", wav_output: null, npz_output: null, encodec_output: null, tab: "wav" };

export const vocosId = "vocos_wav-tab";

// The Vocos page is the Bundled view of the engine page (vocos-tts, tts_webui_extension.vocos): its settings are saved under
// ext-page.<id>, and its audio input holds a local cache file. The wav tab is the one send-to fills.
export const sendToVocos = (audio?: string) => {
  if (!audio) return;
  updateLocalStorageWithFunction(
    "ext-page.vocos-tts",
    (saved: Record<string, any> = {}) => ({
      ...initialVocosPageState,
      ...saved,
      audio: toLocalCacheFile(audio),
      tab: "wav",
    })
  );
  router.push("/python/vocos?stage=bundled");
};

export const useVocosParams = () =>
  useLocalStorage<VocosParams>(vocosId, initialState);

export const useVocosResults = () =>
  useLocalStorage<VocosResult | null>(vocosId + ".output", null);

export const getVocosParams = (): VocosParams =>
  readLocalStorage(vocosId) ?? initialState;
