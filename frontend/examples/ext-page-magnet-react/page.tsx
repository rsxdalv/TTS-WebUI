/** @jsxImportSource @tts-webui/ui-json */
// The built-in Magnet React page (src/pages/audio-music-generation/magnet.tsx, components/MagnetInputs.tsx, MagnetModelSelector.tsx)
// written in the page format: same fields, defaults and ranges, drawn by the host's renderer, no logic.js. Generate is the host's
// one-call route (/api/gradio/magnet), the one the built-in page and the workflow graphs use, so a history item has the same shape
// ({audio, folder_root, metadata}) and Favorite keeps working.
// The state names are the request's names. "Use parameters" restores what the answer's metadata also names (text, seed, sampling, the
// sliders, the span arrangement); the answer calls the model `model` and the steps `decoding_steps`, so those two are not restored.
// Differences from the built-in page: the model is one menu of the six Audiocraft models (the built-in page builds the name from
// Size, Type and Duration buttons and lists the models the engine has downloaded), and there are no folder and unload buttons.
// Build and install: node examples/install-page.mjs magnet-react   (or --out DIR for the Extension installer)
import {
  AudioOutput,
  Button,
  EnginePage,
  History,
  HyperParameters,
  Radio,
  SeedInput,
  Select,
  Slider,
  TextArea,
  Toggle,
} from "@tts-webui/ui-json/components";

const models = [
  ["facebook/magnet-small-10secs", "Music · Small · 10s"],
  ["facebook/magnet-medium-10secs", "Music · Medium · 10s"],
  ["facebook/magnet-small-30secs", "Music · Small · 30s"],
  ["facebook/magnet-medium-30secs", "Music · Medium · 30s"],
  ["facebook/audio-magnet-small", "Audio · Small"],
  ["facebook/audio-magnet-medium", "Audio · Medium"],
] as const;

const sliders = [
  ["top_k", "Top-K", 0, 250, 1, 0],
  ["top_p", "Top-P", 0, 1.5, 0.01, 2],
  ["temperature", "Temperature", 0, 10, 0.01, 2],
  ["min_cfg_coef", "Min Cfg Coef", 0, 100, 0.1, 1],
  ["max_cfg_coef", "Max Cfg Coef", 0, 100, 0.1, 1],
] as const;

export default (
  <EnginePage
    id="magnet-music"
    title="Magnet"
    history="magnet-music"
    state={{
      model_name: "facebook/magnet-small-10secs",
      text: "",
      seed: 0,
      use_random_seed: true,
      use_sampling: true,
      top_k: 0,
      top_p: 0.9,
      temperature: 1,
      max_cfg_coef: 20,
      min_cfg_coef: 1,
      decoding_steps_1: 80,
      decoding_steps_2: 40,
      decoding_steps_3: 40,
      decoding_steps_4: 40,
      span_arrangement: "nonoverlap",
    }}
  >
    <div className="flex w-full flex-col gap-y-4 p-4">
      <div className="flex w-full justify-center gap-x-6">
        <div className="flex w-1/2 flex-col gap-y-2">
          <div className="cell">
            <Select bind="model_name" label="Model" options={models.map(([value, label]) => ({ value, label }))} />
          </div>
          <div className="cell flex w-full justify-between gap-2">
            {sliders.map(([bind, label, min, max, step, decimals]) => (
              <Slider bind={bind} label={label} min={min} max={max} step={step} decimals={decimals} orientation="vertical" className="h-40" />
            ))}
          </div>
        </div>
        <div className="flex w-1/2 flex-col gap-y-4">
          <div className="cell flex flex-col items-center gap-y-2">
            <p className="text-sm">
              Decoding Steps: {"{{decoding_steps_1}}"} {"{{decoding_steps_2}}"} {"{{decoding_steps_3}}"} {"{{decoding_steps_4}}"}
            </p>
            <div className="flex gap-2">
              <Slider bind="decoding_steps_1" min={0} max={100} step={1} orientation="vertical" className="h-40" />
              <Slider bind="decoding_steps_2" min={0} max={100} step={1} orientation="vertical" className="h-40" />
              <Slider bind="decoding_steps_3" min={0} max={100} step={1} orientation="vertical" className="h-40" />
              <Slider bind="decoding_steps_4" min={0} max={100} step={1} orientation="vertical" className="h-40" />
            </div>
          </div>
          <Radio
            bind="span_arrangement"
            label="Span Arrangement"
            options={[
              { value: "nonoverlap", label: "Non-overlap", icon: "unlink-2" },
              { value: "overlap", label: "Overlap", icon: "link-2" },
            ]}
          />
          <Toggle bind="use_sampling" label="Use Sampling" />
          <SeedInput bind="seed" randomBind="use_random_seed" />
          <Button variant="secondary" onClick="host:state.reset">
            Reset Parameters
          </Button>
        </div>
      </div>
      <TextArea bind="text" label="Text" rows={4} />

      <div className="flex flex-row gap-2">
        <AudioOutput label="Magnet Output" />
        <HyperParameters />
      </div>

      <History filter={["sendToMagnet"]} labelKey="text" />
    </div>
  </EnginePage>
);
