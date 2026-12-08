// Canary 180M Flash: English, German, Spanish and French speech to text, and translation between them.
import React from "react";
import { OptionSelect, OptionToggle, Panel } from "../kit";
import { About, Chunking, TranscribeStudio } from "../shared/stt";
import type { Run } from "../useRun";
import type { FamilyUi } from "../types";

const LANGUAGES = [
  { value: "en", label: "English" },
  { value: "de", label: "German" },
  { value: "es", label: "Spanish" },
  { value: "fr", label: "French" },
];

const Transcribe = ({ run }: { run: Run }) => (
  <TranscribeStudio
    run={run}
    settings={
      <>
        <Panel title="Language" description="The model does not detect the language: pick what is spoken.">
          <OptionSelect run={run} name="language" label="Spoken language" choices={LANGUAGES} />
          <OptionSelect
            run={run}
            name="target_language"
            label="Write it in"
            choices={LANGUAGES}
            hint="Default: the spoken language. Another one translates."
          />
          <OptionToggle run={run} name="punc" label="Punctuation and capitals" />
        </Panel>
        <Chunking run={run} />
      </>
    }
    note="Text only: this model gives no word times, so there are no subtitle downloads."
    extra={
      <About
        points={[
          "English, German, Spanish and French only. With no choice it assumes English.",
          "Can translate while it transcribes: set a different language under Write it in.",
          "Long recordings are cut into pieces of up to 40 seconds.",
          "Smoke-tested only: one short English clip on a Linux CPU.",
        ]}
      />
    }
  />
);

const ui: FamilyUi = {
  title: "Canary 180M Flash",
  tagline: "Small transcriber and translator for English, German, Spanish and French. 0.7 GB.",
  group: "stt",
  views: [{ id: "transcribe", label: "Transcribe", View: Transcribe }],
};

export default ui;
