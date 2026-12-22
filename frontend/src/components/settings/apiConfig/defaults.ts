/** Fixed lists and templates of the API Config page (the OpenAI TTS API voice presets). */

// Predefined voice options (these would come from an API in production)
export const VOICE_OPTIONS = {
  "🇺🇸 🚺 Heart ❤️": "af_heart",
  "🇺🇸 🚺 Bella 🔥": "af_bella",
  "🇺🇸 🚺 Nicole 🎧": "af_nicole",
  "🇺🇸 🚺 Aoede": "af_aoede",
  "🇺🇸 🚺 Kore": "af_kore",
  "🇺🇸 🚺 Sarah": "af_sarah",
  "🇺🇸 🚺 Nova": "af_nova",
  "🇺🇸 🚺 Sky": "af_sky",
  "🇺🇸 🚺 Alloy": "af_alloy",
  "🇺🇸 🚺 Jessica": "af_jessica",
  "🇺🇸 🚺 River": "af_river",
  "🇺🇸 🚹 Michael": "am_michael",
  "🇺🇸 🚹 Fenrir": "am_fenrir",
  "🇺🇸 🚹 Puck": "am_puck",
  "🇺🇸 🚹 Echo": "am_echo",
  "🇺🇸 🚹 Eric": "am_eric",
  "🇺🇸 🚹 Liam": "am_liam",
  "🇺🇸 🚹 Onyx": "am_onyx",
  "🇺🇸 🚹 Santa": "am_santa",
  "🇺🇸 🚹 Adam": "am_adam",
  "🇬🇧 🚺 Emma": "bf_emma",
  "🇬🇧 🚺 Isabella": "bf_isabella",
  "🇬🇧 🚺 Alice": "bf_alice",
  "🇬🇧 🚺 Lily": "bf_lily",
  "🇬🇧 🚹 George": "bm_george",
  "🇬🇧 🚹 Fable": "bm_fable",
  // # "🇬🇧 🚹 Lewis": "bm_lewis", # Suspicious data.
  "🇬🇧 🚹 Daniel": "bm_daniel",
  "🇪🇸 🚺 Dora": "ef_dora",
  "🇪🇸 🚹 Alex": "em_alex",
  "🇪🇸 🚹 Santa": "em_santa",
  "🇫🇷 🚺 Siwis": "ff_siwis",
  "🇮🇳 🚺 Alpha": "hf_alpha",
  "🇮🇳 🚺 Beta": "hf_beta",
  "🇮🇳 🚹 Omega": "hm_omega",
  "🇮🇳 🚹 Psi": "hm_psi",
  "🇮🇹 🚺 Sara": "if_sara",
  "🇮🇹 🚹 Nicola": "im_nicola",
  "🇧🇷 🚺 Dora": "pf_dora",
  "🇧🇷 🚹 Alex": "pm_alex",
  "🇧🇷 🚹 Santa": "pm_santa",
  // # requires fugashi
  "🇯🇵 🚺 Alpha": "jf_alpha",
  "🇯🇵 🚺 Gongitsune": "jf_gongitsune",
  "🇯🇵 🚺 Nezumi": "jf_nezumi",
  "🇯🇵 🚺 Tebukuro": "jf_tebukuro",
  "🇯🇵 🚹 Kumo": "jm_kumo",
  // # requires misaki
  "🇨🇳 🚺 Xiaobei": "zf_xiaobei",
  "🇨🇳 🚺 Xiaoni": "zf_xiaoni",
  "🇨🇳 🚺 Xiaoxiao": "zf_xiaoxiao",
  "🇨🇳 🚺 Xiaoyi": "zf_xiaoyi",
  "🇨🇳 🚹 Yunjian": "zm_yunjian",
  "🇨🇳 🚹 Yunxi": "zm_yunxi",
  "🇨🇳 🚹 Yunxia": "zm_yunxia",
  "🇨🇳 🚹 Yunyang": "zm_yunyang",
};

/** The voice ids of VOICE_OPTIONS, for the mixer. */
export const KOKORO_VOICES = Object.values(VOICE_OPTIONS);

// Default configuration template
export const DEFAULT_CONFIG = {
  _version: "1.0.0",
  global_preset: {},
};

// Default preset template
export const DEFAULT_PRESET = {
  model: "kokoro",
  params: {
    model_name: "hexgrad/Kokoro-82M",
    voice: "",
    use_gpu: true,
  },
};

// Default chatterbox preset template
export const DEFAULT_CHATTERBOX_PRESET = {
  model: "chatterbox",
  params: {
    exaggeration: 0.5,
    cfg_weight: 0.5,
    temperature: 0.8,
    model_name: "just_a_placeholder",
    device: "auto",
    dtype: "float32",
  },
};

// Default RVC params template
export const DEFAULT_RVC_PARAMS = {
  pitch_up_key: "0",
  index_path: "",
  pitch_collection_method: "harvest",
  model_path: "",
  index_rate: 0.66,
  filter_radius: 3,
  resample_sr: 0,
  rms_mix_rate: 1,
  protect: 0.33,
};

// Predefined model name options
export const MODEL_NAME_OPTIONS = ["hexgrad/Kokoro-82M", "custom/model-path"];

// Device options for chatterbox
export const DEVICE_OPTIONS = ["auto", "cpu", "cuda", "mps"];

// Data type options for chatterbox
export const DTYPE_OPTIONS = ["float32", "float16", "bfloat16"];
