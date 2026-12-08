// Llama-OuteTTS 1.0: speech in 23 languages, or one-shot cloning from a clip and the exact words spoken in it.
import React from "react";
import { LanguagePicker, Panel, Presets } from "../kit";
import { CloneStudio, LongTextPanel, OptionPanel, SamplingPanel } from "../shared/clone";
import type { Run } from "../useRun";
import type { FamilyUi } from "../types";

const EXAMPLES = [
  { label: "English", text: "The ferry leaves at a quarter past seven, so there is still time for one more coffee." },
  { label: "Spanish", text: "El tren sale a las siete y cuarto, así que todavía queda tiempo para un café." },
  { label: "French", text: "Le train part à sept heures et quart, il reste donc le temps de prendre un café." },
  { label: "German", text: "Der Zug fährt um Viertel nach sieben, es bleibt also noch Zeit für einen Kaffee." },
  { label: "Japanese", text: "電車は七時十五分に出るので、もう一杯コーヒーを飲む時間があります。" },
];

const Speak = ({ run }: { run: Run }) => {
  // The platform calls the transcript optional, but OuteTTS cannot clone without it.
  const guarded =
    run.reference && !run.refText.trim()
      ? { ...run, blockers: [...run.blockers, "write what the reference clip says"] }
      : run;
  return (
    <CloneStudio
      run={guarded}
      text={{ description: "Plain speech, or in the voice of the clip below.", examples: EXAMPLES }}
      referenceTitle="Voice to clone (optional)"
      referenceHint="About 10 seconds of clean speech, 20 at most. With a clip, its exact words are needed too. The clip is not saved."
      extra={
        <OptionPanel run={run} names={["reference_language"]} title="Language of the clip">
          <LanguagePicker run={run} name="reference_language" label="Transcript language" />
          <span className="text-xs text-muted-foreground">
            Used to line up the transcript with the audio. Set it when the clip is not in English.
          </span>
        </OptionPanel>
      }
      controls={
        <>
          <Panel title="Delivery" description="Cloning and plain speech have their own defaults.">
            <Presets
              run={run}
              presets={[
                { label: "Steady", values: { temperature: "0.2" } },
                { label: "Default", values: { temperature: undefined } },
                { label: "Lively", values: { temperature: "0.7" } },
              ]}
            />
          </Panel>
          <SamplingPanel run={run} />
          <LongTextPanel run={run} />
        </>
      }
    />
  );
};

const ui: FamilyUi = {
  title: "Llama-OuteTTS 1.0",
  tagline:
    "Speech in 23 languages and one-shot voice cloning from a short clip and its transcript. Non-commercial license.",
  group: "clone",
  sample: "OuteTTS can speak this sentence as it is, or in the voice of a short recording you give it.",
  views: [{ id: "speak", label: "Speak", View: Speak }],
};

export default ui;
