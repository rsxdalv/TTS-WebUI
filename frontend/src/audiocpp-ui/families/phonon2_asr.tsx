// Phonon-2: English speech to text with names-and-terms biasing. Word times always come with the transcript.
import React from "react";
import { OptionSelect, Panel, useClaim } from "../kit";
import { About, Hotwords, TranscribeStudio } from "../shared/stt";
import type { Run } from "../useRun";
import type { FamilyUi } from "../types";

const Transcribe = ({ run }: { run: Run }) => {
  // Word times are returned whatever the switch says, and the piece length only matters to "vad", which is not offered.
  useClaim("return_timestamps", "audio_chunk_duration_sec");
  return (
    <TranscribeStudio
      run={run}
      inputHint="English speech, from a file or the microphone. It is sent as 16 kHz mono and not saved."
      note="Word times, the Timed and Words tabs and subtitle downloads come with every run."
      settings={
        <>
          <Panel title="Names and terms" description="Words the model should expect: people, products, jargon. Up to 25.">
            <Hotwords run={run} hint="Separated by commas, for example: Phonon, Parakeet, Kubernetes" />
          </Panel>
          <Panel title="Long recordings">
            <OptionSelect
              run={run}
              name="audio_chunk_mode"
              label="Cut into pieces"
              choices={[
                { value: "fixed", label: "fixed: overlapping pieces" },
                { value: "none", label: "none: the whole file at once" },
              ]}
              hint="Pick fixed if a long recording fails or runs out of memory."
            />
          </Panel>
        </>
      }
      extra={
        <About
          points={[
            "English only.",
            "Can favour your own names and terms, which most transcription models cannot.",
            "About 1.1 GB. Upstream status: community. Smoke-tested only: one short English clip on a Linux CPU.",
          ]}
        />
      }
    />
  );
};

const ui: FamilyUi = {
  title: "Phonon-2",
  tagline: "English transcription with word times that can learn your names and terms. 1.1 GB.",
  group: "stt",
  views: [{ id: "transcribe", label: "Transcribe", View: Transcribe }],
};

export default ui;
