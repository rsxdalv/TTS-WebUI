/** @jsxImportSource @tts-webui/ui-json */
// The four built-in Bark React pages (src/pages/text-to-speech/bark/: generation, bark_voice_generation, voices, bark_settings) as
// ONE extension page with four tabs: a package has one ui/ folder, so one Bundled page (tts_webui_extension.bark). No logic.js and no
// sandbox: every button calls one of the host's own one-call routes (what extension.json lists).
//
// Generate is the host's /api/gradio/bark, the route the built-in page and the workflow graphs use, so a history item has the same shape
// ({audio, npz, metadata, folder_root}); the route's answer also says the request's names in the metadata (text, burn_in_prompt, ...),
// which is what "use parameters" copies into the state. State names of the Generate tab are the built-in page's, so a saved
// generation round-trips. The other tabs' fields have their own prefix (vg_ for Voice Generation) so no metadata key can overwrite them.
// Build and install: node examples/install-page.mjs bark-react   (or --out DIR for the Extension installer)
import { AudioOutput, Button, Data, EnginePage, FileInput, For, History, HyperParameters, Radio, SeedInput, Select, Separator, Show, Slider, Tab, Tabs, TextArea, Toggle } from "@tts-webui/ui-json/components";

// The built-in "Voice" picker (components/BarkVoice.tsx): a language, a speaker number and V2 make the history prompt "v2/en_speaker_0".
const languages = [
  ["English", "en"],
  ["German", "de"],
  ["Spanish", "es"],
  ["French", "fr"],
  ["Hindi", "hi"],
  ["Italian", "it"],
  ["Japanese", "ja"],
  ["Korean", "ko"],
  ["Polish", "pl"],
  ["Portuguese", "pt"],
  ["Russian", "ru"],
  ["Turkish", "tr"],
  ["Chinese", "zh"],
] as const;
const languageCode = languages.reduce((expr, [name, code]) => `voice_language == '${name}' ? '${code}' : ${expr}`, "'en'");
const pickVoice = { call: "host:state.patch", args: { history_prompt: `(voice_v2 ? 'v2/' : '') + (${languageCode}) + '_speaker_' + voice_speaker` } } as const;

// The built-in page's voice-cloning tokenizers (pages/text-to-speech/bark/bark_voice_generation.tsx).
const tokenizers = [
  "quantifier_hubert_base_ls960.pth @ GitMylo/bark-voice-cloning",
  "quantifier_hubert_base_ls960_14.pth @ GitMylo/bark-voice-cloning",
  "quantifier_V1_hubert_base_ls960_23.pth @ GitMylo/bark-voice-cloning",
  "polish-HuBERT-quantizer_8_epoch.pth @ Hobis/bark-voice-cloning-polish-HuBERT-quantizer",
  "german-HuBERT-quantizer_14_epoch.pth @ CountFloyd/bark-voice-cloning-german-HuBERT-quantizer",
  "es_tokenizer.pth @ Lancer1408/bark-es-tokenizer",
  "portuguese-HuBERT-quantizer_24_epoch.pth @ MadVoyager/bark-voice-cloning-portuguese-HuBERT-quantizer",
];

// The settings the Settings tab saves, in the order the route takes them.
const settingKeys = ["text_use_gpu", "text_use_small", "coarse_use_gpu", "coarse_use_small", "fine_use_gpu", "fine_use_small", "codec_use_gpu"] as const;
const settingArgs = Object.fromEntries(settingKeys.map((k) => [k, k]));
const saveSettings = [
  { call: "ext:save_config", args: settingArgs },
  { call: "host:state.patch", args: { settings_note: "result" } },
];
const settingRows = [
  ["Text generation:", "text_use_gpu", "text_use_small"],
  ["Coarse-to-fine inference:", "coarse_use_gpu", "coarse_use_small"],
  ["Fine-tuning:", "fine_use_gpu", "fine_use_small"],
  ["Codec:", "codec_use_gpu", null],
] as const;

/** A voice menu of the Generate tab (components/BarkOldGeneration.tsx): the generations' .npz files, with the buttons under it. */
const NpzMenu = ({ name, label }: { name: string; label: string }) => (
  <div className="flex flex-col gap-y-2">
    <Select bind={name} label={label} options="$data.npz ?? []" />
    <Show when={name}>
      <p className="break-all text-xs text-muted-foreground">{`{{${name}}}`}</p>
    </Show>
    <div className="flex flex-row gap-x-2">
      <Button variant="ghost" icon="refresh-cw" title="Refresh the list" onClick={{ call: "host:state.patch", args: { refresh: "refresh + 1" } }} />
      <Button variant="ghost" icon="x" title="No prompt" onClick={{ call: "host:state.patch", args: { [name]: "''" } }} />
      <Button
        variant="secondary"
        icon="play"
        disabled={`!${name}`}
        onClick={[
          { call: "ext:encodec", args: { npz_file: name } },
          { call: "host:state.patch", args: { npz_audio: "result" } },
        ]}
      >
        Play as Audio
      </Button>
      <Button variant="secondary" icon="save" disabled={`!${name}`} onClick={{ call: "ext:save_voice", args: { npz: name } }}>
        Save to Voices
      </Button>
    </div>
  </div>
);

