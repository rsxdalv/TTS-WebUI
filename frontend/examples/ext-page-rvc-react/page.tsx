/** @jsxImportSource @tts-webui/ui-json */
// The built-in RVC page (src/pages/audio-conversion/rvc.tsx, components/RVCInputs.tsx) written in the page format: same fields,
// defaults and ranges, drawn by the host's renderer. No logic.js and no sandbox: Convert is the host's own one-call route
// (/api/gradio/rvc), the one the built-in page and the workflow graphs use, and the model and index menus are its list routes.
// The state names are what the route takes. Its answer says the engine's own names (f0up_key, index_path, ...) and, for this page,
// the request's names too, so "use parameters" restores the settings.
// Differences from the built-in page: the semitone shift starts as the number 0 (a slider needs a number; the built-in page sends a number once its slider has moved), Generate (the host's generation controls: iterations, Generate, Stop) is the Convert button,
// and Unload is left out (the host has no route for it; the built-in page's call goes nowhere).
// Build and install: node examples/install-page.mjs rvc-react   (or --out DIR for the Extension installer)
import {
  AudioOutput,
  Button,
  Data,
  EnginePage,
  FileInput,
  History,
  HyperParameters,
  Radio,
  Select,
  Slider,
} from "@tts-webui/ui-json/components";

export default (
  <EnginePage
    id="rvc-tts"
    title="RVC"
    history="rvc-tts"
    state={{
      pitch_up_key: 0,
      original_audio: "",
      index: "",
      pitch_collection_method: "harvest",
      model: "",
      search_feature_ratio: 0.66,
      device: "cuda:0",
      use_half_precision_model: false,
      filter_radius_pitch: 3,
      resample_sample_rate: 0,
      voice_envelope_normalizaiton: 0.5,
      protect_breath_sounds: 0.33,
      refresh: 0,
    }}
  >
    {/* the menus come from the engine; `refresh` is a counter the Refresh buttons bump, which reloads them */}
    <Data id="models" source="ext:models" deps={["refresh"]} />
    <Data id="indexes" source="ext:indexes" deps={["refresh"]} />

    <div className="flex w-full flex-col gap-4 p-2">
      <div className="flex flex-col gap-y-2">
        <div className="flex items-end gap-2">
          <Select className="min-w-0 flex-1" bind="model" label="Model" options="$data.models ?? []" />
          <Button variant="ghost" icon="folder-open" title="Open the models folder" onClick="ext:open_models" />
          <Button variant="ghost" icon="refresh-cw" title="Refresh the lists" onClick={{ call: "host:state.patch", args: { refresh: "refresh + 1" } }} />
        </div>
        <div className="flex items-end gap-2">
          <Select className="min-w-0 flex-1" bind="index" label="Index" options="$data.indexes ?? []" />
          <Button variant="ghost" icon="folder-open" title="Open the index folder" onClick="ext:open_indexes" />
          <Button variant="ghost" icon="refresh-cw" title="Refresh the lists" onClick={{ call: "host:state.patch", args: { refresh: "refresh + 1" } }} />
        </div>
      </div>

      <div className="grid grid-cols-12 gap-2">
        <Radio
          className="col-span-1 mb-auto"
          bind="pitch_collection_method"
          label="Pitch Collection Method"
          options={[
            { value: "harvest", label: "Harvest" },
            { value: "pm", label: "PM" },
            { value: "crepe", label: "Crepe" },
            { value: "rmvpe", label: "RMVPE" },
            { value: "fcpe", label: "FCPE" },
          ]}
        />
        <div className="cell col-span-5 grid grid-cols-5 items-end gap-2">
          <Slider bind="pitch_up_key" label="Semitone shift" min={-24} max={24} step={1} orientation="vertical" />
          <Slider bind="search_feature_ratio" label="Search Feature Ratio" min={0} max={1} step={0.01} decimals={2} orientation="vertical" />
          <Slider bind="filter_radius_pitch" label="Filter Radius" min={0} max={10} step={1} orientation="vertical" />
          <Slider bind="protect_breath_sounds" label="Protect Breath Sounds" min={0} max={0.5} step={0.01} decimals={2} orientation="vertical" />
          <Slider bind="voice_envelope_normalizaiton" label="Voice Envelope Normalizaiton" min={0} max={1} step={0.01} decimals={2} orientation="vertical" />
        </div>
        <div className="col-span-6 mb-auto flex flex-col">
          <FileInput bind="original_audio" label="Original Audio" />
          <Slider bind="resample_sample_rate" label="Resample to" min={0} max={48000} step={100} />
        </div>
      </div>

      <div className="flex flex-col gap-y-4">
        <HyperParameters />
        <AudioOutput label="RVC Output" />
      </div>

      <History filter={["sendToRvc", "sendToRvcVoiceGeneration"]} />
    </div>
  </EnginePage>
);
