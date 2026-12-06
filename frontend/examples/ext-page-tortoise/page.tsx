/** @jsxImportSource @tts-webui/ui-json */
// The UI of the Tortoise TTS extension (tts_webui_extension.tortoise_tts), as an extension page: data, no code. It is the
// built-in Tortoise page (src/pages/text-to-speech/tortoise.tsx, components/TortoiseInput.tsx) written in the page format,
// with the same fields and ranges, drawn by the host's renderer: no logic.js and no sandbox, so this is the lightest tier.
// What it reaches is what extension.json says (the host's /api/gradio/tortoise* routes). The UI works whichever backend
// answers those routes (the Gradio engine, or the Gradio-free shim).
// Build and install: node examples/install-page.mjs tortoise   (or --out DIR for the Extension installer)
import {
  AudioOutput,
  Button,
  Data,
  EnginePage,
  FileInput,
  History,
  HyperParameters,
  Radio,
  SeedInput,
  Select,
  Separator,
  Show,
  Slider,
  TextArea,
  TextInput,
  Toggle,
} from "@tts-webui/ui-json/components";

// The page file runs once, at build time, so plain JavaScript stamps out the repetitive parts.
const autoregressive = [
  ["samples", "Samples", 4, 256, 1],
  ["temperature", "Temperature", 0, 1, 0.01],
  ["length_penalty", "Length penalty", 0, 10, 0.01],
  ["repetition_penalty", "Repetition penalty", 0, 10, 0.01],
  ["top_p", "Top P", 0, 1, 0.01],
  ["max_mel_tokens", "Max mel tokens", 0, 600, 1],
] as const;

const diffusion = [
  ["diffusion_iterations", "Diffusion iterations", 0, 400, 1],
  ["cond_free_k", "Cond free K", 0, 10, 1],
  ["diffusion_temperature", "Diffusion temperature", 0, 1, 0.01],
] as const;

// A preset sets three sliders (the built-in page's table): [samples, diffusion iterations, cond free]
const presets = {
  ultra_fast: [16, 30, false],
  fast: [96, 80, true],
  standard: [256, 200, true],
  high_quality: [256, 400, true],
} as const;
const pick = (i: 0 | 1 | 2) => (value: string) => Object.entries(presets).reduce((expr, [name, row]) => `preset == '${name}' ? ${row[i]} : ${expr}`, value);

