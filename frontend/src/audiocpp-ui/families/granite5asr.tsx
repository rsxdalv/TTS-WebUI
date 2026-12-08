// Granite Speech 5.0 470M TurboCTC: a small speech-to-text model for seven languages, with word times.
import React from "react";
import { LanguagePicker, Panel } from "../kit";
import { About, Chunking, TranscribeStudio } from "../shared/stt";
import type { Run } from "../useRun";
import type { FamilyUi } from "../types";

const Transcribe = ({ run }: { run: Run }) => (
  <TranscribeStudio
    run={run}
    note="Word times come with the transcript; there are no speaker labels and no translation."
    settings={
      <>
        <Panel title="Spoken language" description="Pick the language of the recording. Left alone, it is English.">
          <LanguagePicker run={run} />
        </Panel>
        <Chunking run={run} />
      </>
    }
    extra={
      <About
        points={[
          "English, French, German, Spanish, Portuguese, Italian and Japanese.",
          "The language is not detected: choose it for anything but English.",
          "Small enough for quick drafts and subtitles.",
          "Cutting long recordings by voice detection needs a file the app does not install; fixed pieces are used then.",
          "Smoke-tested only: one short English clip on a Linux CPU.",
        ]}
      />
    }
  />
);

const ui: FamilyUi = {
  title: "Granite Speech 5.0 TurboCTC",
  tagline: "Small, quick transcription of seven languages with word times. 0.5 GB.",
  group: "stt",
  views: [{ id: "transcribe", label: "Transcribe", View: Transcribe }],
};

export default ui;
