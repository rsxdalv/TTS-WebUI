/** @jsxImportSource @tts-webui/ui-json */
// The built-in Maha TTS React page (src/pages/text-to-speech/maha-tts.tsx, components/MahaInputs.tsx) written in the page format: same
// fields, defaults and choices, drawn by the host's renderer, no logic.js. Generate is the host's one-call route (/api/gradio/maha), the
// one the built-in page and the workflow graphs use, so a history item has the same shape and "use parameters" and Favorite keep working.
// The state names are the metadata keys of that route's answer on purpose: "use parameters" copies metadata into the state.
// Differences from the built-in page: the Open voices button opens voices/maha-tts (the folder the engine reads; the built-in page opens
// voices/tortoise), and the page has Reset Parameters as the built-in one does.
// Build and install: node examples/install-page.mjs maha-react   (or --out DIR for the Extension installer)
import {
  AudioOutput,
  Button,
  Data,
  EnginePage,
  History,
  HyperParameters,
  Radio,
  SeedInput,
  Select,
  TextArea,
} from "@tts-webui/ui-json/components";

const languages = ["english", "tamil", "telugu", "punjabi", "marathi", "hindi", "gujarati", "bengali", "assamese"];

export default (
  <EnginePage
    id="maha-tts"
    title="Maha"
    history="maha-tts"
    state={{
      seed: 0,
      use_random_seed: true,
      text: "",
      model_name: "Smolie-in",
      text_language: "english",
      speaker_name: "",
      device: "auto",
      refresh: 0,
    }}
  >
    {/* the speakers come from the engine; `refresh` is a counter the Refresh button bumps, which reloads them */}
    <Data id="speakers" source="ext:speakers" deps={["refresh"]} />

    <div className="flex w-full flex-col gap-y-4 p-4">
      <div className="flex w-full justify-center gap-x-6">
        <div className="flex w-1/2 flex-col gap-y-4">
          <TextArea bind="text" label="Text" rows={6} />
          <div className="flex items-center gap-4">
            <Radio
              bind="model_name"
              label="Model"
              options={[
                { value: "Smolie-en", label: "English" },
                { value: "Smolie-in", label: "Indian" },
              ]}
            />
            <Button variant="ghost" icon="server-off" title="Unload model" onClick={{ call: "ext:unload_model", args: {} }} />
          </div>
          <Radio bind="text_language" label="Text Language" options={languages.map((l) => ({ value: l, label: l[0].toUpperCase() + l.slice(1) }))} />
        </div>
        <div className="flex w-1/2 flex-col gap-y-4">
          <div className="flex items-end gap-2">
            <Select className="min-w-0 flex-1" bind="speaker_name" label="Speaker" options="$data.speakers ?? []" />
            <Button variant="ghost" icon="folder-open" title="Open the voices folder" onClick={{ call: "ext:open_folder", args: { path: "'voices/maha-tts'" } }} />
            <Button variant="ghost" icon="refresh-cw" title="Refresh the list" onClick={{ call: "host:state.patch", args: { refresh: "refresh + 1" } }} />
          </div>
          <p className="text-sm">Note: The speaker audio must be mono at this time.</p>
          <SeedInput bind="seed" randomBind="use_random_seed" />
          <Radio
            bind="device"
            label="Device"
            options={[
              { value: "auto", label: "auto", icon: "bot" },
              { value: "cpu", label: "cpu", icon: "cpu" },
              { value: "cuda", label: "cuda", icon: "keyboard-music" },
            ]}
          />
          <Button variant="secondary" onClick="host:state.reset">
            Reset Parameters
          </Button>
        </div>
      </div>

      <div className="flex flex-row gap-2">
        <AudioOutput label="Maha Output" />
        <HyperParameters />
      </div>

      <History filter={["sendToMaha"]} labelKey="text" />
    </div>
  </EnginePage>
);
