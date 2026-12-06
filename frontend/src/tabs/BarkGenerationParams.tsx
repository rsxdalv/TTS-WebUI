import useLocalStorage, {
  readLocalStorage,
  updateLocalStorageWithFunction,
} from "../hooks/useLocalStorage";
import router from "@/shims/router";
import { parseFormChange } from "../data/parseFormChange";
import { generateWithBark } from "../functions/generateWithBark";
import { useHistory } from "../hooks/useHistory";
import { BarkResult } from "./BarkResult";
import { getBarkFuncs } from "../data/getBarkFuncs";
import { Seeded } from "../types/Seeded";

export type BarkGenerationParams = Seeded & {
  burn_in_prompt: string; // string  in 'Burn In Prompt (Optional)' Textbox component
  text: string; // string  in 'Prompt' Textbox component
  text_temp: number; // number (numeric value between 0.0 and 1.2) in 'Text temperature' Slider component
  waveform_temp: number; // number (numeric value between 0.0 and 1.2) in 'Waveform temperature' Slider component
  long_prompt_radio: string; // string  in 'Prompt type' Radio component
  long_prompt_history_radio: string; // string  in 'For each subsequent generation:' Radio component
  history_prompt: string; // string
  history_prompt_semantic: string; // string
  max_length: number; // number  in 'Max generation duration (s)' Number component
};

export const initialState: BarkGenerationParams = {
  seed: 0,
  use_random_seed: true,

  burn_in_prompt: "",
  text: "",
  text_temp: 0.7,
  waveform_temp: 0.7,
  long_prompt_radio: "Short prompt (<15s)",
  long_prompt_history_radio: "Use old generation as history",
  history_prompt: "",
  history_prompt_semantic: "",
  max_length: 15,
};

export const barkGenerationId = "bark_generation-tab.v5";

// What the Bark Bundled page (examples/ext-page-bark-react) declares as its state, for a page that was never opened: the Generate
// tab is the one above, the rest is the page's own (the open tab, the voice picker, Voice Generation, the engine settings).
export const initialBarkPageState = {
  ...initialState,
  tab: "generate",
  refresh: 0,
  voice_language: "English",
  voice_speaker: "0",
  voice_v2: true,
  npz_audio: null,
  voices_audio: null,
  vg_tokenizer: "quantifier_hubert_base_ls960.pth @ GitMylo/bark-voice-cloning",
  vg_use_gpu: true,
  vg_audio: { __type: "local_cache_file", path: "https://www.mfiles.co.uk/mp3-downloads/gs-cd-track2.mp3" },
  vg_filename: "",
  vg_preview: null,
  text_use_gpu: false,
  text_use_small: false,
  coarse_use_gpu: false,
  coarse_use_small: false,
  fine_use_gpu: false,
  fine_use_small: false,
  codec_use_gpu: false,
  settings_note: "Changes will be automatically saved",
};

// The Bark page is the Bundled view of the engine page (bark-tts, tts_webui_extension.bark): its settings are saved under
// ext-page.<id>. A voice becomes both history prompts, and the Generate tab opens.
export const sendToBarkAsVoice = (voice?: string) => {
  if (!voice) return;
  updateLocalStorageWithFunction(
    "ext-page.bark-tts",
    (saved: Record<string, any> = {}) => ({
      ...initialBarkPageState,
      ...saved,
      history_prompt: voice,
      history_prompt_semantic: voice,
      tab: "generate",
    })
  );
  router.push("/python/bark?stage=bundled");
};

export const useBarkGenerationParams = () =>
  useLocalStorage<BarkGenerationParams>(barkGenerationId, initialState);

export const getBarkGenerationParams = (): BarkGenerationParams =>
  readLocalStorage(barkGenerationId) ?? initialState;

export const useBarkPage = () => {
  const [barkGenerationParams, setBarkGenerationParams] =
    useBarkGenerationParams();

  const [historyData, setHistoryData] = useHistory<BarkResult>("bark");

  async function consumer(params: BarkGenerationParams) {
    const result = await generateWithBark(params);
    setHistoryData((historyData) => [result, ...historyData]);
    setBarkGenerationParams((x) => ({ ...x, seed: params.seed }));
  }

  return {
    barkGenerationParams,
    setBarkGenerationParams,
    historyData,
    setHistoryData,
    consumer,
    handleChange: parseFormChange(setBarkGenerationParams),
    funcs: getBarkFuncs(setBarkGenerationParams, barkGenerationParams),
  };
};
