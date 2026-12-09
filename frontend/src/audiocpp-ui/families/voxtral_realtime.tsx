// Voxtral Mini 4B Realtime: speech to text in 13 languages. The model can stream; this app sends whole recordings.
import React from "react";
import { OptionAuto, OptionSlider, OptionToggle, Panel, SeedField } from "../kit";
import { About, TranscribeStudio } from "../shared/stt";
import type { Run } from "../useRun";
import type { FamilyUi } from "../types";

const Transcribe = ({ run }: { run: Run }) => (
  <TranscribeStudio
    run={run}
    note="Plain text only: this model gives no word times or speaker names."
    settings={
      <>
        <Panel title="Output" description="There is no language to pick: the model takes none.">
          <OptionAuto run={run} name="max_tokens" label="Longest transcript (tokens)" hint="Raise it if a long recording comes back cut off." />
        </Panel>
        <details className="rounded-lg border bg-card p-4 text-sm">
          <summary className="cursor-pointer font-medium">Decoding</summary>
          <div className="mt-3 flex flex-col gap-4">
            <OptionToggle run={run} name="do_sample" label="Sample words" hint="Off picks the most likely word each time, the usual choice for transcripts." />
            <OptionSlider run={run} name="temperature" label="Temperature" min={0.05} max={1.5} />
            <OptionSlider run={run} name="top_p" label="Top p" min={0} max={1} />
            <OptionAuto run={run} name="top_k" label="Top k" />
            <SeedField run={run} />
          </div>
        </details>
      </>
    }
    extra={
      <About
        points={[
          "13 languages.",
          "Despite the name, nothing here is live: record or upload first, then transcribe.",
          "About 4.9 GB to download, so expect a slow first load and heavy memory use.",
          "Smoke-tested only: one short English clip on a Linux CPU.",
        ]}
      />
    }
  />
);

const ui: FamilyUi = {
  title: "Voxtral Realtime",
  tagline: "A 4B model that writes down speech in 13 languages. Whole recordings, not live. 4.9 GB.",
  group: "stt",
  views: [{ id: "transcribe", label: "Transcribe", View: Transcribe }],
};

export default ui;
