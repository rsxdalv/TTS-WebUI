/** @jsxImportSource @tts-webui/ui-json */
// The built-in ACE-Step React page (src/pages/audio-music-generation/ace-step.tsx, components/AceStepInputs.tsx) written in the
// page format: same fields, defaults and ranges, drawn by the host's renderer. No logic.js and no sandbox: Generate is the host's
// own one-call route (/api/gradio/ace_step_infer), the one the built-in page uses, so a history item has the same shape
// ({audio, metadata}) and "use parameters" and Favorite keep working. The state names are the route's field names, which are also
// the metadata keys of its answer. Not carried over: the built-in page's tag chips with a delete button.
// Build and install: node examples/install-page.mjs ace-step-react   (or --out DIR for the Extension installer)
import {
  Accordion,
  AudioOutput,
  Button,
  Card,
  EnginePage,
  FileInput,
  History,
  HyperParameters,
  Radio,
  Show,
  Slider,
  TextArea,
  TextInput,
  Toggle,
} from "@tts-webui/ui-json/components";

const lyrics = `[verse]
Neon lights they flicker bright
City hums in dead of night
Rhythms pulse through concrete veins
Lost in echoes of refrains

[verse]
Bassline groovin' in my chest
Heartbeats match the city's zest
Electric whispers fill the air
Synthesized dreams everywhere

[chorus]
Turn it up and let it flow
Feel the fire let it grow
In this rhythm we belong
Hear the night sing out our song

[verse]
Guitar strings they start to weep
Wake the soul from silent sleep
Every note a story told
In this night we’re bold and gold

[bridge]
Voices blend in harmony
Lost in pure cacophony
Timeless echoes timeless cries
Soulful shouts beneath the skies

[verse]
Keyboard dances on the keys
Melodies on evening breeze
Catch the tune and hold it tight
In this moment we take flight
`;

