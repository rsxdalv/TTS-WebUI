// CrisperWhisper 2.0: Whisper-based speech to text that keeps every "um" or writes the clean sentence, with word times.
import React from "react";
import { LanguagePicker, OptionSelect, Panel } from "../kit";
import { About, Chunking, Timestamps, TranscribeStudio } from "../shared/stt";
import type { Run } from "../useRun";
import type { FamilyUi } from "../types";

const Transcribe = ({ run }: { run: Run }) => (
  <TranscribeStudio
    run={run}
    settings={
      <>
        <Panel title="What to write">
          <LanguagePicker run={run} label="Spoken language" />
          {/* The model's third mode, verbatimize, needs a transcript to rewrite, which this page does not send. */}
          <OptionSelect
            run={run}
            name="transcription_mode"
            label="Style"
            choices={[
              { value: "verbatim", label: "Verbatim: fillers, repeats and false starts kept" },
              { value: "intended", label: "Clean: what the speaker meant to say" },
            ]}
            hint="Verbatim is the default."
          />
          <Timestamps run={run} />
        </Panel>
        <Chunking run={run} />
      </>
    }
    extra={
      <About
        points={[
          "Verbatim suits research, clinical and legal notes; clean suits subtitles and meeting notes.",
          "The language is not detected: English unless you pick another.",
          "The model works in 30-second windows; longer recordings are cut with an overlap.",
          "Licence: not for commercial use.",
          "Smoke-tested only: one short English clip on a Linux CPU.",
        ]}
      />
    }
  />
);

const ui: FamilyUi = {
  title: "CrisperWhisper",
  tagline: "Verbatim or cleaned-up transcripts with word times, based on Whisper. Non-commercial, 1.6 GB.",
  group: "stt",
  views: [{ id: "transcribe", label: "Transcribe", View: Transcribe }],
};

export default ui;
