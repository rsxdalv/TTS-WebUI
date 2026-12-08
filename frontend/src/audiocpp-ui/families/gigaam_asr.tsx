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
      </>
    }
    extra={
      <About
        points={[
          "Made mainly for Russian; also Kazakh, Kyrgyz, Uzbek and English.",
          "A small download for what it covers (about 0.4 GB). It works on whole recordings, not live.",
          "Tested only with an English clip, which came out as Russian letters: its accuracy is untested.",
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
