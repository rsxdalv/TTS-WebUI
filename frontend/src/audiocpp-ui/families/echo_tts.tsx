// Echo-TTS: English cloning from a clip alone, one or two speakers, in a window of at most 29.7 s per chunk.
import React from "react";
import {
  GenerateBar,
  MoreOptions,
  OptionSelect,
  OptionSlider,
  OutputPanel,
  Panel,
  Presets,
  ReferencePanel,
  SeedField,
  Studio,
  Takes,
  TextPanel,
  useClaim,
} from "../kit";
import { DialogueEditor, LengthNote, S_TAGS } from "../shared/expressive";
import type { Run } from "../useRun";
import type { FamilyUi } from "../types";

const WINDOW_SECONDS = 29.7;

const PUNCTUATION =
  "Commas act as pauses. Colons, semicolons and em dashes are read as commas. Exclamation marks add expression but can lower quality.";

const Length = ({ run }: { run: Run }) => (
  <LengthNote
    run={run}
    maxSeconds={WINDOW_SECONDS}
    warning="That is more than one 29.7 s window: the text is made in separate chunks, which may not join smoothly."
  />
);

const Voice = ({ run }: { run: Run }) => (
  <>
    <ReferencePanel
      run={run}
      hint="About 10 seconds of clean speech works well, and no transcript is needed. At most the first 30 seconds are sent. The clip is not saved."
    />
    {!run.reference && (
      <p className="text-xs text-amber-600">
        Echo is a cloning model: choose a clip. Running without one has not been tried.
      </p>
    )}
  </>
);

const Controls = ({ run }: { run: Run }) => {
  // guidance_scale works only with joint guidance, a server setting this app does not use.
  useClaim("guidance_scale", "sway_coeff");
  return (
    <>
      <Panel title="Voice match" description="How closely the speech follows the clip and the text.">
        <Presets
          run={run}
          presets={[
            { label: "Natural", values: { speaker_kv_scale: undefined } },
            {
              label: "Force speaker",
              title: "For when the voice drifts from the clip",
              values: { speaker_kv_scale: "1.5" },
            },
          ]}
        />
        <OptionSlider run={run} name="speaker_guidance_scale" label="Speaker guidance" min={0} max={15} step={0.5} />
        <OptionSlider run={run} name="text_guidance_scale" label="Text guidance" min={0} max={10} step={0.5} />
        <OptionSlider run={run} name="speaker_kv_scale" label="Speaker strength" min={1} max={3} hint="1 is off." />
        <OptionSlider run={run} name="reference_duration_sec" label="Clip seconds used" min={1} max={30} step={1} />
      </Panel>
      <Panel title="Quality and speed">
        <Presets
          run={run}
          presets={[
            { label: "Full (40 steps)", values: { t_schedule_mode: undefined, num_inference_steps: undefined } },
            { label: "Fast (sway, 12 steps)", values: { t_schedule_mode: "sway", num_inference_steps: "12" } },
          ]}
        />
        <OptionSlider run={run} name="num_inference_steps" label="Steps" min={4} max={80} step={1} />
        <OptionSelect run={run} name="t_schedule_mode" label="Step schedule" />
        {run.values.t_schedule_mode === "sway" && (
          <OptionSlider run={run} name="sway_coeff" label="Sway coefficient" min={-1} max={0.5} />
        )}
        <OptionSlider
          run={run}
          name="guidance_interval"
          label="Guidance every N steps"
          min={1}
          max={4}
          step={1}
          hint="2 is faster at 30 steps or more; not advised below 20."
        />
        <OptionSlider run={run} name="truncation_factor" label="Noise truncation" min={0.1} max={1} />
        <SeedField run={run} />
      </Panel>
      <Panel title="Length">
        <OptionSlider run={run} name="text_chunk_size" label="Chunk size (characters)" min={50} max={700} step={10} />
        <OptionSlider
          run={run}
          name="max_duration_sec"
          label="Window cap (seconds)"
          min={1}
          max={WINDOW_SECONDS}
          step={0.1}
          hint="Leave empty to size it from the text. A short cap gives only the start of the text."
        />
      </Panel>
      <MoreOptions run={run} />
      <GenerateBar run={run} />
      <OutputPanel run={run} />
      <p className="text-xs text-muted-foreground">
        Licence CC-BY-NC-SA-4.0: the audio this model makes may not be used commercially.
      </p>
    </>
  );
};

const Speak = ({ run }: { run: Run }) => (
  <Studio
    left={
      <>
        <TextPanel run={run} description={`English only. ${PUNCTUATION}`} rows={7} />
        <Length run={run} />
        <Voice run={run} />
      </>
    }
    right={<Controls run={run} />}
    below={<Takes run={run} />}
  />
);

const Dialogue = ({ run }: { run: Run }) => (
  <Studio
    left={
      <>
        <DialogueEditor
          run={run}
          format={S_TAGS}
          speakers={2}
          description={`Two speakers, English. ${PUNCTUATION}`}
          examples={[
            {
              label: "Demo chat",
              text: "[S1] Alright, I'm going to demo this new model.\n[S2] Go ahead, I'm listening.",
            },
            {
              label: "Quick question",
              text: "[S1] Did you get a chance to try it?\n[S2] I did, this morning, and it was better than I expected.",
            },
          ]}
        />
        <Length run={run} />
        <Voice run={run} />
        <p className="text-xs text-muted-foreground">
          Only one clip can be sent, so you cannot choose a voice for each speaker.
        </p>
      </>
    }
    right={<Controls run={run} />}
    below={<Takes run={run} />}
  />
);

const ui: FamilyUi = {
  title: "Echo-TTS",
  tagline: "English voice cloning from a short clip with no transcript, for lines and two-speaker exchanges up to 30 s.",
  group: "expressive",
  sample: "Alright, I'm going to demo this new model.",
  views: [
    { id: "speak", label: "Speak", View: Speak },
    { id: "dialogue", label: "Dialogue", View: Dialogue },
  ],
};

export default ui;
