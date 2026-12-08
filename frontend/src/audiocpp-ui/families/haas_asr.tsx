// Haas-ja v1.0: Japanese speech to text on the Parakeet design, with word times.
import React from "react";
import { OptionAuto, OptionToggle, Panel } from "../kit";
import { About, Chunking, Timestamps, TranscribeStudio } from "../shared/stt";
import type { Run } from "../useRun";
import type { FamilyUi } from "../types";

const Transcribe = ({ run }: { run: Run }) => (
  <TranscribeStudio
    run={run}
    inputHint="Japanese speech, from a file or the microphone. It is sent as 16 kHz mono and not saved."
    note="Japanese only. Turn on word times to get timed lines and subtitles."
    settings={
      <>
        <Panel title="Output" description="Japanese only; there is no language to pick.">
          <Timestamps run={run} />
          <OptionToggle run={run} name="keep_language_tags" label="Keep language tags" />
          <OptionAuto run={run} name="max_tokens" label="Longest answer (tokens)" />
        </Panel>
        <Chunking run={run} />
      </>
    }
    extra={
      <About
        points={[
          "Made for Japanese. Other languages will come out wrong.",
          "For a long recording, set Long recordings to cut it into pieces: by default it may be read in one go and run out of memory.",
          "Upstream status: community. Tested only with an English clip: its Japanese accuracy is untested.",
        ]}
      />
    }
  />
);

const ui: FamilyUi = {
  title: "Haas Japanese",
  tagline: "Japanese transcription with word times. 0.8 GB.",
  group: "stt",
  views: [{ id: "transcribe", label: "Transcribe", View: Transcribe }],
};

export default ui;
