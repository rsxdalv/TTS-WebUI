// KugelAudio-0-Open (docs/models/kugelaudio.md): four preset voices, the language is read from the text. Cloning needs a
// package with the acoustic encoder, which the published (preset-only) packages leave out.
import React from "react";
import {
  GenerateBar,
  MoreOptions,
  OptionSlider,
  OptionToggle,
  OutputPanel,
  Panel,
  Presets,
  SeedField,
  Studio,
  Takes,
  TextPanel,
  VoicePicker,
} from "../kit";
import { LengthNote, LongFormPanel } from "../shared/expressive";
import type { Run } from "../useRun";
import type { FamilyUi } from "../types";

const VOICES: Record<string, { label: string; group: string }> = {
  default: { label: "Default ♀", group: "German" },
  clear: { label: "Clear ♀", group: "German" },
  english_female: { label: "Female ♀", group: "British English" },
  english_male: { label: "Male ♂", group: "British English" },
};

const EXAMPLES = [
  {
    label: "Deutsch",
    text: "Guten Morgen! Der nächste Zug nach Hamburg fährt in zehn Minuten von Gleis sieben ab. Bitte halten Sie Ihre Fahrkarte bereit.",
  },
  { label: "English", text: "The next train leaves in ten minutes. Please have your ticket ready when you board." },
  { label: "Français", text: "Le prochain train part dans dix minutes. Merci de préparer votre billet avant de monter à bord." },
  { label: "Polski", text: "Następny pociąg odjeżdża za dziesięć minut. Prosimy przygotować bilety przed wejściem." },
];

const Voices = ({ run }: { run: Run }) => (
  <VoicePicker
    run={run}
    title="Preset voice"
    description="Each preset can speak the other languages, but is most reliable in its own."
    describe={(v) => VOICES[v] ?? {}}
  />
);

const Quality = ({ run }: { run: Run }) => (
  <Panel title="Rendering" description="More diffusion steps take longer.">
    <Presets
      run={run}
      presets={[
        { label: "Draft", values: { num_inference_steps: "10" } },
        { label: "Standard", values: { num_inference_steps: undefined } },
        { label: "Fine", values: { num_inference_steps: "40" } },
      ]}
    />
    <OptionSlider run={run} name="num_inference_steps" label="Diffusion steps" min={1} max={100} step={1} />
    <OptionSlider run={run} name="guidance_scale" label="Guidance" min={1} max={6} step={0.1} hint="1 turns guidance off." />
    <OptionToggle run={run} name="do_sample" label="Sample" hint="Off: the same text reads the same way. Temperature applies when on." />
    <OptionSlider run={run} name="temperature" label="Temperature" min={0} max={2} />
    <SeedField run={run} />
    <span className="text-xs text-muted-foreground">A seed of -1 picks a new one every time.</span>
  </Panel>
);

const CloningNote = () => (
  <div className="rounded-lg border border-dashed p-4 text-xs text-muted-foreground">
    Voice cloning is not available here: the published KugelAudio packages hold the four preset voices only. Cloning
    needs a package converted on your own machine with the acoustic encoder.
  </div>
);

const Speak = ({ run }: { run: Run }) => (
  <Studio
    left={
      <>
        <TextPanel
          run={run}
          description="The language is read from the text; there is nothing to pick."
          rows={7}
          examples={EXAMPLES}
        />
        <Voices run={run} />
        <CloningNote />
      </>
    }
    right={
      <>
        <Quality run={run} />
        <MoreOptions run={run} />
        <GenerateBar run={run} />
        <OutputPanel run={run} />
      </>
    }
    below={<Takes run={run} />}
  />
);

const LongForm = ({ run }: { run: Run }) => (
  <Studio
    left={
      <>
        <TextPanel run={run} title="Script" description="An article or a chapter; it is cut into chunks." rows={16} />
        <LengthNote run={run} />
        <Voices run={run} />
      </>
    }
    right={
      <>
        <LongFormPanel
          run={run}
          description="Each chunk starts afresh with the same voice and the next seed. Max tokens is per chunk."
        />
        <Quality run={run} />
        <MoreOptions run={run} />
        <GenerateBar run={run} label="Read it all" />
        <OutputPanel run={run} />
      </>
    }
    below={<Takes run={run} />}
  />
);

const ui: FamilyUi = {
  title: "KugelAudio 0 Open",
  tagline: "Speech in 23 European languages with four preset German and British voices.",
  group: "expressive",
  sample: EXAMPLES[0].text,
  views: [
    { id: "speak", label: "Speak", View: Speak },
    { id: "long", label: "Long form", View: LongForm },
  ],
};

export default ui;
