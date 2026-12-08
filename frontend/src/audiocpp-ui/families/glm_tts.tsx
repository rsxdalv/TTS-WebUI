// GLM-TTS: zero-shot Chinese and English speech that always starts from a reference clip and its exact transcript.
import React from "react";
import {
  GenerateBar,
  MoreOptions,
  OptionSlider,
  OutputPanel,
  Panel,
  Presets,
  ReferencePanel,
  Studio,
  Takes,
  TextPanel,
} from "../kit";
import { LengthNote, SamplingPanel } from "../shared/expressive";
import type { Run } from "../useRun";
import type { FamilyUi } from "../types";

const Clone = ({ run }: { run: Run }) => {
  // The model has no voice of its own, and the kit only asks for the transcript once a clip is there.
  const blockers = run.reference ? run.blockers : [...run.blockers, "choose a reference clip"];
  return (
    <Studio
      left={
        <>
          <ReferencePanel
            run={run}
            title="1. The voice"
            hint="Both are required: a clean clip, and the exact words spoken in it. A transcript that does not match hurts the voice and the speech. The clip is not saved."
          />
          <TextPanel
            run={run}
            title="2. What it should say"
            description="Chinese or English."
            rows={7}
            examples={[
              {
                label: "English",
                text: "Good evening, and welcome back. Tonight we follow a river from its source in the mountains to the sea.",
              },
              { label: "中文", text: "大家好，欢迎收听今天的节目。今天我们聊一聊怎样把一段声音变成自己的声音。" },
              { label: "Short line", text: "Hello from GLM-TTS." },
            ]}
          />
          <LengthNote run={run} />
        </>
      }
      right={
        <>
          <Panel title="Rendering" description="Left on auto, the checkpoint's own settings are used.">
            <Presets
              run={run}
              presets={[
                {
                  label: "Checkpoint defaults",
                  values: { num_inference_steps: undefined, flow_guidance_scale: undefined },
                },
                { label: "Quicker", title: "Fewer Flow steps", values: { num_inference_steps: "6" } },
                { label: "More steps", title: "Slower, more Flow steps", values: { num_inference_steps: "20" } },
              ]}
            />
            <OptionSlider
              run={run}
              name="num_inference_steps"
              label="Flow steps"
              min={1}
              max={50}
              hint="Commonly 10."
            />
            <OptionSlider
              run={run}
              name="flow_guidance_scale"
              label="Flow guidance"
              min={0}
              max={2}
              hint="Commonly 0.7."
            />
            <OptionSlider
              run={run}
              name="max_tokens"
              label="Max speech tokens"
              min={0}
              max={4096}
              step={1}
              hint="0 sets the budget from the length of the text."
            />
          </Panel>
          <SamplingPanel
            run={run}
            temperature={{ min: 0, hint: "0 decodes greedily." }}
            topK={{ min: 0, hint: "0 turns top-k off." }}
          />
          <MoreOptions run={run} />
          <GenerateBar run={{ ...run, blockers }} label="Speak in this voice" />
          <OutputPanel run={run} />
        </>
      }
      below={<Takes run={run} />}
    />
  );
};

const ui: FamilyUi = {
  title: "GLM-TTS",
  tagline: "Chinese and English speech in the voice of a clip you give it, together with the clip's exact words.",
  group: "expressive",
  sample: "Hello! This is my voice, rebuilt from a few seconds of audio and the words I said in it.",
  views: [{ id: "clone", label: "Clone and speak", View: Clone }],
};

export default ui;
