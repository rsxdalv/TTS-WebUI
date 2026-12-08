// Confucius4-R2T2: speech to text in 30 languages, with a language hint or automatic detection.
import React from "react";
import { LanguagePicker, OptionAuto, Panel } from "../kit";
import { About, TranscribeStudio } from "../shared/stt";
import type { Run } from "../useRun";
import type { FamilyUi } from "../types";

const Transcribe = ({ run }: { run: Run }) => (
  <TranscribeStudio
    run={run}
    note="Text only: this model gives no word times, speakers or subtitle files."
    settings={
      <Panel title="Language" description="Leave it on the default to have it detected; pick one if detection gets it wrong.">
        <LanguagePicker run={run} label="Spoken language" />
        <OptionAuto
          run={run}
          name="max_tokens"
          label="Longest answer (tokens)"
          hint="Raise it if the transcript of a long recording stops early."
        />
      </Panel>
    }
    extra={
      <About
        points={[
          "30 languages, among them Chinese, Cantonese and English. 2.3 GB.",
          "The files come from a third-party repository, and commercial use has conditions: check the licence above.",
          "The model can take names and context as a hint, but this page does not send any yet.",
          "Upstream status: community. Smoke-tested only: one short English clip on a Linux CPU.",
        ]}
      />
    }
  />
);

const ui: FamilyUi = {
  title: "Confucius4-R2T2",
  tagline: "Transcription in 30 languages, detected or picked. 2.3 GB.",
  group: "stt",
  views: [{ id: "transcribe", label: "Transcribe", View: Transcribe }],
};

export default ui;