export default (
  <EnginePage
    id="ace-step"
    title="ACE-Step"
    history="ace-step"
    state={{
      seed: 0,
      use_random_seed: true,
      audio_duration: -1,
      tags: "funk, pop, soul, rock, melodic, guitar, drums, bass, keyboard, percussion, 105 BPM, energetic, upbeat, groovy, vibrant, dynamic",
      lyrics,
      infer_steps: 27,
      guidance_scale: 15,
      scheduler_type: "euler",
      cfg_type: "apg",
      granularity_scale: 10,
      guidance_interval: 0.5,
      guidance_interval_decay: 0,
      min_guidance_scale: 3,
      use_erg_for_tag: true,
      use_erg_for_lyric: true,
      use_erg_for_diffusion: true,
      oss_steps: "",
      guidance_scale_text: 0,
      guidance_scale_lyric: 0,
      manual_seeds: "",
      audio2audio_enable: false,
      ref_audio_strength: 0.5,
      ref_audio_input: null,
    }}
  >
    <div className="grid w-full grid-cols-1 gap-4 p-4">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="flex flex-col gap-4">
          <Card
            title="Tags"
            description="Support tags, descriptions, and scene. Use commas to separate different tags. Tags and lyrics examples are from the AI music generation community."
          >
            <TextArea
              bind="tags"
              rows={3}
              placeholder="funk, pop, soul, rock, melodic, guitar, drums, bass, keyboard, percussion, 105 BPM, energetic, upbeat, groovy, vibrant, dynamic"
            />
          </Card>
          <Card
            title="Lyrics"
            description="Support lyric structure tags like [verse], [chorus], and [bridge] to separate different parts of the lyrics. Use [instrumental] or [inst] to generate instrumental music. Not support genre structure tag in lyrics."
          >
            <TextArea
              bind="lyrics"
              rows={32}
              placeholder={"[verse]\nNeon lights they flicker bright\nCity hums in dead of night\n\n[chorus]\nTurn it up and let it flow\nFeel the fire let it grow"}
            />
          </Card>
        </div>

        <div className="flex flex-col gap-4">
          <Card title="Audio Duration" description="-1 means random duration (30 ~ 240).">
            <Slider bind="audio_duration" min={-1} max={240} step={1} decimals={0} />
          </Card>

          <Card title="Audio-to-Audio" description="Use a reference audio to guide the generation.">
            <Toggle
              bind="audio2audio_enable"
              label="Enable Audio-to-Audio"
              info="When enabled, the model will use the reference audio to guide generation."
            />
            <Show when="audio2audio_enable">
              <Slider bind="ref_audio_strength" label="Reference Audio Strength" min={0} max={1} step={0.01} decimals={2} />
              <FileInput bind="ref_audio_input" label="Reference Audio" />
            </Show>
          </Card>

          <Button variant="secondary" onClick="host:state.reset">
            Reset Parameters
          </Button>

          <Accordion title="Basic Settings" open>
            <div className="cell grid grid-cols-4 items-end gap-2">
              <Slider bind="infer_steps" label="Infer Steps" min={1} max={1000} step={1} orientation="vertical" />
              <Slider bind="guidance_scale" label="Guidance Scale" min={0} max={200} step={0.1} decimals={1} orientation="vertical" />
              <Slider bind="guidance_scale_text" label="Guidance Scale Text" min={0} max={10} step={0.1} decimals={1} orientation="vertical" />
              <Slider bind="guidance_scale_lyric" label="Guidance Scale Lyric" min={0} max={10} step={0.1} decimals={1} orientation="vertical" />
            </div>
            <p className="text-sm text-muted-foreground">
              Guidance Scale: when guidance_scale_lyric &gt; 1 and guidance_scale_text &gt; 1, the guidance scale will not be applied.
            </p>
            <p className="text-sm text-muted-foreground">
              Guidance Scale Text: guidance scale for the text condition. It can only apply to cfg. Set guidance_scale_text=5.0, guidance_scale_lyric=1.5 for start.
            </p>
            <TextInput bind="manual_seeds" label="Manual Seeds (default None)" placeholder="1,2,3,4" />
          </Accordion>

          <Accordion title="Advanced Settings">
            <Radio
              bind="scheduler_type"
              label="Scheduler Type"
              info="Scheduler type for the generation. euler is recommended. heun will take more time."
              options={[
                { value: "euler", label: "Euler" },
                { value: "heun", label: "Heun" },
              ]}
            />
            <Radio
              bind="cfg_type"
              label="CFG Type"
              info="CFG type for the generation. apg is recommended. cfg and cfg_star are almost the same."
              options={[
                { value: "cfg", label: "CFG" },
                { value: "apg", label: "APG" },
                { value: "cfg_star", label: "CFG Star" },
              ]}
            />
            <Toggle bind="use_erg_for_tag" label="Use ERG for Tag" info="It will multiply a temperature to the attention to make a weaker tag condition and make better diversity." />
            <Toggle bind="use_erg_for_lyric" label="Use ERG for Lyric" info="The same but apply to lyric encoder's attention." />
            <Toggle bind="use_erg_for_diffusion" label="Use ERG for Diffusion" info="The same but apply to diffusion model's attention." />
            <div className="cell grid grid-cols-4 items-end gap-2">
              <Slider bind="granularity_scale" label="Granularity Scale" min={-100} max={100} step={0.1} decimals={1} orientation="vertical" />
              <Slider bind="guidance_interval" label="Guidance Interval" min={0} max={1} step={0.01} decimals={2} orientation="vertical" />
              <Slider bind="guidance_interval_decay" label="Guidance Interval Decay" min={0} max={1} step={0.01} decimals={2} orientation="vertical" />
              <Slider bind="min_guidance_scale" label="Min Guidance Scale" min={0} max={200} step={0.1} decimals={1} orientation="vertical" />
            </div>
            <p className="text-sm text-muted-foreground">
              Granularity Scale: higher values can reduce artifacts. Guidance Interval: 0.5 means only apply guidance in the middle steps (0.25 * infer_steps to 0.75 * infer_steps).
              Guidance Interval Decay: guidance scale will decay from guidance_scale to min_guidance_scale in the interval; 0.0 means no decay. Min Guidance Scale: the end scale of that decay.
            </p>
            <TextArea
              bind="oss_steps"
              label="OSS Steps"
              info="Optimal Steps for the generation. But not test well."
              placeholder="16, 29, 52, 96, 129, 158, 172, 183, 189, 200"
            />
          </Accordion>
        </div>
      </div>

      <div className="flex gap-2">
        <AudioOutput label="ACE-Step Output" />
        <HyperParameters />
      </div>
      <History filter={["sendToAceStep"]} labelKey="tags" />
    </div>
  </EnginePage>
);