export default (
  <EnginePage
    id="tortoise-tts"
    title="Tortoise"
    history="tortoise-tts"
    state={{
      text: "Howdy!",
      speaker: "random",
      preset: "ultra_fast",
      model: "Default",
      seed: 0,
      use_random_seed: true,
      samples: 16,
      temperature: 0.8,
      length_penalty: 1,
      repetition_penalty: 2,
      top_p: 0.8,
      max_mel_tokens: 500,
      diffusion_iterations: 30,
      cond_free: false,
      cond_free_k: 2,
      diffusion_temperature: 1,
      split_prompt: true,
      candidates: 1,
      kv_cache: false,
      use_deepspeed: false,
      half: false,
      use_basic_cleaners: false,
      tokenizer: "",
      generation_name: "",
      refresh: 0,
    }}
  >
    {/* the menus come from the engine; `refresh` is a counter the Refresh buttons bump, which reloads them */}
    <Data id="speakers" source="ext:speakers" deps={["refresh"]} />
    <Data id="models" source="ext:models" deps={["refresh"]} />

    <div className="flex w-full flex-col gap-y-2 pt-4">
      <div className="flex flex-row gap-x-2">
        <div className="flex min-w-0 flex-1 flex-col gap-y-2">
          <div className="cell flex flex-col gap-y-4">
            <div className="flex items-end gap-2">
              <Select className="min-w-0 flex-1" bind="model" label="Model" options="$data.models ?? []" />
              <Button variant="ghost" icon="folder-open" title="Open the models folder" onClick={{ call: "ext:open_folder", args: { path: "'data/models/tortoise'" } }} />
              <Button variant="ghost" icon="refresh-cw" title="Refresh the lists" onClick={{ call: "host:state.patch", args: { refresh: "refresh + 1" } }} />
              <Button variant="ghost" icon="server-off" title="Unload model" onClick={{ call: "ext:unload_model", args: {} }} />
            </div>
            <div className="flex justify-between gap-4">
              <div className="my-auto flex w-52 flex-col gap-4">
                <Toggle bind="kv_cache" label="KV Cache" />
                <Toggle bind="use_deepspeed" label="Deepspeed" />
                <Toggle bind="half" label="Half precision" />
                <Toggle bind="use_basic_cleaners" label="Basic Cleaners" />
              </div>
              <div className="order-2 mb-auto flex w-full flex-col gap-2">
                <FileInput bind="tokenizer" label="Tokenizer" accept=".json" />
              </div>
            </div>
          </div>

          <div className="cell flex items-end gap-2">
            <Select className="min-w-0 flex-1" bind="speaker" label="Speaker" options="$data.speakers ?? []" />
            <Button variant="ghost" icon="folder-open" title="Open the voices folder" onClick={{ call: "ext:open_folder", args: { path: "'voices/tortoise'" } }} />
            <Button variant="ghost" icon="refresh-cw" title="Refresh the lists" onClick={{ call: "host:state.patch", args: { refresh: "refresh + 1" } }} />
          </div>

          <div className="cell">
            <Radio
              bind="preset"
              label="Preset"
              options={[
                { value: "ultra_fast", label: "Ultra Fast", icon: "minus" },
                { value: "fast", label: "Fast", icon: "activity" },
                { value: "standard", label: "Standard", icon: "audio-waveform" },
                { value: "high_quality", label: "High Quality", icon: "audio-lines" },
              ]}
              onChange={{
                call: "host:state.patch",
                args: { samples: pick(0)("16"), diffusion_iterations: pick(1)("30"), cond_free: pick(2)("false") },
              }}
            />
          </div>

          <div className="flex flex-col gap-y-0">
            <h2 className="text-md">Autoregressive Parameters</h2>
            <div className="cell grid grid-cols-6 items-end gap-2">
              {autoregressive.map(([bind, label, min, max, step]) => (
                <Slider bind={bind} label={label} min={min} max={max} step={step} decimals={step < 1 ? 2 : 0} orientation="vertical" />
              ))}
            </div>
          </div>

          <TextArea bind="text" label="Prompt" rows={6} info="Optimal length per generation/line: 200 characters" />
        </div>

        <div className="flex min-w-0 flex-1 flex-col gap-y-2">
          <div className="flex flex-col gap-y-0">
            <h2 className="text-md">Diffusion Parameters</h2>
            <div className="cell flex flex-col gap-y-2">
              <div className="flex w-full justify-around gap-2">
                {diffusion.map(([bind, label, min, max, step]) => (
                  <Slider bind={bind} label={label} min={min} max={max} step={step} decimals={step < 1 ? 2 : 0} orientation="vertical" />
                ))}
              </div>
              <Separator />
              <Toggle bind="cond_free" label="Use Cond Free" />
              <Show when="cond_free">
                <p className="text-sm text-muted-foreground">Cond free runs the diffusion twice per step. It is slower and sounds cleaner.</p>
              </Show>
            </div>
          </div>

          <div className="flex flex-col gap-y-0">
            <h2 className="text-md">Generation Parameters</h2>
            <div className="cell flex flex-col gap-y-2">
              <Toggle bind="split_prompt" label="Generate each line separately" />
              <Button
                variant="secondary"
                icon="wrap-text"
                onClick={[{ call: "host:text.split", args: { field: "'text'" } }, { call: "host:state.patch", args: { split_prompt: "true" } }]}
              >
                Split prompt into lines by length
              </Button>
              <Separator />
              <Slider bind="candidates" label="Candidates" min={1} max={9} step={1} />
              <Separator />
              <SeedInput bind="seed" randomBind="use_random_seed" />
              <Separator />
              <TextInput bind="generation_name" label="Generation name" />
            </div>
          </div>
        </div>
      </div>

      <div className="flex flex-row gap-2">
        <AudioOutput label="Tortoise output" />
        <HyperParameters />
      </div>

      <History filter={["sendToTortoise", "sendToTortoiseVoiceGeneration"]} />
    </div>
  </EnginePage>
);
