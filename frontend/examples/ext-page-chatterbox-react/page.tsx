/** @jsxImportSource @tts-webui/ui-json */
// The built-in Chatterbox React page (src/pages/text-to-speech/chatterbox.tsx, components/ChatterboxInputs.tsx) as an extension
// page: the same fields, defaults, ranges and layout, drawn by the host's renderer. No logic.js and no sandbox: Generate is the
// host's own one-call route (/api/gradio/chatterbox_tts), the one the built-in page uses, so a history item has the same shape
// (audio, metadata, folder_root) and "use parameters" and Favorite keep working. The state names are the metadata keys of that
// route's answer, on purpose: "use parameters" copies metadata into the state.
// Build and install: node examples/install-page.mjs chatterbox-react   (or --out DIR for the Extension installer)
import {
  AudioOutput,
  Button,
  Card,
  EnginePage,
  FileInput,
  History,
  HyperParameters,
  Radio,
  SeedInput,
  Select,
  Slider,
  TextArea,
  Toggle,
} from "@tts-webui/ui-json/components";

const LANGUAGES: Array<[string, string]> = [
  ["ar", "Arabic 🇸🇦"], ["da", "Danish 🇩🇰"], ["de", "German 🇩🇪"], ["el", "Greek 🇬🇷"], ["en", "English 🇬🇧"], ["es", "Spanish 🇪🇸"],
  ["fi", "Finnish 🇫🇮"], ["fr", "French 🇫🇷"], ["he", "Hebrew 🇮🇱"], ["hi", "Hindi 🇮🇳"], ["it", "Italian 🇮🇹"], ["ja", "Japanese 🇯🇵"],
  ["ko", "Korean 🇰🇷"], ["ms", "Malay 🇲🇾"], ["nl", "Dutch 🇳🇱"], ["no", "Norwegian 🇳🇴"], ["pl", "Polish 🇵🇱"], ["pt", "Portuguese 🇧🇷"],
  ["ru", "Russian 🇷🇺"], ["sv", "Swedish 🇸🇪"], ["sw", "Swahili 🇰🇪"], ["tr", "Turkish 🇹🇷"], ["zh", "Chinese 🇨🇳"],
];

export default (
  <EnginePage
    id="chatterbox-tts"
    title="Chatterbox TTS"
    history="chatterbox-tts"
    state={{
      text: "Chatterbox is an expressive text-to-speech model with reference audio support for voice cloning.",
      exaggeration: 0.5,
      cfg_weight: 0.5,
      temperature: 0.8,
      audio_prompt_path: null,
      device: "auto",
      dtype: "bfloat16",
      model_name: "just_a_placeholder",
      seed: -1,
      use_random_seed: true,
      chunked: false,
      halve_first_chunk: false,
      desired_length: 200,
      max_length: 300,
      cpu_offload: false,
      initial_forward_pass_backend: "eager",
      generate_token_backend: "cudagraphs-manual",
      max_new_tokens: 1000,
      max_cache_len: 1500,
      language_id: "en",
    }}
  >
    <div className="grid w-full grid-cols-2 justify-center gap-4">
      <div className="flex flex-col gap-4">
        <Card title="Text Input" description="Enter the text you want to convert to speech using Chatterbox TTS.">
          <TextArea bind="text" rows={4} placeholder="Enter text to synthesize..." />
        </Card>
        <Card title="Voice Parameters" description="Adjust voice characteristics and generation settings.">
          <FileInput bind="audio_prompt_path" label="Reference Audio" />
          <div className="cell grid grid-cols-3 gap-2">
            <Slider bind="exaggeration" label="Exaggeration" min={0} max={2} step={0.05} decimals={2} orientation="vertical" />
            <Slider bind="cfg_weight" label="CFG Weight/Pace" min={0} max={1} step={0.05} decimals={2} orientation="vertical" />
            <Slider bind="temperature" label="Temperature" min={0.05} max={5} step={0.05} decimals={2} orientation="vertical" />
          </div>
          <SeedInput bind="seed" randomBind="use_random_seed" />
        </Card>
      </div>
      <div className="flex flex-col gap-4">
        <AudioOutput label="Generated Audio" />
        <div className="flex justify-start gap-4">
          <div className="cell grid w-full gap-4">
            <div className="flex justify-between">
              <Radio
                bind="model_name"
                label="Model"
                options={[
                  { value: "just_a_placeholder", label: "English" },
                  { value: "multilingual", label: "Multilingual" },
                ]}
              />
              <Button variant="ghost" icon="server-off" title="Unload Model" onClick={{ call: "ext:unload_model", args: {} }} />
            </div>
            <Select bind="language_id" label="Language" options={LANGUAGES.map(([value, label]) => ({ value, label }))} />
            <Radio
              bind="device"
              label="Device"
              options={[
                { value: "auto", label: "Auto", icon: "cable" },
                { value: "cpu", label: "CPU", icon: "microchip" },
                { value: "cuda", label: "CUDA", icon: "memory-stick" },
                { value: "mps", label: "MPS", icon: "cpu" },
              ]}
            />
            <Radio
              bind="dtype"
              label="Dtype"
              options={[
                { value: "float32", label: "Float32", icon: "ticket-x" },
                { value: "float16", label: "Float16", icon: "ticket-slash" },
                { value: "bfloat16", label: "Bfloat16", icon: "brain-cog" },
              ]}
            />
            <Toggle bind="cpu_offload" label="CPU Offloading" icon="package-check" />
          </div>
          <HyperParameters />
        </div>
        <Card title="Chunking" description="Settings for chunked generation for longer prompts.">
          <Toggle bind="chunked" label="Split prompt into chunks" />
          <Toggle bind="halve_first_chunk" label="Halve First Chunk size" />
          <div className="grid grid-cols-2 gap-4">
            <Slider bind="desired_length" label="Desired Length" min={10} max={1000} step={10} />
            <Slider bind="max_length" label="Max Length" min={10} max={1000} step={10} />
          </div>
        </Card>
        <Card title="Advanced Settings">
          <Radio
            bind="initial_forward_pass_backend"
            label="Initial Forward Pass Backend"
            options={[
              { value: "eager", label: "Eager" },
              { value: "cudagraphs", label: "Cudagraphs" },
            ]}
          />
          <Radio
            bind="generate_token_backend"
            label="Generate Token Backend"
            options={[
              { value: "cudagraphs-manual", label: "Cudagraphs Manual" },
              { value: "eager", label: "Eager" },
              { value: "cudagraphs", label: "Cudagraphs" },
              { value: "inductor", label: "Inductor" },
              { value: "cudagraphs-strided", label: "Cudagraphs Strided" },
              { value: "inductor-strided", label: "Inductor Strided" },
            ]}
          />
          <div className="grid grid-cols-2 gap-4">
            <Slider bind="max_new_tokens" label="Max New Tokens" min={100} max={1000} step={10} />
            <Slider bind="max_cache_len" label="Max Cache Length" min={200} max={1500} step={100} />
          </div>
        </Card>
      </div>
    </div>
    <History filter={["sendToChatterbox"]} labelKey="text" />
  </EnginePage>
);
