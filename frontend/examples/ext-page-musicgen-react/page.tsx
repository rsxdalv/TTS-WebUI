/** @jsxImportSource @tts-webui/ui-json */
// The built-in Musicgen page (src/pages/audio-music-generation/musicgen.tsx, components/MusicgenInputs.tsx) written in the page
// format: same fields, defaults and ranges, drawn by the host's renderer. No logic.js and no sandbox: Generate is the host's own
// one-call route (/api/gradio/musicgen), the one the built-in page uses, so a history item has the same shape (audio, metadata,
// folder_root) and Favorite and "use parameters" keep working. The state names are what the route takes and what its metadata says.
// The built-in page's Size / Stereo / Melody switches only pick one of the model names below, so here the model is one menu.
// Build and install: node examples/install-page.mjs musicgen-react   (or --out DIR for the Extension installer)
import {
  AudioOutput,
  Button,
  Card,
  EnginePage,
  FileInput,
  History,
  HyperParameters,
  SeedInput,
  Select,
  Slider,
  TextArea,
  Toggle,
} from "@tts-webui/ui-json/components";

// [model, label]: every name the built-in page's Size, Stereo and Melody switches can make
const models = [
  ["facebook/musicgen-small", "Small"],
  ["facebook/musicgen-medium", "Medium"],
  ["facebook/musicgen-large", "Large"],
  ["facebook/musicgen-melody", "Medium · melody"],
  ["facebook/musicgen-melody-large", "Large · melody"],
  ["facebook/musicgen-stereo-small", "Small · stereo"],
  ["facebook/musicgen-stereo-medium", "Medium · stereo"],
  ["facebook/musicgen-stereo-large", "Large · stereo"],
  ["facebook/musicgen-stereo-melody", "Medium · stereo · melody"],
  ["facebook/musicgen-stereo-melody-large", "Large · stereo · melody"],
  ["facebook/audiogen-medium", "Audiogen (sound effects)"],
] as const;

export default (
  <EnginePage
    id="musicgen-tts"
    title="Musicgen"
    history="musicgen-tts"
    state={{
      seed: 0,
      use_random_seed: true,
      text: "lofi hip hop beats to relax/study to",
      melody: "",
      model_name: "facebook/musicgen-small",
      duration: 1,
      topk: 250,
      topp: 0,
      temperature: 1,
      cfg_coef: 3,
      use_multi_band_diffusion: false,
    }}
  >
    <div className="grid w-full grid-cols-1 gap-4 p-4">
      <div className="flex w-full justify-center gap-x-6">
        <div className="flex w-1/2 flex-col gap-y-2">
          <TextArea bind="text" label="Text" rows={4} />
          <div className="cell flex flex-col gap-4">
            <Select bind="model_name" label="Model" options={models.map(([value, label]) => ({ value, label }))} info="Melody models take the audio below as the tune to follow." />
          </div>
          <FileInput bind="melody" label="Melody" />
        </div>
        <div className="flex w-1/2 flex-col gap-4">
          <Slider bind="duration" label="Duration" min={0.5} max={360} step={0.5} decimals={1} />
          <div className="grid grid-cols-4 gap-2">
            <Slider bind="topk" label="Top-K" min={0} max={250} step={1} orientation="vertical" className="h-40" />
            <Slider bind="topp" label="Top-P" min={0} max={1.5} step={0.01} decimals={2} orientation="vertical" className="h-40" />
            <Slider bind="temperature" label="Temperature" min={0} max={1.5} step={0.01} decimals={2} orientation="vertical" className="h-40" />
            <Slider bind="cfg_coef" label="CFG Coefficient" min={0} max={10} step={0.1} decimals={1} orientation="vertical" className="h-40" />
          </div>
          <Toggle bind="use_multi_band_diffusion" label="Use Multi Band Diffusion (High VRAM Usage)" info="Multi Band Diffusion is facebook/multiband-diffusion on Hugging Face." />
          <SeedInput bind="seed" randomBind="use_random_seed" />
          <Button variant="secondary" onClick="host:state.reset">
            Reset Parameters
          </Button>
        </div>
      </div>
      <div className="flex gap-2">
        <AudioOutput label="Musicgen Output" />
        <HyperParameters />
      </div>
      <History filter={["sendToMusicgen"]} labelKey="text" />
    </div>
  </EnginePage>
);
