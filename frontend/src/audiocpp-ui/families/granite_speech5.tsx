// Granite Speech 5.0 2B: speech to text in six languages, or straight into a translation.
import React from "react";
import { OptionAuto, OptionSelect, Panel } from "../kit";
import { About, Chunking, TranscribeStudio } from "../shared/stt";
import type { Run } from "../useRun";
import type { FamilyUi } from "../types";

const SPOKEN = [
  { value: "en", label: "English" },
  { value: "fr", label: "French" },
  { value: "de", label: "German" },
  { value: "es", label: "Spanish" },
  { value: "pt", label: "Portuguese" },
  { value: "ja", label: "Japanese" },
];

const TARGETS = [...SPOKEN, { value: "it", label: "Italian" }, { value: "zh", label: "Chinese" }];

const Transcribe = ({ run }: { run: Run }) => (
  <TranscribeStudio
    run={run}
    note="Plain text only: no word times and no speaker labels."
    settings={
      <>
        <Panel title="Language" description="Leave the spoken language on default to let the model work it out.">
          <div className="grid gap-4 sm:grid-cols-2">
            <OptionSelect run={run} name="language" label="Spoken" choices={SPOKEN} />
            <OptionSelect
              run={run}
              name="target_language"
              label="Translate into"
              hint="Default writes down what was said."
              choices={TARGETS}
            />
          </div>
          <OptionAuto run={run} name="max_tokens" label="Most tokens to write" />
        </Panel>
        <Chunking run={run} />
      </>
    }
    extra={
      <About
        points={[
          "Hears English, French, German, Spanish, Portuguese and Japanese; translates into those, Italian or Chinese.",
          "audio.cpp's keyword list (names to listen for) cannot be sent from this app yet.",
          "A 3 GB download. audio.cpp marks it as meant for the CPU.",
          "Upstream status: community. Smoke-tested only: one short English clip on a Linux CPU.",
        ]}
      />
    }
  />
);

const ui: FamilyUi = {
  title: "Granite Speech 5",
  tagline: "Transcribes six languages and can translate as it goes. 3 GB.",
  group: "stt",
  views: [{ id: "transcribe", label: "Transcribe", View: Transcribe }],
};

export default ui;
