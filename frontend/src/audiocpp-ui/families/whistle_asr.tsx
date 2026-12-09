// Whistle ASR: speech to text for short clips (at most 30 seconds) in seven languages.
import React from "react";
import { LanguagePicker, Panel } from "../kit";
import { About, TranscribeStudio } from "../shared/stt";
import type { Run } from "../useRun";
import type { FamilyUi } from "../types";

const Transcribe = ({ run }: { run: Run }) => (
  <TranscribeStudio
    run={run}
    inputTitle="Short clip"
    inputHint="A sentence or two: a voice note, a command, one answer. Trim a longer file before transcribing."
    settings={
      <Panel title="Language" description="Leave it on default to let the model work out the language itself.">
        <LanguagePicker run={run} label="Spoken language" />
      </Panel>
    }
    note="Plain text only: this model gives no word times, so there are no subtitle downloads."
    extra={
      <About
        points={[
          "English, German, French, Spanish, Italian, Dutch and Polish.",
          "At most 30 seconds per run. A longer recording is refused, not cut.",
          "No speaker labels and no word times.",
          "Upstream status: experimental. Smoke-tested only: one short English clip on a Linux CPU.",
        ]}
      />
    }
  />
);

const ui: FamilyUi = {
  title: "Whistle",
  tagline: "Small transcriber for clips up to 30 seconds in seven languages. 0.2 GB.",
  group: "stt",
  views: [{ id: "transcribe", label: "Transcribe", View: Transcribe }],
};

export default ui;
