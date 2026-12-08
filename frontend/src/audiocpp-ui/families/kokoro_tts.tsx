// The reference studio: how a families/<family>.tsx file is put together.
import React from "react";
import {
  GenerateBar,
  LanguagePicker,
  MoreOptions,
  OptionSlider,
  OutputPanel,
  Panel,
  Presets,
  SeedField,
  Studio,
  Takes,
  TextPanel,
  VoicePicker,
} from "../kit";
import type { Run } from "../useRun";
import type { FamilyUi } from "../types";

/** The first letter of a Kokoro voice id is its language, the second the speaker's gender. */
const LANGUAGE: Record<string, string> = {
  a: "American English",
  b: "British English",
  e: "Spanish",
  f: "French",
  h: "Hindi",
  i: "Italian",
  j: "Japanese",
  p: "Brazilian Portuguese",
  z: "Mandarin Chinese",
};

const describe = (id: string) => {
  const name = id.slice(3).replace(/^./, (c) => c.toUpperCase());
  return { label: `${name} ${id[1] === "f" ? "♀" : "♂"}`, group: LANGUAGE[id[0]] };
};

const Speak = ({ run }: { run: Run }) => (
  <Studio
    left={
      <>
        <TextPanel run={run} description="What Kokoro should say. The voice decides the language." rows={8} />
        <VoicePicker run={run} describe={describe} />
      </>
    }
    right={
      <>
        {["speed", "language", "seed"].some((n) => run.option(n)) && (
          <Panel title="Delivery">
            <Presets
              run={run}
              presets={[
                { label: "Slow", values: { speed: "0.8" } },
                { label: "Normal", values: { speed: undefined } },
                { label: "Brisk", values: { speed: "1.25" } },
              ]}
            />
            <OptionSlider run={run} name="speed" label="Speed" min={0.25} max={4} />
            <LanguagePicker run={run} />
            <SeedField run={run} />
          </Panel>
        )}
        <MoreOptions run={run} />
        <GenerateBar run={run} />
        <OutputPanel run={run} />
      </>
    }
    below={<Takes run={run} />}
  />
);

const ui: FamilyUi = {
  title: "Kokoro 82M",
  tagline: "Small and fast speech with dozens of built-in voices in nine languages.",
  group: "preset",
  sample:
    "Kokoro is an open-weight TTS model with 82 million parameters. Despite its small size, it sounds close to much larger models and is far faster.",
  views: [{ id: "speak", label: "Speak", View: Speak }],
};

export default ui;
