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
import { EspeakNote, LongText, Note, OneVoice } from "../shared/preset";
import type { Run } from "../useRun";
import type { FamilyUi } from "../types";

const examples = [
  { label: "Greeting", text: "Hello from sano T T S, a very small neural text to speech model." },
  { label: "Reminder", text: "Your meeting starts in ten minutes. The notes are on the kitchen table." },
  {
    label: "Story",
    text: "The lighthouse keeper climbed the stairs one last time, lit the lamp, and watched the fog roll in over the bay.",
  },
];

const Speak = ({ run }: { run: Run }) => (
  <Studio
    left={
      <>
        <EspeakNote run={run} />
        <TextPanel run={run} description="English text for the Heart voice." rows={8} examples={examples} />
        <OneVoice name="Heart ♀">English, 24 kHz.</OneVoice>
      </>
    }
    right={
      <>
        <Panel title="Delivery">
          <Presets
            run={run}
            presets={[
              { label: "Slow", values: { speed: "0.8" } },
              { label: "Normal", values: { speed: undefined } },
              { label: "Brisk", values: { speed: "1.25" } },
            ]}
          />
          <OptionSlider run={run} name="speed" label="Speed" min={0.5} max={2} />
        </Panel>
        <Panel
          title="Rendering"
          description="The same text can be rendered many ways. Each seed picks one; try a few and compare the takes."
        >
          <Presets
            run={run}
            presets={[
              { label: "From the text", title: "The same text always sounds the same", values: { seed: undefined } },
              { label: "Take 1", values: { seed: "1" } },
              { label: "Take 2", values: { seed: "2" } },
              { label: "Take 3", values: { seed: "3" } },
            ]}
          />
          <SeedField run={run} />
          <Note>A seed of 0 (the default) is worked out from the text itself.</Note>
        </Panel>
        <LongText run={run} />
        <MoreOptions run={run} />
        <GenerateBar run={run} />
        <OutputPanel run={run} />
      </>
    }
    below={<Takes run={run} />}
  />
);

const ui: FamilyUi = {
  title: "sanoTTS Nano",
  tagline: "A tiny English voice of about 1 MB, for quick speech on very modest hardware.",
  group: "preset",
  sample: "Hello from sano T T S, a very small neural text to speech model.",
  views: [{ id: "speak", label: "Speak", View: Speak }],
};

export default ui;
