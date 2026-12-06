/** @jsxImportSource @tts-webui/ui-json */
// The built-in Stable Audio React page (src/pages/audio-music-generation/stable-audio.tsx, components/StableAudioInputs.tsx) as an
// extension page: the same fields, defaults, ranges and layout, drawn by the host's renderer. No logic.js and no sandbox: Generate is
// the host's own one-call route (/api/gradio/stable_audio_generate), the one the built-in page uses, so a history item has the same
// shape ({audio, gallery}). The state keeps the built-in page's names, including the ones its UI does not show.
// Build and install: node examples/install-page.mjs stable-audio-react   (or --out DIR for the Extension installer)
import { AudioOutput, EnginePage, History, HyperParameters, Slider, TextArea } from "@tts-webui/ui-json/components";

export default (
  <EnginePage
    id="stable-audio"
    title="Stable Audio"
    history="stable-audio"
    state={{
      seed: 0,
      use_random_seed: true,
      text: "lofi hip hop beats to relax/study to",
      negative_prompt: "",
      seconds_start: 0,
      seconds_total: 60,
      cfg_scale: 7,
      steps: 100,
      preview_every: 0,
      sampler_type: "dpmpp-3m-sde",
      sigma_min: 0.03,
      sigma_max: 500,
      cfg_rescale: 0,
      use_init: false,
      init_audio: "",
      init_noise_level: 0.1,
    }}
  >
    <div className="grid grid-cols-1 gap-4 p-4">
      <div className="grid grid-cols-2 gap-4">
        <div className="flex flex-col gap-2">
          <TextArea bind="text" label="Text" />
          <TextArea bind="negative_prompt" label="Negative Prompt" />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div className="cell flex flex-col gap-2">
            <Slider bind="seconds_start" label="Seconds Start" min={0} max={512} step={1} />
            <Slider bind="seconds_total" label="Seconds Total" min={0} max={512} step={1} />
          </div>
          <div className="cell flex justify-center gap-2">
            <Slider bind="cfg_scale" label="CFG Scale" min={0} max={50} step={0.01} decimals={2} orientation="vertical" className="h-40" />
            <Slider bind="steps" label="Steps" min={0} max={500} step={1} orientation="vertical" className="h-40" />
          </div>
        </div>
      </div>
      <div className="flex gap-2">
        <AudioOutput label="Stable Audio Output" />
        <HyperParameters />
      </div>
      <History />
    </div>
  </EnginePage>
);
