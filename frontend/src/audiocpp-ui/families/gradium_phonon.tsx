import React from "react";
import {
  GenerateBar,
  MoreOptions,
  OptionSlider,
  OutputPanel,
  Panel,
  Presets,
  SeedField,
  Studio,
  Takes,
  TextPanel,
} from "../kit";
import { Note, OneVoice } from "../shared/preset";
import type { Run } from "../useRun";
import type { FamilyUi } from "../types";

const EXAMPLES = [
  { label: "Greeting", text: "Hello there. I am a small voice that runs right here on your own machine." },
  {
    label: "Announcement",
    text: "The train to the harbour leaves in ten minutes from platform two. Please have your ticket ready.",
  },
  {
    label: "Numbers in words",
    text: "Your order comes to twenty four dollars and fifty cents, and it arrives on the third of May.",
  },
];

const Speak = ({ run }: { run: Run }) => (
  <Studio
    left={
      <>
        <TextPanel run={run} description="English only. Write numbers and abbreviations as words." rows={8} examples={EXAMPLES} />
        {/\d/.test(run.text) && (
          <p className="rounded-md border border-amber-300 p-3 text-xs text-amber-700">
            The text has digits. This model does not expand numbers, currencies or symbols, so spell them out.
          </p>
        )}
        <OneVoice name="Default">Phonon cannot clone a voice from a clip.</OneVoice>
      </>
    }
    right={
      <>
        <Panel title="Delivery">
          <Presets
            run={run}
            presets={[
              { label: "Steadier", values: { temperature: "0.15" } },
              { label: "Default", values: { temperature: undefined } },
              { label: "More varied", values: { temperature: "0.6" } },
            ]}
          />
          <OptionSlider run={run} name="temperature" label="Temperature" min={0.05} max={1.5} />
          <SeedField run={run} />
        </Panel>
        <Panel title="Long text and endings" description="Long input is split into chunks and the audio is joined.">
          <OptionSlider run={run} name="text_chunk_tokens" label="Tokens per chunk" min={10} max={200} step={5} />
          <OptionSlider
            run={run}
            name="eos_threshold"
            label="End-of-speech threshold"
            hint="The score at which the model counts the speech as finished."
            min={0}
            max={10}
            step={0.5}
          />
          <OptionSlider
            run={run}
            name="frames_after_eos"
            label="Frames kept after the end"
            hint="-1 lets the model choose. Raise it if the last word is clipped."
            min={-1}
            max={20}
          />
        </Panel>
        <MoreOptions run={run} />
        <GenerateBar run={run} />
        <OutputPanel run={run} />
        <Note>
          More Phonon voices exist upstream as separate voice files. This page cannot add them, so only the packaged
          voice is offered.
        </Note>
      </>
    }
    below={<Takes run={run} />}
  />
);

const ui: FamilyUi = {
  title: "Gradium Phonon",
  tagline: "A very small English voice built for real-time speech on a CPU or GPU.",
  group: "preset",
  sample: "Phonon is a small speech model. It is quick enough to talk back while you are still listening.",
  views: [{ id: "speak", label: "Speak", View: Speak }],
};

export default ui;
