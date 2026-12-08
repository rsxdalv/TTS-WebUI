// Higgs Audio v3 STT: English speech to text, text only, with an optional thinking step before the answer.
import React from "react";
import { OptionAuto, OptionToggle, Panel, useClaim } from "../kit";
import { About, Chunking, TranscribeStudio } from "../shared/stt";
import type { Run } from "../useRun";
import type { FamilyUi } from "../types";

const Transcribe = ({ run }: { run: Run }) => {
  // The model is English only: its language option is just a label, so it is not shown.
  useClaim("language");
  return (
    <TranscribeStudio
      run={run}
      inputHint="English speech, from a file or the microphone. It is sent as 16 kHz mono and not saved."
      note="Text only: this model gives no word times or speaker names."
      settings={
        <>
          <Panel title="How it listens">
            <OptionToggle
              run={run}
              name="enable_thinking"
              label="Think before answering"
              hint="Lets the model reason before it writes the transcript. Turning it off should be faster."
            />
            <OptionAuto run={run} name="max_tokens" label="Longest answer (tokens)" />
          </Panel>
          <Chunking run={run} />
        </>
      }
      extra={
        <About
          points={[
            "English only. There is no translation and no subtitles, since it returns no times.",
            "A 3 GB download.",
            "Cutting by voice detection (vad) needs a file the app may not ship; leave the cut on auto if it fails.",
            "It has not been run in this app yet.",
          ]}
        />
      }
    />
  );
};

const ui: FamilyUi = {
  title: "Higgs Audio STT",
  tagline: "English transcription with an optional thinking step. Text only, 3 GB.",
  group: "stt",
  views: [{ id: "transcribe", label: "Transcribe", View: Transcribe }],
};

export default ui;
