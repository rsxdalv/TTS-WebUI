/** @jsxImportSource @tts-webui/ui-json */
// The built-in Kokoro React page (src/pages/text-to-speech/kokoro.tsx, components/KokoroInputs.tsx) written in the page
// format: same fields, defaults and ranges, drawn by the host's renderer. No logic.js and no sandbox: Generate is the host's
// own one-call route (/api/gradio/kokoro_generate), the one the built-in page and the workflow graphs use, so a history item
// has the same shape (audio, tokens, metadata, folder_root) and "use parameters" and Favorite keep working.
// The state names are the metadata keys of that route's answer, on purpose: "use parameters" copies metadata into the state.
// The voice list is a copy of the extension's CHOICES.py; check it when voices change.
// Build and install: node examples/install-page.mjs kokoro-react   (or --out DIR for the Extension installer)
import {
  AudioOutput,
  Button,
  Card,
  EnginePage,
  History,
  HyperParameters,
  SeedInput,
  Select,
  Separator,
  Slider,
  TextArea,
  TextInput,
  Toggle,
} from "@tts-webui/ui-json/components";

const voices = [
  ["🇺🇸 🚺 Heart ❤️", "af_heart"],
  ["🇺🇸 🚺 Bella 🔥", "af_bella"],
  ["🇺🇸 🚺 Nicole 🎧", "af_nicole"],
  ["🇺🇸 🚺 Aoede", "af_aoede"],
  ["🇺🇸 🚺 Kore", "af_kore"],
  ["🇺🇸 🚺 Sarah", "af_sarah"],
  ["🇺🇸 🚺 Nova", "af_nova"],
  ["🇺🇸 🚺 Sky", "af_sky"],
  ["🇺🇸 🚺 Alloy", "af_alloy"],
  ["🇺🇸 🚺 Jessica", "af_jessica"],
  ["🇺🇸 🚺 River", "af_river"],
  ["🇺🇸 🚹 Michael", "am_michael"],
  ["🇺🇸 🚹 Fenrir", "am_fenrir"],
  ["🇺🇸 🚹 Puck", "am_puck"],
  ["🇺🇸 🚹 Echo", "am_echo"],
  ["🇺🇸 🚹 Eric", "am_eric"],
  ["🇺🇸 🚹 Liam", "am_liam"],
  ["🇺🇸 🚹 Onyx", "am_onyx"],
  ["🇺🇸 🚹 Santa", "am_santa"],
  ["🇺🇸 🚹 Adam", "am_adam"],
  ["🇬🇧 🚺 Emma", "bf_emma"],
  ["🇬🇧 🚺 Isabella", "bf_isabella"],
  ["🇬🇧 🚺 Alice", "bf_alice"],
  ["🇬🇧 🚺 Lily", "bf_lily"],
  ["🇬🇧 🚹 George", "bm_george"],
  ["🇬🇧 🚹 Fable", "bm_fable"],
  ["🇬🇧 🚹 Daniel", "bm_daniel"],
  ["🇪🇸 🚺 Dora", "ef_dora"],
  ["🇪🇸 🚹 Alex", "em_alex"],
  ["🇪🇸 🚹 Santa", "em_santa"],
  ["🇫🇷 🚺 Siwis", "ff_siwis"],
  ["🇮🇳 🚺 Alpha", "hf_alpha"],
  ["🇮🇳 🚺 Beta", "hf_beta"],
  ["🇮🇳 🚹 Omega", "hm_omega"],
  ["🇮🇳 🚹 Psi", "hm_psi"],
  ["🇮🇹 🚺 Sara", "if_sara"],
  ["🇮🇹 🚹 Nicola", "im_nicola"],
  ["🇧🇷 🚺 Dora", "pf_dora"],
  ["🇧🇷 🚹 Alex", "pm_alex"],
  ["🇧🇷 🚹 Santa", "pm_santa"],
  ["🇯🇵 🚺 Alpha", "jf_alpha"],
  ["🇯🇵 🚺 Gongitsune", "jf_gongitsune"],
  ["🇯🇵 🚺 Nezumi", "jf_nezumi"],
  ["🇯🇵 🚺 Tebukuro", "jf_tebukuro"],
  ["🇯🇵 🚹 Kumo", "jm_kumo"],
  ["🇨🇳 🚺 Xiaobei", "zf_xiaobei"],
  ["🇨🇳 🚺 Xiaoni", "zf_xiaoni"],
  ["🇨🇳 🚺 Xiaoxiao", "zf_xiaoxiao"],
  ["🇨🇳 🚺 Xiaoyi", "zf_xiaoyi"],
  ["🇨🇳 🚹 Yunjian", "zm_yunjian"],
  ["🇨🇳 🚹 Yunxi", "zm_yunxi"],
  ["🇨🇳 🚹 Yunxia", "zm_yunxia"],
  ["🇨🇳 🚹 Yunyang", "zm_yunyang"],
] as const;

export default (
  <EnginePage
    id="kokoro-tts"
    title="Kokoro TTS"
    history="kokoro-tts"
    state={{
      seed: 0,
      use_random_seed: true,
      text: "Kokoro is an open-weight TTS model with 82 million parameters. Despite its lightweight architecture, it delivers comparable quality to larger models while being significantly faster and more cost-efficient.",
      voice: "af_heart",
      speed: 1,
      model_name: "hexgrad/Kokoro-82M",
      use_gpu: true,
    }}
  >
    <div className="flex w-full justify-center gap-x-6 p-4">
      <div className="flex w-1/2 flex-col gap-4">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="flex flex-col gap-4">
            <Card title="Text Input" description="Enter the text you want to convert to speech using Kokoro TTS.">
              <TextArea bind="text" rows={8} placeholder="Enter text to synthesize..." />
            </Card>
            <Card title="Voice Selection" description="Choose from available Kokoro voices.">
              <Select
                bind="voice"
                label="Pre-defined Voice"
                options={voices.map(([label, value]) => ({ value, label }))}
              />
              <div className="flex items-center gap-x-2">
                <Separator className="flex-1" />
                <small>or</small>
                <Separator className="flex-1" />
              </div>
              <TextInput bind="voice" label="Custom Voice" placeholder="Enter custom voice name" />
            </Card>
          </div>
          <div className="flex flex-col gap-4">
            <Card title="Speech Parameters" description="Adjust speech speed and other parameters.">
              <Slider bind="speed" label="Speed" min={0.25} max={4} step={0.05} decimals={2} />
              <Toggle bind="use_gpu" label="Use GPU" info="Enable GPU acceleration for faster generation." />
            </Card>
            <Card title="Seed Settings">
              <SeedInput bind="seed" randomBind="use_random_seed" />
            </Card>
            <Button variant="secondary" onClick="host:state.reset">
              Reset Parameters
            </Button>
          </div>
        </div>
      </div>
      <div className="flex w-1/2 flex-col gap-4">
        <AudioOutput label="Kokoro TTS Output" />
        <HyperParameters />
      </div>
    </div>
    <div className="w-full px-4 pb-4">
      <History filter={["sendToKokoro"]} labelKey="text" />
    </div>
  </EnginePage>
);
