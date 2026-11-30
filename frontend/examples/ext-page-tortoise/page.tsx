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
  Card,
  Data,
  EnginePage,
  Group,
  History,
  HyperParameters,
  Radio,
  SeedInput,
  Select,
  Show,
  Slider,
  TextArea,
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

    <div className="flex w-full flex-col gap-y-4 pt-4">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="flex flex-col gap-4">
          <Card title="Model">
            <Select bind="model" label="Model" options="$data.models ?? []" />
            <Select bind="speaker" label="Speaker" options="$data.speakers ?? []" />
            <div className="flex gap-2">
              <Button variant="secondary" icon="refresh-cw" onClick={{ call: "host:state.patch", args: { refresh: "refresh + 1" } }}>
                Refresh lists
              </Button>
              <Button variant="ghost" icon="server-off" title="Unload the model" onClick={{ call: "ext:unload_model", args: {} }}>
                Unload model
              </Button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Toggle bind="kv_cache" label="KV cache" />
              <Toggle bind="use_deepspeed" label="Deepspeed" />
              <Toggle bind="half" label="Half precision" />
              <Toggle bind="use_basic_cleaners" label="Basic cleaners" />
            </div>
          </Card>

          <Card title="Preset">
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
          </Card>

          <Group title="Autoregressive parameters">
            <div className="grid grid-cols-3 gap-2">
              {autoregressive.map(([bind, label, min, max, step]) => (
                <Slider bind={bind} label={label} min={min} max={max} step={step} decimals={step < 1 ? 2 : 0} orientation="vertical" />
              ))}
            </div>
          </Group>

          <TextArea bind="text" label="Prompt" rows={6} />
        </div>

        <div className="flex flex-col gap-4">
          <Group title="Diffusion parameters">
            <div className="grid grid-cols-3 gap-2">
              {diffusion.map(([bind, label, min, max, step]) => (
                <Slider bind={bind} label={label} min={min} max={max} step={step} decimals={step < 1 ? 2 : 0} orientation="vertical" />
              ))}
            </div>
            <Toggle bind="cond_free" label="Use cond free" />
            <Show when="cond_free">
              <p className="text-sm text-muted-foreground">Cond free runs the diffusion twice per step. It is slower and sounds cleaner.</p>
            </Show>
          </Group>

          <Group title="Generation parameters">
            <Toggle bind="split_prompt" label="Generate each line separately" />
            <Slider bind="candidates" label="Candidates" min={1} max={9} step={1} />
            <SeedInput bind="seed" randomBind="use_random_seed" />
          </Group>

          <div className="flex flex-row gap-2">
            <AudioOutput label="Tortoise output" />
            <HyperParameters />
          </div>
        </div>
      </div>

      <History filter={["sendToTortoise", "sendToTortoiseVoiceGeneration"]} />
    </div>
  </EnginePage>
);
