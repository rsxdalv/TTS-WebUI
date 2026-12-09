// Fun-ASR-Nano: speech to text for Chinese, English and Japanese, with number and date writing as a switch.
import React from "react";
import { OptionSelect, OptionToggle, Panel } from "../kit";
import { About, Chunking, TranscribeStudio } from "../shared/stt";
import type { Run } from "../useRun";
import type { FamilyUi } from "../types";

const LANGUAGES = [
  { value: "auto", label: "Detect" },
  { value: "zh", label: "Chinese (zh)" },
  { value: "en", label: "English (en)" },
  { value: "ja", label: "Japanese (ja)" },
];

const Transcribe = ({ run }: { run: Run }) => (
  <TranscribeStudio
    run={run}
    note="Text only: this model gives no times, so there are no subtitle downloads."
    settings={
      <>
        <Panel title="Language and writing">
          <OptionSelect run={run} name="language" label="Spoken language" choices={LANGUAGES} />
          <OptionToggle
            run={run}
            name="enable_itn"
            label="Write numbers as digits"
            hint="Inverse text normalisation: numbers, dates and the like in written form rather than as spoken words."
          />
        </Panel>
        <Chunking run={run} />
      </>
    }
    extra={
      <About
        points={[
          "Chinese, English and Japanese. Naming the language can help on short or mixed clips.",
          "No word or segment times and no speaker labels.",
          "The download is hosted by the model's maker, not by audio.cpp.",
          "Upstream status: work in progress. Smoke-tested only: one short English clip on a Linux CPU.",
        ]}
      />
    }
  />
);

const ui: FamilyUi = {
  title: "Fun-ASR-Nano",
  tagline: "Transcribes Chinese, English and Japanese. 1 GB; marked work in progress upstream.",
  group: "stt",
  views: [{ id: "transcribe", label: "Transcribe", View: Transcribe }],
};

export default ui;
