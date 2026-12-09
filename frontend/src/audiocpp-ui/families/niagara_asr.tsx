// Niagara ASR 19M: a small English-only batch model. Its two options change nothing, so the page shows none.
import React from "react";
import { About, TranscribeStudio } from "../shared/stt";
import type { Run } from "../useRun";
import type { FamilyUi } from "../types";

const Transcribe = ({ run }: { run: Run }) => (
  <TranscribeStudio
    run={run}
    inputHint="English speech, as a file or a microphone recording. It is sent as 16 kHz mono and not saved."
    note="English text only. No word times, speakers or subtitle downloads."
    more={false}
    extra={
      <About
        points={[
          "English only. Speech in another language is not transcribed as that language.",
          "The recording is processed whole, not cut into pieces: if a long one fails, trim it and send it in parts.",
          "There is nothing to set: the language is fixed and the model has no other controls.",
          "Licence: Applied Brain Research Open License v1.1; commercial use is conditional.",
          "Upstream status: supported. Smoke-tested only: one short English clip on a Linux CPU.",
        ]}
      />
    }
  />
);

const ui: FamilyUi = {
  title: "Niagara ASR",
  tagline: "Small English-only transcription, plain text. 243 MB.",
  group: "stt",
  views: [{ id: "transcribe", label: "Transcribe", View: Transcribe }],
};

export default ui;
