// Underdog Bark 3: English speech to text with word times and a list of names and terms to favour.
import React from "react";
import { Panel } from "../kit";
import { About, Chunking, Hotwords, Timestamps, TranscribeStudio } from "../shared/stt";
import type { Run } from "../useRun";
import type { FamilyUi } from "../types";

const Transcribe = ({ run }: { run: Run }) => (
  <TranscribeStudio
    run={run}
    inputHint="English speech, from a file or the microphone. It is sent as 16 kHz mono and not saved."
    note="English only. Turn on Word times for subtitles."
    settings={
      <>
        <Panel title="Names and terms" description="Optional: people, products or jargon that are likely to be said.">
          <Hotwords run={run} />
        </Panel>
        <Panel title="Output">
          <Timestamps run={run} />
        </Panel>
        <Chunking run={run} />
      </>
    }
    extra={
      <About
        points={[
          "English only; there is no language to pick.",
          "It can be told which names and terms to expect.",
          "For a long recording, check that nothing is missing; the settings under Long recordings cut it into pieces.",
          "Upstream status: community. Smoke-tested only: one short English clip on a Linux CPU.",
        ]}
      />
    }
  />
);

const ui: FamilyUi = {
  title: "Underdog Bark 3",
  tagline: "English transcription with word times and favoured names and terms. 1.2 GB.",
  group: "stt",
  views: [{ id: "transcribe", label: "Transcribe", View: Transcribe }],
};

export default ui;
