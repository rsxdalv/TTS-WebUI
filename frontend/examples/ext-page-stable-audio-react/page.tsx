/** @jsxImportSource @tts-webui/ui-json */
// The built-in Stable Audio React page (src/pages/audio-music-generation/stable-audio.tsx, components/StableAudioInputs.tsx) as an
// extension page: the same fields, defaults, ranges and layout, drawn by the host's renderer. No logic.js and no sandbox: Generate is
// the host's own one-call route (/api/gradio/stable_audio_generate), the one the built-in page uses, so a history item has the same
// shape ({audio, gallery}). The state keeps the built-in page's names, including the ones its UI does not show.
// Build and install: node examples/install-page.mjs stable-audio-react   (or --out DIR for the Extension installer)
import { AudioOutput, Button, Data, EnginePage, History, HyperParameters, Select, Slider, Text, TextArea, TextInput, Toggle } from "@tts-webui/ui-json/components";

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
      // model controls: the engine's status (models on disk, what is loaded) is reloaded when `refresh` changes
      model: "",
      half: false,
      repo: "stabilityai/stable-audio-open-small",
      token: "",
      refresh: 0,
    }}
  >
    <Data id="status" source="ext:status" deps={["refresh"]} />
    <div className="grid grid-cols-1 gap-4 p-4">
      <div className="cell flex flex-col gap-2">
        <div className="flex items-end gap-2">
          <Select className="min-w-0 flex-1" bind="model" label="Model" options="$data.status.models ?? []" />
          <Toggle bind="half" label="Half precision (fast on RTX/Ampere, slow on GTX 10xx)" />
          <Button
            icon="download"
            disabled="!model"
            onClick={[
              { call: "ext:load_model", args: { model: "model", half: "half" } },
              {
                call: "host:state.patch",
                args: {
                  steps: "result.defaults.steps",
                  cfg_scale: "result.defaults.cfg_scale",
                  sampler_type: "result.defaults.sampler_type",
                  sigma_max: "result.defaults.sigma_max",
                  seconds_total: "result.seconds_max",
                  refresh: "refresh + 1",
                },
              },
            ]}
          >
            Load
          </Button>
          <Button
            variant="ghost"
            icon="server-off"
            title="Unload the model"
            onClick={[{ call: "ext:unload_model", args: {} }, { call: "host:state.patch", args: { refresh: "refresh + 1" } }]}
          />
          <Button variant="ghost" icon="refresh-cw" title="Refresh" onClick={{ call: "host:state.patch", args: { refresh: "refresh + 1" } }} />
        </div>
        <Text value="$data.status.loaded ? 'Loaded: ' + $data.status.loaded + ', up to ' + $data.status.seconds_max + ' s' + ($data.status.half ? ', half precision' : ', full precision') : 'No model loaded. Download one below, then Load it.'" />
        <Text value="$data.status.last_run ? 'Last run: ' + $data.status.last_run.audio_seconds + ' s of audio in ' + $data.status.last_run.compute_seconds + ' s, peak GPU memory ' + $data.status.last_run.peak_vram_gb + ' GB' : ''" />
        <div className="flex items-end gap-2">
          <TextInput className="min-w-0 flex-1" bind="repo" label="Hugging Face repository" />
          <TextInput className="w-64" bind="token" label="Token (only for gated models)" />
          <Button
            icon="cloud-download"
            disabled="!repo"
            onClick={[
              {
                call: "ext:download",
                args: { model_type: "'stable-audio'", repo: "repo", token: "token", files: "'model_config.json,model.safetensors'" },
              },
              { call: "host:state.patch", args: { refresh: "refresh + 1" } },
            ]}
          >
            Download
          </Button>
        </div>
        <small>
          Stability AI models are gated: sign in at huggingface.co, accept the model terms on its page, then paste a read token here. The weights are under the Stability AI Community License (free below US$1M annual revenue, otherwise a licence from Stability AI is needed).
        </small>
      </div>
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
