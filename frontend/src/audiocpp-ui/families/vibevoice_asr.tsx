// VibeVoice ASR: long recordings with who said what and when; takes names and context to listen for.
import React from "react";
import { LanguagePicker, OptionText, Panel, SeedField } from "../kit";
import { About, Chunking, TranscribeStudio } from "../shared/stt";
import type { Run } from "../useRun";
import type { FamilyUi } from "../types";

const Transcribe = ({ run }: { run: Run }) => (
  <TranscribeStudio
    run={run}
    inputTitle="Meeting, interview or podcast"
    note="Speakers and times show in the Timed tab."
    settings={
      <>
        <Panel title="What to listen for" description="Optional. It helps with spellings the model could not guess.">
          <OptionText
            run={run}
            name="context"
            label="Names, terms and what it is about"
            rows={3}
            placeholder="A planning call between Anna and Priit about the Kubernetes migration."
          />
          <LanguagePicker run={run} label="Spoken language (a hint, can be left out)" />
        </Panel>
        <Chunking run={run} />
        <SeedField run={run} />
      </>
    }
    extra={
      <About
        points={[
          "Writes who spoke and when, so it suits conversations with several people. Speakers are numbered, not named.",
          "A large model: 9.4 GB to download. Expect it to need much memory and to be slow without a GPU.",
          "Very long recordings are cut into pieces of up to 20 minutes; speaker numbers may not carry across pieces.",
          "This app sends at most 25 minutes at a time.",
          "Smoke-tested only: one short English clip on a Linux CPU.",
        ]}
      />
    }
  />
);

const ui: FamilyUi = {
  title: "VibeVoice ASR",
  tagline: "Who said what and when, in many languages, with names and context you give it. 9.4 GB.",
  group: "stt",
  views: [{ id: "transcribe", label: "Transcribe", View: Transcribe }],
};

export default ui;
