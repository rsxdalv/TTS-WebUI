// Kitten TTS 2: prepared voices, or a clone from a clip and its transcript.
import React from "react";
import { Button } from "../../components/ui/button";
import {
  GenerateBar,
  MoreOptions,
  OptionSlider,
  OutputPanel,
  Panel,
  Presets,
  ReferencePanel,
  SeedField,
  Studio,
  Takes,
  TextPanel,
  VoicePicker,
} from "../kit";
import { Hide, LongText, Note } from "../shared/preset";
import type { Run } from "../useRun";
import type { FamilyUi } from "../types";

/** The voices named after a language speak it; the others are the English voices. */
const LANGUAGES = [
  "Arabic",
  "Chinese",
  "French",
  "German",
  "Hindi",
  "Italian",
  "Portuguese",
  "Russian",
  "Spanish",
];

const describe = (id: string) => ({ label: id, group: LANGUAGES.includes(id) ? "Other languages" : "English" });

const EXAMPLES = [
  { label: "English", text: "Please close the window before you leave. The books beside the desk must stay dry." },
  { label: "German", text: "Guten Morgen. Dies ist ein Test der deutschen Sprachausgabe." },
  { label: "French", text: "Bonjour. Le train de neuf heures arrivera avec quelques minutes de retard." },
  { label: "Spanish", text: "Buenos días. La biblioteca abre a las diez y cierra a las ocho de la tarde." },
];

const Sampling = ({ run }: { run: Run }) => (
  <Panel title="Delivery" description="Stable is the default. Expressive samples more freely.">
    <Hide names={["preset"]} />
    <Presets
      run={run}
      presets={[
        { label: "Stable", values: { preset: undefined, temperature: undefined, top_p: undefined } },
        { label: "Expressive", values: { preset: "expressive", temperature: undefined, top_p: undefined } },
      ]}
    />
    <OptionSlider run={run} name="temperature" label="Temperature" min={0} max={1.5} hint="0 is greedy decoding." />
    <OptionSlider run={run} name="top_p" label="Top p" min={0.05} max={1} step={0.01} />
    <OptionSlider run={run} name="top_k" label="Top k" min={0} max={200} step={1} />
    <OptionSlider run={run} name="min_p" label="Min p" min={0} max={1} step={0.01} />
    <OptionSlider run={run} name="repetition_penalty" label="Repetition penalty" min={1} max={2} step={0.01} />
    <SeedField run={run} />
  </Panel>
);

const TextHelp = () => (
  <Note>
    Write numbers, dates and abbreviations as spoken words. There is no language switch: the voice (or the reference
    clip) sets the accent. Expression tags in the text reach the model as written, but audio.cpp does not list which
    ones it knows.
  </Note>
);

const Output = ({ run, label }: { run: Run; label?: string }) => (
  <>
    <Sampling run={run} />
    <LongText run={run} />
    <MoreOptions run={run} />
    <GenerateBar run={run} label={label} />
    <OutputPanel run={run} />
  </>
);

const Speak = ({ run }: { run: Run }) => {
  // A clip chosen in the Clone view would replace the preset voice, so it has to go first.
  const guarded: Run = run.reference
    ? { ...run, blockers: [...run.blockers, "remove the reference clip, or switch to Clone"] }
    : run;
  return (
    <Studio
      left={
        <>
          <TextPanel run={run} description="What the voice should say." rows={7} examples={EXAMPLES} />
          <TextHelp />
          {run.reference && (
            <Panel title="A reference clip is loaded" description="It would be used instead of the voice below.">
              <Button variant="outline" size="sm" className="self-start" onClick={() => run.setReference(null)}>
                Remove {run.reference.name}
              </Button>
            </Panel>
          )}
          <VoicePicker run={run} describe={describe} description="Pick a language voice for that language's text." />
        </>
      }
      right={<Output run={guarded} />}
      below={<Takes run={run} />}
    />
  );
};

const Clone = ({ run }: { run: Run }) => {
  // Kitten TTS 2 cannot clone without the clip's transcript, whatever the spec's "optional" says.
  const extra: string[] = [];
  if (!run.reference) extra.push("choose a reference clip");
  else if (run.model.reference_text !== "required" && !run.refText.trim())
    extra.push("write what the reference clip says");
  const strict: Run = {
    ...run,
    model: { ...run.model, reference_text: "required" },
    blockers: [...run.blockers, ...extra],
  };
  return (
    <Studio
      left={
        <>
          <ReferencePanel
            run={strict}
            hint="1 to 30 seconds of clean speech (about 6 to 10 works well), with its exact words. The clip is not saved."
          />
          <TextPanel run={run} description="The new words to say in that voice." rows={6} examples={EXAMPLES} />
          <TextHelp />
          <Hide names={["voice_id"]} />
        </>
      }
      right={<Output run={strict} label="Clone and generate" />}
      below={<Takes run={run} />}
    />
  );
};

const ui: FamilyUi = {
  title: "Kitten TTS 2",
  tagline: "Multilingual speech with 47 prepared voices, or your own voice cloned from a short clip.",
  group: "preset",
  sample:
    "Kitten TTS 2 reads this in a prepared voice. Switch to Clone to have it said in a voice from your own recording.",
  views: [
    { id: "speak", label: "Preset voices", hint: "Pick one of the voices that ship with the model.", View: Speak },
    { id: "clone", label: "Clone a voice", hint: "Give a clip of a voice and the words spoken in it.", View: Clone },
  ],
};

export default ui;
