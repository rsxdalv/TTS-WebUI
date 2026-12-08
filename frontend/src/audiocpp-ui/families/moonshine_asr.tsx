// Moonshine Streaming: a very small English speech-to-text model. Plain text only, no word times.
import React from "react";
import { About, Chunking, TranscribeStudio } from "../shared/stt";
import type { Run } from "../useRun";
import type { FamilyUi } from "../types";

const Transcribe = ({ run }: { run: Run }) => (
  <TranscribeStudio
    run={run}
    inputTitle="English speech"
    inputHint="A short dictation or voice note, as a file or from the microphone. It is sent as 16 kHz mono and not saved."
    settings={<Chunking run={run} />}
    note="English text only: this model gives no word times, so there are no subtitles to download."
    extra={
      <About
        points={[
          "English only; there is no language to pick.",
          "Tiny (57 MB), so a good first model to check that speech to text works on your computer.",
          "Expect more mistakes than from the larger models, mostly with names, accents and noise.",
          "Here the whole recording is transcribed in one run; the words do not appear while you speak.",
          "For long recordings, cutting by voice detection (vad) may fail: the app does not install the detector.",
          "Upstream status: experimental. It has not been run in this app yet.",
        ]}
      />
    }
  />
);

const ui: FamilyUi = {
  title: "Moonshine",
  tagline: "Tiny English transcription for dictation and voice notes. 57 MB.",
  group: "stt",
  views: [{ id: "transcribe", label: "Transcribe", View: Transcribe }],
};

export default ui;
