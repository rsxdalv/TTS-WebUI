// Soprano: a tiny English model with one voice. What there is to tune is the sampling and where it stops.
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
  { label: "Greeting", text: "Hello there. It is good to hear from you again." },
  { label: "Announcement", text: "The next train to the city centre leaves from platform four in five minutes." },
  {
    label: "Narration",
    text: "The lighthouse had been dark for years. Then, one winter evening, a single window began to glow.",
  },
];

const Speak = ({ run }: { run: Run }) => (
  <Studio
    left={
      <>
        <TextPanel
          run={run}
          description="English only. Long text is split near sentence ends and the audio is joined."
          rows={8}
          examples={EXAMPLES}
        />
        <OneVoice name="Soprano">32 kHz mono. No voice cloning.</OneVoice>
      </>
    }
    right={
      <>
        <Panel title="Delivery" description="How freely the model samples each take.">
          <Presets
            run={run}
            presets={[
              { label: "Steady", values: { temperature: "0.15", top_p: "0.9" } },
              { label: "Default", values: { temperature: undefined, top_p: undefined } },
              { label: "Lively", values: { temperature: "0.6", top_p: "0.95" } },
            ]}
          />
          <OptionSlider run={run} name="temperature" label="Temperature" min={0.05} max={1.5} />
          <OptionSlider run={run} name="top_p" label="Top P" min={0.05} max={1} />
          <OptionSlider run={run} name="repetition_penalty" label="Repetition penalty" min={0.5} max={2} />
          <SeedField run={run} />
        </Panel>
        <Panel title="Ending" description="If a take trails on after the words are over, make it stop sooner.">
          <OptionSlider
            run={run}
            name="eos_bias"
            label="Stop bias"
            min={-5}
            max={5}
            step={0.1}
            hint="Above 0 stops sooner, below 0 lets it run longer."
          />
          <OptionSlider
            run={run}
            name="max_tokens"
            label="Length limit (frames per chunk)"
            min={32}
            max={1024}
            step={16}
          />
          <Note>The model can miss the end of speech at a low temperature, and then runs up to the length limit.</Note>
        </Panel>
        <MoreOptions run={run} />
        <GenerateBar run={run} />
        <OutputPanel run={run} />
      </>
    }
    below={<Takes run={run} />}
  />
);

const ui: FamilyUi = {
  title: "Soprano",
  tagline: "An ultra-light English voice (about 80M parameters) with 32 kHz output.",
  group: "preset",
  sample: "Soprano is a very small text to speech model that answers quickly and speaks in clear, bright audio.",
  views: [{ id: "speak", label: "Speak", View: Speak }],
};

export default ui;
