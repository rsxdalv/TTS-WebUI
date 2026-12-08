// Hviske v6: speech to text for Danish only, with switches for punctuation and capitals. Not for commercial use.
import React from "react";
import { OptionAuto, OptionToggle, Panel } from "../kit";
import { About, Chunking, TranscribeStudio } from "../shared/stt";
import type { Run } from "../useRun";
import type { FamilyUi } from "../types";

const Transcribe = ({ run }: { run: Run }) => (
  <TranscribeStudio
    run={run}
    inputHint="Danish speech: a file or a microphone recording. It is sent as 16 kHz mono and not saved."
    note="Plain text only: this model gives no word times, so there are no subtitle downloads."
    settings={
      <>
        <Panel title="Written form">
          <OptionToggle run={run} name="punc" label="Punctuation" />
          <OptionToggle run={run} name="cased" label="Capital letters" />
        </Panel>
        <Panel title="Search" description="More beams may read better and take longer.">
          <OptionAuto run={run} name="num_beams" label="Beams" />
          <OptionAuto run={run} name="length_penalty" label="Length penalty" />
        </Panel>
        <Chunking run={run} />
      </>
    }
    extra={
      <About
        points={[
          "Danish only. There is no language setting and no translation.",
          "The licence does not allow commercial use.",
          "About a 2.7 GB download.",
          "Smoke-tested only: one short English clip on a Linux CPU.",
        ]}
      />
    }
  />
);

const ui: FamilyUi = {
  title: "Hviske v6",
  tagline: "Danish transcription, with punctuation and capitals you can switch. Non-commercial. 2.7 GB.",
  group: "stt",
  views: [{ id: "transcribe", label: "Transcribe", View: Transcribe }],
};

export default ui;
