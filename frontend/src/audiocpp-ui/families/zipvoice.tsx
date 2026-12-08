// ZipVoice (the distilled package): cloning that needs a clip and its words, for Chinese, English and both mixed.
import React from "react";
import { OptionSlider, OptionText, Presets, SeedField } from "../kit";
import { CloneStudio, LongTextPanel, OptionPanel } from "../shared/clone";
import type { Run } from "../useRun";
import type { FamilyUi } from "../types";

const EXAMPLES = [
  { label: "English", text: "The morning train was late again, so I walked along the river and watched the boats go by." },
  { label: "中文", text: "今天天气很好，我们下午一起去公园散步吧。" },
  { label: "Mixed", text: "我刚刚读完一本书，书名叫 The Little Prince，真的很好看。" },
  { label: "Pinyin override", text: "欢迎你来<zhong1> <guo2>旅行。" },
];

const Clone = ({ run }: { run: Run }) => {
  // The model cannot speak without a reference; the kit only blocks on that for conversion models.
  const gated: Run =
    run.takesReference && !run.reference ? { ...run, blockers: [...run.blockers, "choose a reference clip"] } : run;
  return (
    <CloneStudio
      run={gated}
      text={{
        description:
          "Chinese, English or both in one sentence. To fix how a Chinese character is read, write its pinyin and tone in angle brackets in its place, like <zhong1> <guo2>.",
        examples: EXAMPLES,
      }}
      referenceTitle="Voice to clone"
      referenceHint="Required: a short clip of clean speech and exactly what it says. The speaking rate of the clip sets the length of the result. The clip is not saved."
      generateLabel="Clone and speak"
      controls={
        <>
          <OptionPanel run={run} names={["speed", "language"]} title="Delivery">
            <Presets
              run={run}
              presets={[
                { label: "Slower", values: { speed: "0.85" } },
                { label: "As the clip", values: { speed: undefined } },
                { label: "Faster", values: { speed: "1.2" } },
              ]}
            />
            <OptionSlider run={run} name="speed" label="Speed" min={0.5} max={2} />
            <OptionText
              run={run}
              name="language"
              label="English accent (espeak code)"
              hint="The espeak voice used to read the English parts."
            />
          </OptionPanel>
          <OptionPanel
            run={run}
            names={["num_inference_steps", "guidance_scale", "shift", "seed"]}
            title="Quality"
            description="The distilled model is made for few steps; more steps take longer."
          >
            <Presets
              run={run}
              presets={[
                { label: "Draft", title: "4 steps", values: { num_inference_steps: "4" } },
                { label: "Default", title: "8 steps", values: { num_inference_steps: undefined } },
                { label: "Careful", title: "16 steps", values: { num_inference_steps: "16" } },
              ]}
            />
            <OptionSlider run={run} name="num_inference_steps" label="Steps" />
            <OptionSlider run={run} name="guidance_scale" label="Guidance" min={0} max={8} step={0.1} />
            <OptionSlider
              run={run}
              name="shift"
              label="Time shift"
              min={0.1}
              max={1}
              hint="Smaller values shift the steps harder toward the noisy end."
            />
            <SeedField run={run} />
          </OptionPanel>
          <OptionPanel run={run} names={["target_rms", "feat_scale"]} title="Reference loudness and features">
            <OptionSlider
              run={run}
              name="target_rms"
              label="Reference loudness (RMS)"
              min={0}
              max={1}
              step={0.01}
              hint="The clip is brought to this level first; 0 leaves it as it is."
            />
            <OptionSlider run={run} name="feat_scale" label="Feature scale" min={0.01} max={0.5} step={0.01} />
          </OptionPanel>
          <LongTextPanel run={run} maxChunk={400} />
        </>
      }
    />
  );
};

const ui: FamilyUi = {
  title: "ZipVoice",
  tagline: "Fast voice cloning from a short clip and its transcript, in Chinese, English and mixed text.",
  group: "clone",
  sample: EXAMPLES[0].text,
  views: [{ id: "clone", label: "Clone", View: Clone }],
};

export default ui;
