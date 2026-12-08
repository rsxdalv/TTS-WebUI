// Inflect Micro v2: a small English VITS model with one fixed voice, so the page is about pace and variation.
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

const Speak = ({ run }: { run: Run }) => (
  <Studio
    left={
      <>
        <EspeakNote run={run} />
        <TextPanel
          run={run}
          description="English only."
          rows={8}
          examples={[
            {
              label: "Announcement",
              text: "Good evening. The library closes in fifteen minutes, so please bring your books to the front desk.",
            },
            {
              label: "Narration",
              text: "The old road followed the river for several miles before it turned north toward the hills.",
            },
            { label: "Short reply", text: "Sure, I can do that for you right away." },
          ]}
        />
        <OneVoice name="Inflect (English)">No speaker, language or cloning controls.</OneVoice>
      </>
    }
    right={
      <>
        <Panel title="Delivery">
          <Presets
            run={run}
            presets={[
              { label: "Steady", title: "Less variation, normal speed", values: { speed: undefined, variation: "0.3" } },
              { label: "Normal", values: { speed: undefined, variation: undefined } },
              { label: "Lively", title: "More variation", values: { speed: undefined, variation: "0.85" } },
              { label: "Brisk", values: { speed: "1.25", variation: undefined } },
            ]}
          />
          <OptionSlider run={run} name="speed" label="Speed" />
          <OptionSlider
            run={run}
            name="variation"
            label="Variation"
            step={0.01}
            hint="How much the delivery differs from seed to seed."
          />
          <SeedField run={run} />
        </Panel>
        <LongText run={run} />
        <MoreOptions run={run} />
        <GenerateBar run={run} />
        <OutputPanel run={run} />
        <Note>The model refuses a chunk that would come out too long; lower the characters per chunk if that happens.</Note>
      </>
    }
    below={<Takes run={run} />}
  />
);

const ui: FamilyUi = {
  title: "Inflect Micro v2",
  tagline: "A very small, fast English model with one voice and control over speed and variation.",
  group: "preset",
  sample: "Inflect is a compact English speech model. It is small enough to run quickly on an ordinary computer.",
  views: [{ id: "speak", label: "Speak", View: Speak }],
};

export default ui;
