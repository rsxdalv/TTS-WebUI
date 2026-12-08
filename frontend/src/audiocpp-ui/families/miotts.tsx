// MioTTS: a clone-only English and Japanese model. Its acoustic decoder is a separate MioCodec model that audio.cpp
// takes as the session option miotts.codec_model_path, which the platform does not pass (see the notice).
import React from "react";
import { OptionSlider, Presets, useClaim } from "../kit";
import { CloneStudio, LongTextPanel, OptionPanel, SamplingPanel } from "../shared/clone";
import type { Run } from "../useRun";
import type { FamilyUi } from "../types";

const examples = [
  {
    label: "English",
    text: "Hello there. This is MioTTS, speaking in the voice of the clip you gave it.",
  },
  {
    label: "Story",
    text: "The lighthouse had been dark for years, until one evening somebody climbed the stairs and lit it again.",
  },
  { label: "日本語", text: "こんにちは。今日はいい天気ですね。少し散歩に行きませんか。" },
];

const Clone = ({ run }: { run: Run }) => {
  // Ranking several takes needs a Qwen3-ASR model, which the platform does not provide.
  useClaim("best_of_n", "best_of_n_enabled", "best_of_n_language");
  const guarded: Run =
    run.takesReference && !run.reference
      ? { ...run, blockers: [...run.blockers, "choose a reference voice"] }
      : run;
  return (
    <CloneStudio
      run={guarded}
      text={{ description: "English or Japanese. The language follows the text.", examples }}
      referenceHint="Required: a short, clean clip of the voice to copy. No transcript is needed, and the clip is not saved."
      generateLabel="Clone and speak"
      controls={
        <>
          <div className="rounded-md border border-amber-300 p-3 text-sm text-amber-700">
            This may not run yet: MioTTS also needs the MioCodec model, and the app does not hand it to the audio.cpp
            server.
          </div>
          <OptionPanel
            run={run}
            names={["temperature", "max_tokens"]}
            title="Delivery"
            description="Left alone, the model's own settings are used."
          >
            <Presets
              run={run}
              presets={[
                { label: "Steady", values: { temperature: "0.6" } },
                { label: "Default", values: { temperature: undefined } },
                { label: "Lively", values: { temperature: "1" } },
              ]}
            />
            <OptionSlider
              run={run}
              name="max_tokens"
              label="Length limit per chunk"
              min={50}
              max={1500}
              step={10}
              hint="In tokens: the default 700 is about 28 seconds."
            />
          </OptionPanel>
          <SamplingPanel
            run={run}
            ranges={{ top_p: { min: 0, max: 1 }, repetition_penalty: { max: 1.5, step: 0.01 } }}
          />
          <OptionPanel run={run} names={["presence_penalty", "frequency_penalty"]} title="Repetition">
            <OptionSlider run={run} name="presence_penalty" label="Presence penalty" min={0} max={1} />
            <OptionSlider run={run} name="frequency_penalty" label="Frequency penalty" min={0} max={1} />
          </OptionPanel>
          <LongTextPanel run={run} maxChunk={400} />
        </>
      }
    />
  );
};

const ui: FamilyUi = {
  title: "MioTTS",
  tagline: "English and Japanese speech in a voice cloned from a short clip.",
  group: "clone",
  sample: examples[0].text,
  views: [{ id: "clone", label: "Clone", View: Clone }],
};

export default ui;
