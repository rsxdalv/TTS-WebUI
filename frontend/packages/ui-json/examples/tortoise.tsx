/** @jsxImportSource @tts-webui/ui-json */
// Tortoise's page (frontend/src/pages/text-to-speech/tortoise.tsx and
// components/TortoiseInput.tsx) as a page file: same fields, same ranges.
// Build it with: node packages/ui-json/bin/ui-json.mjs packages/ui-json/examples/tortoise.tsx
// (The host capability names in the examples, like host:history.add, are illustrative until the renderer fixes its list.)
import {
  AudioOutput,
  Button,
  Data,
  EnginePage,
  Group,
  History,
  HyperParameters,
  Select,
  SeedInput,
  Show,
  Slider,
  TextArea,
  TextInput,
  Toggle,
} from "@tts-webui/ui-json/components";

// The page file runs once at build time, so plain JavaScript can stamp out the repetitive parts.
const autoregressive = [
  ["samples", "Samples", 4, 256, 1],
  ["temperature", "Temperature", 0, 1, 0.01],
  ["length_penalty", "Length penalty", 0, 10, 0.1],
  ["repetition_penalty", "Repetition penalty", 0, 10, 0.1],
  ["top_p", "Top P", 0, 1, 0.01],
  ["max_mel_tokens", "Max mel tokens", 10, 600, 1],
] as const;

const diffusion = [
  ["diffusion_iterations", "Diffusion iterations", 4, 400, 1],
  ["cond_free_k", "Cond free K", 0, 10, 0.1],
  ["diffusion_temperature", "Diffusion temperature", 0, 1, 0.01],
] as const;

export default (
  <EnginePage
    id="tortoise"
    title="Tortoise"
    history="tortoise"
    output="last_audio"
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
      last_audio: null,
    }}
  >
    <Data id="speakers" source="ext:speakers" />
    <Data id="models" source="ext:models" />

    <div className="flex w-full flex-col gap-y-4 pt-4">
      <TextArea bind="text" label="Prompt" rows={4} />
      <div className="grid grid-cols-2 gap-4">
        <Select bind="speaker" label="Speaker" options="$data.speakers" />
        <Select bind="preset" label="Preset" options={["ultra_fast", "fast", "standard", "high_quality"]} />
      </div>
      <Toggle bind="split_prompt" label="Generate each line separately" />

      <Group title="Autoregressive">
        {autoregressive.map(([bind, label, min, max, step]) => (
          <Slider bind={bind} label={label} min={min} max={max} step={step} />
        ))}
      </Group>

      <Group title="Diffusion">
        {diffusion.map(([bind, label, min, max, step]) => (
          <Slider bind={bind} label={label} min={min} max={max} step={step} />
        ))}
        <Toggle bind="cond_free" label="Use cond free" />
        <Show when="cond_free">
          <p className="text-sm text-muted-foreground">Cond free runs the diffusion twice per step. It is slower and sounds cleaner.</p>
        </Show>
      </Group>

      <Group title="Model">
        <div className="flex items-end gap-2">
          <Select bind="model" label="Model" options="$data.models" />
          <Button variant="secondary" onClick="ext:refresh_models">
            Refresh
          </Button>
          <Button variant="ghost" onClick={"ext:unload_model"}>
            Unload
          </Button>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Toggle bind="kv_cache" label="KV cache" />
          <Toggle bind="use_deepspeed" label="Deepspeed" />
          <Toggle bind="half" label="Half precision" />
          <Toggle bind="use_basic_cleaners" label="Basic cleaners" />
        </div>
        <TextInput bind="tokenizer" label="Tokenizer" placeholder="default" />
      </Group>

      <SeedInput bind="seed" randomBind="use_random_seed" />
      <Slider bind="candidates" label="Candidates" min={1} max={8} step={1} />
      <TextInput bind="generation_name" label="Generation name" />

      <Button onClick={{ call: "ext:generate", then: [{ call: "host:history.add" }] }}>Generate</Button>
    </div>

    <div className="flex flex-row gap-2">
      <AudioOutput label="Tortoise output" />
      <HyperParameters />
    </div>
    <History filter={["sendToTortoise", "sendToTortoiseVoiceGeneration"]} />
  </EnginePage>
);
