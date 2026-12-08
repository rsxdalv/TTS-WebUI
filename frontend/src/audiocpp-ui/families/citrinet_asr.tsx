// Citrinet ASR: a very small English transcriber. No request options, plain text out.
import React from "react";
import { About, TranscribeStudio } from "../shared/stt";
import type { Run } from "../useRun";
import type { FamilyUi } from "../types";

const Transcribe = ({ run }: { run: Run }) => (
  <TranscribeStudio
    run={run}
    inputTitle="English speech"
    inputHint="A file or a microphone recording in English. It is sent as 16 kHz mono and not saved."
    note="Plain text only: no word times, subtitles or speaker names. There is nothing to set."
    extra={
      <About
        points={[
          "English only. Other languages are not recognised, and there is no language to pick.",
          "The smallest speech-to-text model here (38 MB): useful for a quick draft, dictation or a first check that transcription works.",
          "For word times, punctuation you can rely on or other languages, pick a larger model such as Parakeet-TDT.",
          "Upstream status: supported. Smoke-tested only: one short English clip on a Linux CPU.",
        ]}
      />
    }
  />
);

const ui: FamilyUi = {
  title: "Citrinet",
  tagline: "Tiny English transcription, plain text out. 38 MB.",
  group: "stt",
  views: [{ id: "transcribe", label: "Transcribe", View: Transcribe }],
};

export default ui;
