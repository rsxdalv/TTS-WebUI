// VoxMel 0.6B: English and Mandarin, with or without a reference voice. A clone needs the clip's exact transcript,
// which the platform only marks as optional, so this page asks for it.
import React from "react";
import { OptionSlider, Presets, SeedField, useClaim } from "../kit";
import { CloneStudio, LongTextPanel, OptionPanel } from "../shared/clone";
import type { Run } from "../useRun";
import type { FamilyUi } from "../types";

const Speak = ({ run }: { run: Run }) => {
  // Speaker guidance means nothing without a clip: keep it out of "More options" then.
  useClaim("speaker_guidance_scale");
  const cloning = !!run.reference;
  const guarded: Run = {
    ...run,
    model: { ...run.model, reference_text: "required" },
    blockers:
      cloning && !run.refText.trim() ? [...run.blockers, "write what the reference clip says"] : run.blockers,
  };
  return (
    <CloneStudio
      run={guarded}
      text={{
        description: "English or Mandarin. The language follows the text.",
        examples: [
          { label: "English", text: "The morning train was late again, so I walked along the river and watched the city wake up." },
          { label: "中文", text: "今天天气很好，我们下午一起去公园散步吧，顺便喝一杯咖啡。" },
          { label: "Mixed", text: "我们的新版本今天发布，欢迎大家试用 and tell us what you think." },
        ],
      }}
      referenceTitle="Reference voice (optional)"
      referenceHint="Leave empty to speak without a reference. To clone a voice, add a clean clip and write exactly what it says. The clip is not saved."
      controls={
        <>
          <OptionPanel
            run={guarded}
            names={["num_inference_steps", "residual_num_inference_steps"]}
            title="Quality"
            description="More steps take longer. Residual steps follow the main steps unless you set them."
          >
            <Presets
              run={guarded}
              presets={[
                { label: "Fast", values: { num_inference_steps: "16", residual_num_inference_steps: undefined } },
                { label: "Default", values: { num_inference_steps: undefined, residual_num_inference_steps: undefined } },
                { label: "Quality", values: { num_inference_steps: "64", residual_num_inference_steps: undefined } },
              ]}
            />
            <OptionSlider run={guarded} name="num_inference_steps" label="Steps" min={1} max={128} />
            <OptionSlider run={guarded} name="residual_num_inference_steps" label="Residual steps" min={1} max={128} />
          </OptionPanel>
          <OptionPanel run={guarded} names={["guidance_scale", "seed"]} title="Guidance">
            <OptionSlider run={guarded} name="guidance_scale" label="Text guidance" min={0} max={10} step={0.1} hint="0 turns it off." />
            {cloning ? (
              <OptionSlider
                run={guarded}
                name="speaker_guidance_scale"
                label="Speaker guidance"
                min={0}
                max={10}
                step={0.1}
                hint="How strongly the output follows the reference voice. 0 turns it off."
              />
            ) : (
              <span className="text-xs text-muted-foreground">Add a reference clip to set speaker guidance.</span>
            )}
            <SeedField run={guarded} />
          </OptionPanel>
          <OptionPanel
            run={guarded}
            names={["min_duration_sec", "max_duration_sec"]}
            title="Length per chunk"
            description="In seconds, for each chunk of text."
          >
            <OptionSlider run={guarded} name="min_duration_sec" label="Minimum" min={0} max={10} step={0.1} />
            <OptionSlider run={guarded} name="max_duration_sec" label="Maximum" min={1} max={300} step={1} />
          </OptionPanel>
          <LongTextPanel run={guarded} maxChunk={800} />
        </>
      }
    />
  );
};

const ui: FamilyUi = {
  title: "VoxMel",
  tagline: "English and Mandarin speech, plain or cloned from a short clip and its transcript.",
  group: "clone",
  sample: "VoxMel builds speech from a coarse sketch of the sound, then fills in the detail.",
  views: [{ id: "speak", label: "Speak or clone", View: Speak }],
};

export default ui;
