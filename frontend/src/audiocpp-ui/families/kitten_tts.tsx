// KittenTTS Mini 0.8: eight English voices, speed and seed. Voices are picked by name (the server's voice field).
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
  VoicePicker,
} from "../kit";
import { EspeakNote, LongText } from "../shared/preset";
import type { Run } from "../useRun";
import type { FamilyUi } from "../types";

/** The package's aliases: each name stands for one of the expr-voice-N-f / -m voices. */
const FEMALE = ["Bella", "Luna", "Rosie", "Kiki"];

const describe = (id: string) => ({
  label: `${id} ${FEMALE.includes(id) ? "♀" : "♂"}`,
  group: FEMALE.includes(id) ? "Female" : "Male",
});

const Delivery = ({ run }: { run: Run }) => (
  <Panel title="Delivery">
    <Presets
      run={run}
      presets={[
        { label: "Slow", values: { speed: "0.8" } },
        { label: "Normal", values: { speed: undefined } },
        { label: "Brisk", values: { speed: "1.2" } },
      ]}
    />
    <OptionSlider run={run} name="speed" label="Speed" min={0.5} max={2} />
    <SeedField run={run} />
  </Panel>
);

const Speak = ({ run }: { run: Run }) => (
  <Studio
    left={
      <>
        <TextPanel
          run={run}
          description="English only."
          rows={6}
          examples={[
            { label: "Greeting", text: "Hi there! It is lovely to meet you. How has your day been so far?" },
            { label: "Announcement", text: "Attention, please. The library will close in fifteen minutes." },
            { label: "Story", text: "The little fox waited until the moon was high, then tiptoed across the quiet garden." },
          ]}
        />
        <VoicePicker run={run} describe={describe} />
      </>
    }
    right={
      <>
        <EspeakNote run={run} />
        <Delivery run={run} />
        <GenerateBar run={run} />
        <OutputPanel run={run} />
        <MoreOptions run={run} />
      </>
    }
    below={<Takes run={run} />}
  />
);

const LongRead = ({ run }: { run: Run }) => (
  <Studio
    left={
      <>
        <TextPanel run={run} title="Manuscript" placeholder="Paste an article or a chapter..." rows={18} />
        <VoicePicker run={run} title="Narrator" describe={describe} />
      </>
    }
    right={
      <>
        <EspeakNote run={run} />
        <LongText run={run} />
        <Delivery run={run} />
        <GenerateBar run={run} label="Narrate" />
        <OutputPanel run={run} label="Narration" />
        <MoreOptions run={run} />
      </>
    }
    below={<Takes run={run} />}
  />
);

const ui: FamilyUi = {
  title: "KittenTTS Mini",
  tagline: "A compact English model with eight named voices that runs comfortably without a GPU.",
  group: "preset",
  sample: "KittenTTS is a small English speech model. It has eight voices and runs well on an ordinary processor.",
  views: [
    { id: "speak", label: "Speak", View: Speak },
    {
      id: "long",
      label: "Long read",
      hint: "For articles and chapters: the text is split into chunks and joined into one file.",
      View: LongRead,
    },
  ],
};

export default ui;
