import React from "react";
import { LanguagePicker, OptionSlider, Presets, SeedField, useClaim } from "../kit";
import { CloneStudio, LongTextPanel, OptionPanel } from "../shared/clone";
import type { Run } from "../useRun";
import type { FamilyUi } from "../types";

const EXAMPLES = [
  { label: "English", text: "VoxCPM reads the text as it is, with no tokenizer in between, and keeps the voice you give it." },
  { label: "中文", text: "今天天气很好，我们一起去公园散步吧，顺便买一杯热咖啡。" },
  { label: "日本語", text: "今日はとてもいい天気ですね。一緒に公園を散歩しませんか。" },
  { label: "한국어", text: "오늘은 날씨가 정말 좋네요. 같이 공원을 산책하러 갈까요?" },
];

const Speak = ({ run }: { run: Run }) => {
  // The transcript box is sent as reference_text, which audio.cpp treats as the same thing as prompt_text.
  useClaim("prompt_text");
  const noTranscript = run.takesReference && !!run.reference && !run.refText.trim();
  return (
    <CloneStudio
      run={run}
      text={{ description: "Chinese, English, Japanese or Korean. Output is 16 kHz mono.", examples: EXAMPLES }}
      referenceTitle="Voice to clone (optional)"
      referenceHint="A short, clean clip and the exact words spoken in it: the model carries on from them in the same voice. Leave empty for plain speech. The clip is not saved."
      extra={
        noTranscript ? (
          <div className="rounded-md border border-amber-300 p-3 text-sm text-amber-700">
            No transcript yet. Cloning works by continuing from the clip, so write what it says for a close match.
          </div>
        ) : null
      }
      controls={
        <>
          <OptionPanel run={run} names={["num_inference_steps", "guidance_scale", "language", "seed"]} title="Delivery">
            <Presets
              run={run}
              presets={[
                { label: "Fast", values: { num_inference_steps: "6" } },
                { label: "Default", values: { num_inference_steps: undefined } },
                { label: "Fine", values: { num_inference_steps: "20" } },
              ]}
            />
            <OptionSlider run={run} name="num_inference_steps" label="Diffusion steps" min={1} max={50} step={1} />
            <OptionSlider
              run={run}
              name="guidance_scale"
              label="Guidance"
              min={0}
              max={5}
              step={0.1}
              hint="Higher follows the text and voice more strictly."
            />
            <LanguagePicker run={run} label="Text language hint (Chinese script handling)" />
            <SeedField run={run} />
          </OptionPanel>
          <OptionPanel run={run} names={["max_tokens", "min_tokens"]} title="Length">
            <OptionSlider run={run} name="max_tokens" label="Max tokens" min={0} max={4096} step={16} />
            <OptionSlider run={run} name="min_tokens" label="Min tokens" min={0} max={200} step={1} />
          </OptionPanel>
          <LongTextPanel run={run} />
        </>
      }
    />
  );
};

const ui: FamilyUi = {
  title: "VoxCPM1",
  tagline: "Small tokenizer-free speech in Chinese, English, Japanese and Korean, with cloning from a short clip.",
  group: "clone",
  sample: EXAMPLES[0].text,
  views: [{ id: "speak", label: "Speak", View: Speak }],
};

export default ui;
