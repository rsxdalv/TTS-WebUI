// Sopro V2 Turbo (not Soprano, a different model): zero-shot cloning that always needs a reference clip. Its
// sampling, step and duration options have no defaults in the spec, so they stay unset (the checkpoint's own
// values) until someone moves them.
import React from "react";
import { Chips, LanguagePicker, OptionSlider } from "../kit";
import { CloneStudio, LongTextPanel, OptionPanel, SamplingPanel } from "../shared/clone";
import type { Run } from "../useRun";
import type { FamilyUi } from "../types";

const SENTENCES = [
  { code: "en", label: "English", text: "The ferry leaves at seven, so we should be at the harbour a little early." },
  { code: "pt", label: "Português", text: "O comboio parte às sete, por isso convém chegarmos à estação um pouco mais cedo." },
  { code: "fr", label: "Français", text: "Le train part à sept heures, nous devrions donc arriver à la gare un peu en avance." },
  { code: "de", label: "Deutsch", text: "Der Zug fährt um sieben, wir sollten also etwas früher am Bahnhof sein." },
];

const Clone = ({ run }: { run: Run }) => {
  // The model has no voice of its own, so a run without a clip would only fail.
  const guarded = run.reference ? run : { ...run, blockers: [...run.blockers, "choose a reference voice"] };
  return (
    <CloneStudio
      run={guarded}
      text={{ description: "What the cloned voice should say, in English, European Portuguese, French or German." }}
      referenceHint="Required: 5 to 20 seconds of clean speech. No transcript needed. The clip is not saved."
      generateLabel="Clone and speak"
      extra={
        <div className="flex flex-col gap-1">
          <span className="text-xs text-muted-foreground">Try a sentence (also picks its language)</span>
          <Chips
            items={SENTENCES.map((s) => ({ label: s.label, value: s.code, title: s.text }))}
            active={SENTENCES.find((s) => s.text === run.text)?.code}
            onPick={(code) => {
              run.setText(SENTENCES.find((s) => s.code === code)!.text);
              run.setValue("language", code);
            }}
          />
        </div>
      }
      controls={
        <>
          <OptionPanel
            run={run}
            names={["language", "num_inference_steps", "reference_duration_sec"]}
            title="Voice and quality"
          >
            <LanguagePicker run={run} />
            <OptionSlider
              run={run}
              name="num_inference_steps"
              label="Acoustic steps"
              min={1}
              max={32}
              hint="More steps take longer. Unset uses the checkpoint's value."
            />
            <OptionSlider
              run={run}
              name="reference_duration_sec"
              label="Reference window (s)"
              min={5}
              max={20}
              step={0.5}
              hint="How much of the clip is used; it is cut at a pause near this length."
            />
          </OptionPanel>
          <SamplingPanel run={run} description="Left alone, the checkpoint's own values are used." />
          <OptionPanel
            run={run}
            names={["min_duration_sec", "max_duration_sec"]}
            title="Length per segment"
            description="The minimum must not be above the maximum."
          >
            <OptionSlider run={run} name="min_duration_sec" label="Minimum (s)" min={0} max={10} step={0.5} />
            <OptionSlider run={run} name="max_duration_sec" label="Maximum (s)" min={1} max={60} step={1} />
          </OptionPanel>
          <LongTextPanel run={run} />
        </>
      }
    />
  );
};

const ui: FamilyUi = {
  title: "Sopro V2 Turbo",
  tagline: "A small 120M model that clones a voice from a short clip, in English, Portuguese, French and German.",
  group: "clone",
  sample: SENTENCES[0].text,
  views: [{ id: "clone", label: "Clone", View: Clone }],
};

export default ui;