export default (
  <EnginePage
    id="bark-tts"
    title="Bark"
    history="bark-tts"
    state={{
      // Generate: BarkGenerationParams, the built-in page's own defaults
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
      // the page's own: the open tab, the counter the Refresh buttons bump, the voice picker and the last "Play as Audio" / Listen result
      tab: "generate",
      refresh: 0,
      voice_language: "English",
      voice_speaker: "0",
      voice_v2: true,
      npz_audio: null,
      voices_audio: null,
      // Voice Generation (BarkVoiceGenerationParams) and its result
      vg_tokenizer: "quantifier_hubert_base_ls960.pth @ GitMylo/bark-voice-cloning",
      vg_use_gpu: true,
      vg_audio: { __type: "local_cache_file", path: "https://www.mfiles.co.uk/mp3-downloads/gs-cd-track2.mp3" },
      vg_filename: "",
      vg_preview: null,
      // Settings (BarkSettingsParams): the engine's saved choices, and the answer of the last save
      text_use_gpu: false,
      text_use_small: false,
      coarse_use_gpu: false,
      coarse_use_small: false,
      fine_use_gpu: false,
      fine_use_small: false,
      codec_use_gpu: false,
      settings_note: "Changes will be automatically saved",
    }}
  >
    {/* the voice menu, and the Voices tab's list; `refresh` is the counter the Refresh buttons bump */}
    <Data id="npz" source="ext:npz_list" deps={["refresh"]} />
    <Data id="voices" source="ext:voices" deps={["refresh"]} />

    <div className="flex w-full flex-col gap-y-2 p-4">
      <Tabs bind="tab">
        <Tab id="generate" label="Generate">
          <div className="flex flex-col gap-y-2">
            <div className="flex flex-row gap-x-2">
              <div className="flex min-w-0 flex-1 flex-col gap-y-2">
                <NpzMenu name="history_prompt_semantic" label="History Prompt Semantic" />
                <NpzMenu name="history_prompt" label="History Prompt" />
                <Show when="npz_audio">
                  <AudioOutput value="npz_audio" label="Voice preview" />
                </Show>
                <div className="cell flex flex-col gap-4">
                  <h3 className="text-sm">Voice:</h3>
                  <Radio bind="voice_language" label="Language" options={languages.map(([name]) => name)} onChange={pickVoice} />
                  <Separator />
                  <Radio bind="voice_speaker" label="Speaker ID" options={["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"]} onChange={pickVoice} />
                  <Separator />
                  <Toggle bind="voice_v2" label="Use V2" onChange={pickVoice} />
                </div>
              </div>
              <div className="flex min-w-0 flex-1 flex-col gap-y-2">
                <div className="grid grid-cols-1 gap-4">
                  <Radio bind="long_prompt_radio" label="Prompt type" options={["Short prompt (<15s)", "Split prompt by lines"]} />
                  <Radio
                    bind="long_prompt_history_radio"
                    label="For each subsequent generation"
                    options={["Use old generation as history", "or Use history prompt setting", "or Clear history"]}
                  />
                </div>
                <div className="cell grid grid-cols-3 items-end gap-2">
                  <Slider bind="text_temp" label="Text temperature" min={0} max={1.2} step={0.01} decimals={2} orientation="vertical" className="h-40" />
                  <Slider bind="waveform_temp" label="Waveform temperature" min={0} max={1.2} step={0.01} decimals={2} orientation="vertical" className="h-40" />
                  <Slider bind="max_length" label="Max length (s)" min={0.1} max={18} step={0.1} decimals={1} orientation="vertical" className="h-40" />
                </div>
                <SeedInput bind="seed" randomBind="use_random_seed" />
              </div>
            </div>
            <TextArea bind="burn_in_prompt" label="Burn In Prompt (Optional)" rows={3} />
            <TextArea bind="text" label="Prompt" rows={6} />
            <div className="flex flex-row gap-4">
              <AudioOutput label="Bark Output" />
              <HyperParameters />
            </div>
            <History filter={["sendToBark", "sendToBarkVoiceGeneration"]} />
          </div>
        </Tab>

        <Tab id="voice" label="Voice Generation">
          <div className="flex gap-x-4">
            <div className="flex w-1/2 flex-col gap-y-2">
              <Select
                bind="vg_tokenizer"
                label="Tokenizer"
                options={tokenizers}
                onChange={{ call: "ext:tokenizer_load", args: { tokenizer: "vg_tokenizer", use_gpu: "vg_use_gpu" } }}
              />
              <Toggle bind="vg_use_gpu" label="Use GPU" />
              <FileInput bind="vg_audio" label="Audio" />
              <Button
                onClick={[
                  { call: "ext:voice_generate", args: { audio: "vg_audio", use_gpu: "vg_use_gpu" } },
                  { call: "host:state.patch", args: { vg_filename: "result.filename", vg_preview: "result.preview" } },
                ]}
              >
                Generate Bark Voice
              </Button>
            </div>
            <div className="flex w-1/2 flex-col gap-y-4">
              <p className="text-sm">Result voice file name (read only):</p>
              <p className="cell min-h-10 break-all text-sm">{"{{vg_filename}}"}</p>
              <AudioOutput value="vg_preview" label="Encodec audio preview" />
              <Show when="vg_filename">
                <Button
                  variant="secondary"
                  icon="send-horizontal"
                  onClick={{ call: "host:state.patch", args: { history_prompt: "vg_filename", history_prompt_semantic: "vg_filename", tab: "'generate'" } }}
                >
                  Use as voice
                </Button>
              </Show>
            </div>
          </div>
        </Tab>

        <Tab id="voices" label="Voices">
          <div className="flex flex-col gap-y-4">
            <div className="flex items-center gap-2">
              <Button variant="ghost" icon="refresh-cw" title="Refresh the list" onClick={{ call: "host:state.patch", args: { refresh: "refresh + 1" } }} />
              <Show when="voices_audio">
                <AudioOutput value="voices_audio" label="Voice preview" />
              </Show>
            </div>
            <Show when="len($data.voices ?? []) == 0">
              <p className="text-sm text-muted-foreground">No voices saved yet. "Save to Voices" on the Generate tab puts one here.</p>
            </Show>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              <For each="$data.voices ?? []" as="voice">
                <div className="cell flex flex-col gap-y-2">
                  <p className="break-all text-lg">{"{{voice.filename}}"}</p>
                  <Show when="voice.prompt">
                    <p className="line-clamp-3 text-xs text-muted-foreground">{"{{voice.prompt}}"}</p>
                  </Show>
                  <Show when="voice.date">
                    <p className="text-xs text-muted-foreground">{"{{voice.date}}"}</p>
                  </Show>
                  <div className="flex w-full justify-between">
                    <Button
                      variant="secondary"
                      icon="circle-play"
                      onClick={[
                        { call: "ext:encodec", args: { npz_file: "voice.filename" } },
                        { call: "host:state.patch", args: { voices_audio: "result" } },
                      ]}
                    >
                      Listen
                    </Button>
                    <Button
                      variant="secondary"
                      icon="send-horizontal"
                      onClick={{ call: "host:state.patch", args: { history_prompt: "voice.filename", history_prompt_semantic: "voice.filename", tab: "'generate'" } }}
                    >
                      Run
                    </Button>
                  </div>
                </div>
              </For>
            </div>
          </div>
        </Tab>

        <Tab id="settings" label="Settings">
          <div className="mt-3 flex gap-4">
            <div className="flex w-3/4 flex-col gap-4 p-4">
              {settingRows.map(([title, gpu, small]) => (
                <div className="cell flex items-center gap-2">
                  <p className="text-md mr-auto">{title}</p>
                  <Toggle bind={gpu} label="Use GPU" onChange={saveSettings} />
                  {small && <Toggle bind={small} label="Use small model" onChange={saveSettings} />}
                </div>
              ))}
              <Button
                variant="secondary"
                icon="refresh-cw"
                onClick={{
                  call: "ext:get_config",
                  args: {},
                  then: [{ call: "host:state.patch", args: Object.fromEntries(settingKeys.map((k) => [k, `result.${k}`])) }],
                }}
              >
                Load the saved settings
              </Button>
            </div>
            <div className="flex w-1/2 flex-col gap-y-4">
              <ul className="list-inside list-disc text-sm">
                <li>10 GB of VRAM or more: use the large models.</li>
                <li>Under 10 GB: use the small models.</li>
                <li>Under 4 GB: use CPU offloading (requires a restart).</li>
                <li>Under 2 GB: use CPU offloading and only the small models.</li>
              </ul>
              <ul className="list-inside list-disc text-sm">
                <li>Text generation and coarse-to-fine are of similar importance.</li>
                <li>Small models might not have a perceptible difference.</li>
              </ul>
              <div className="cell h-20 overflow-y-scroll text-xs">{"{{settings_note}}"}</div>
            </div>
          </div>
        </Tab>
      </Tabs>
    </div>
  </EnginePage>
);
