// Parakeet-TDT 0.6B v3: speech to text in 25 European languages, detected by itself, with word times.
import React from "react";
import { Panel } from "../kit";
import { About, Chunking, Timestamps, TranscribeStudio } from "../shared/stt";
import type { Run } from "../useRun";
import type { FamilyUi } from "../types";

const Transcribe = ({ run }: { run: Run }) => (
  <TranscribeStudio
    run={run}
    settings={
      <>
        <Panel title="Output" description="The language is detected; there is nothing to pick.">
          <Timestamps run={run} />
        </Panel>
        <Chunking run={run} />
      </>
    }
    extra={
      <About
        points={[
          "25 European languages, with punctuation and capitals.",
          "Good first choice for meetings, interviews and subtitles.",
          "Upstream status: community. Smoke-tested only: one short English clip on a Linux CPU.",
        ]}
      />
    }
  />
);

const ui: FamilyUi = {
  title: "Parakeet-TDT",
  tagline: "Fast transcription of 25 European languages with word times. 0.9 GB.",
  group: "stt",
  views: [{ id: "transcribe", label: "Transcribe", View: Transcribe }],
};

export default ui;
