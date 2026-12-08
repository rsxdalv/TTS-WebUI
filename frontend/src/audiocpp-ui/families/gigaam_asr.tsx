// GigaAM v3 (CTC): speech to text for Russian, Kazakh, Kyrgyz, Uzbek and English, with word times.
import React from "react";
import { Panel } from "../kit";
import { About, Chunking, Timestamps, TranscribeStudio } from "../shared/stt";
import type { Run } from "../useRun";
import type { FamilyUi } from "../types";

const Transcribe = ({ run }: { run: Run }) => (
  <TranscribeStudio
    run={run}
    note="Word times are off unless you switch them on."
    settings={
      <>
        <Panel title="Output" description="The model takes no language setting: just give it the recording.">
          <Timestamps run={run} />
        </Panel>
        <Chunking run={run} />
        <p className="text-xs text-muted-foreground">
          Leave out the "vad" way of cutting: it needs a voice detector file that this app does not install.
        </p>
      </>
    }
    extra={
      <About
        points={[
          "Made mainly for Russian; also Kazakh, Kyrgyz, Uzbek and English.",
          "A small download for what it covers (about 0.4 GB). It works on whole recordings, not live.",
          "It has not been run in this app yet.",
        ]}
      />
    }
  />
);

const ui: FamilyUi = {
  title: "GigaAM",
  tagline: "Russian-first transcription, with Kazakh, Kyrgyz, Uzbek and English. 0.4 GB.",
  group: "stt",
  views: [{ id: "transcribe", label: "Transcribe", View: Transcribe }],
};

export default ui;
