// Hviske ASR: a Danish-first transcription model. The language is picked, not detected. Non-commercial weights.
import React from "react";
import { LanguagePicker, OptionAuto, OptionToggle, Panel, SeedField } from "../kit";
import { About, Chunking, TranscribeStudio } from "../shared/stt";
import type { Run } from "../useRun";
import type { FamilyUi } from "../types";

const Transcribe = ({ run }: { run: Run }) => (
  <TranscribeStudio
    run={run}
    note="Text only: this model gives no word times, so there are no subtitle downloads."
    settings={
      <>
        <Panel title="Speech" description="The language is not detected. Left at default, Danish is expected.">
          <LanguagePicker run={run} />
          <OptionToggle run={run} name="punc" label="Punctuation and capitals" />
          <OptionAuto run={run} name="num_beams" label="Beams" hint="More than 1 searches harder and is slower." />
        </Panel>
        {run.option("do_sample") && (
          <details className="rounded-lg border bg-card p-4 text-sm">
            <summary className="cursor-pointer font-medium">Sampling (off by default)</summary>
            <div className="mt-3 grid gap-4 sm:grid-cols-2">
              <OptionToggle run={run} name="do_sample" label="Sample" />
              <OptionAuto run={run} name="temperature" label="Temperature" />
              <OptionAuto run={run} name="top_k" label="Top k" />
              <OptionAuto run={run} name="top_p" label="Top p" />
              <SeedField run={run} />
            </div>
          </details>
        )}
        <Chunking run={run} />
      </>
    }
    extra={
      <About
        points={[
          "Built for Danish; it lists 15 languages in all.",
          "The licence does not allow commercial use.",
          "The files are hosted by a third party, not in audio.cpp's own repository.",
          "Smoke-tested only: one short English clip on a Linux CPU.",
        ]}
      />
    }
  />
);

const ui: FamilyUi = {
  title: "Hviske ASR",
  tagline: "Danish-first transcription with punctuation. Non-commercial. 2.3 GB.",
  group: "stt",
  views: [{ id: "transcribe", label: "Transcribe", View: Transcribe }],
};

export default ui;
