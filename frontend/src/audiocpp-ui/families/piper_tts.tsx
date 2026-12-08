// Piper: one VITS voice per package (this one is en_US-lessac-medium), fast, with pace and variation controls.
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
import { EspeakNote, LongText, OneVoice } from "../shared/preset";
import type { Run } from "../useRun";
import type { FamilyUi } from "../types";

const EXAMPLES = [
  { label: "Weather", text: "The northern wind crossed the quiet harbor. By evening the rain had moved inland." },
  {
    label: "Announcement",
    text: "Attention, please. The next train to the city leaves from platform two in ten minutes.",
  },
  {
    label: "Instructions",
    text: "First, preheat the oven. Next, mix the flour and sugar in a large bowl. Then add the eggs one at a time.",
  },
];

const Read = ({ run }: { run: Run }) => (
  <Studio
    left={
      <>
        <EspeakNote run={run} />
        <TextPanel run={run} description="English text to read aloud." rows={10} examples={EXAMPLES} />
        <OneVoice name="Lessac (US English)">en_US-lessac-medium, 22.05 kHz mono</OneVoice>
        <LongText run={run} />
      </>
    }
    right={
      <>
        <Panel title="Delivery">
          <OptionSlider run={run} name="speed" label="Speed" min={0.5} max={2} hint="Larger is faster." />
        </Panel>
        <Panel title="Expression" description="How much the sound and the timing may vary.">
          <Presets
            run={run}
            presets={[
              { label: "Steady", values: { variation: "0.3", duration_variation: "0.4" } },
              { label: "Natural", values: { variation: undefined, duration_variation: undefined } },
              { label: "Lively", values: { variation: "0.9", duration_variation: "1.2" } },
            ]}
          />
          <OptionSlider run={run} name="variation" label="Tone variation" min={0} max={1} step={0.001} />
          <OptionSlider run={run} name="duration_variation" label="Timing variation" min={0} max={2} />
          <SeedField run={run} />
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
  title: "Piper TTS",
  tagline: "A tiny, fast English voice for reading text aloud, with control over pace and variation.",
  group: "preset",
  sample: "Piper is a small and fast voice that reads text aloud on an ordinary computer.",
  views: [{ id: "read", label: "Read aloud", View: Read }],
};

export default ui;
