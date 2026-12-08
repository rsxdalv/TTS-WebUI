// Cohere Transcribe: speech to text in 14 languages. The language is picked, not detected; no word times.
import React from "react";
import { LanguagePicker, OptionAuto, OptionToggle, Panel } from "../kit";
import { About, Chunking, TranscribeStudio } from "../shared/stt";
import type { Run } from "../useRun";
import type { FamilyUi } from "../types";

const Transcribe = ({ run }: { run: Run }) => (
  <TranscribeStudio
    run={run}
    note="Plain text only: this model gives no word times, so there are no subtitles."
    settings={
      <>
        <Panel title="Language" description="Pick the spoken language. It is not detected: left alone, English is assumed.">
          <LanguagePicker run={run} label="Spoken language" />
          <OptionToggle run={run} name="punc" label="Punctuation and capitals" />
          <OptionAuto
            run={run}
            name="max_tokens"
            label="Most tokens per piece"
            hint="Raise it if fast speech comes out cut short."
          />
        </Panel>
        <Chunking run={run} />
      </>
    }
    extra={
      <About
        points={[
          "14 languages, one per run.",
          "A long recording is cut into pieces of about 35 seconds.",
          "A large model: 3.9 GB to download.",
          "Smoke-tested only: one short English clip on a Linux CPU.",
        ]}
      />
    }
  />
);

const ui: FamilyUi = {
  title: "Cohere Transcribe",
  tagline: "Transcription in 14 languages with punctuation. 3.9 GB.",
  group: "stt",
  views: [{ id: "transcribe", label: "Transcribe", View: Transcribe }],
};

export default ui;
