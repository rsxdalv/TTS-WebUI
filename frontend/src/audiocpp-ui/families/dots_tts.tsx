// DotTTS (the SOAR package). Its Edit template needs source audio and a separate Edit package, which the speech route
// cannot give it, so the edit-only options are kept off the page.
import React from "react";
import { Button } from "../../components/ui/button";
import {
  GenerateBar,
  MoreOptions,
  OptionSelect,
  OptionSlider,
  OptionText,
  OutputPanel,
  Panel,
  Presets,
  ReferencePanel,
  SeedField,
  Studio,
  Takes,
  TextPanel,
  useClaim,
} from "../kit";
import { LengthNote, LongFormPanel } from "../shared/expressive";
import type { Run } from "../useRun";
import type { FamilyUi } from "../types";

/** Each view is one synthesis template; it sets it and keeps the options no view can use out of sight. */
const useTemplate = (run: Run, template: string | undefined) => {
  useClaim("template_name", "instruct", "source_text", "target_text", "use_xvector", "vocoder_merge_steps");
  const current = run.values.template_name;
  const { setValue } = run;
  React.useEffect(() => {
    if (current !== template) setValue("template_name", template);
  }, [current, template, setValue]);
};

const Quality = ({ run }: { run: Run }) => (
  <Panel title="Quality" description="More flow steps take longer.">
    <Presets
      run={run}
      presets={[
        { label: "Quick", values: { num_inference_steps: "6", sampler_mode: undefined } },
        { label: "Default", values: { num_inference_steps: undefined, sampler_mode: undefined } },
        { label: "Careful", values: { num_inference_steps: "20", sampler_mode: "midpoint" } },
      ]}
    />
    <OptionSlider run={run} name="num_inference_steps" label="Flow steps" min={1} max={50} step={1} />
    <OptionSlider run={run} name="guidance_scale" label="Guidance" min={0} max={5} step={0.1} />
    <OptionSelect run={run} name="sampler_mode" label="Solver" />
    <SeedField run={run} />
  </Panel>
);

const Clone = ({ run }: { run: Run }) => {
  useTemplate(run, undefined);
  return (
    <Studio
      left={
        <>
          <TextPanel
            run={run}
            description="What the voice should say. Long texts are made in pieces with the same voice."
            rows={7}
            examples={[
              {
                label: "Field update",
                text: "Our field team finished the morning inspection and prepared a concise update.",
              },
              { label: "Museum guide", text: "The museum guide welcomed visitors and invited questions." },
              { label: "Chinese", text: "大家好，欢迎收听今天的节目。我们先从几条简短的消息开始。" },
            ]}
          />
          <LengthNote run={run} />
          <ReferencePanel
            run={run}
            hint="A few seconds of clean speech to clone. Writing down what it says gives the best result. The clip is not saved."
          />
        </>
      }
      right={
        <>
          <Panel title="Voice">
            <OptionSlider run={run} name="speaker_scale" label="Speaker strength" min={0} max={4} step={0.1} />
            <OptionSlider
              run={run}
              name="reference_duration_sec"
              label="Use this much of the clip (seconds)"
              hint="Left alone, the whole clip is used."
              min={1}
              max={30}
              step={0.5}
            />
            <OptionText
              run={run}
              name="language"
              label="Language tag"
              hint="A language code, or none."
              suggestions={[
                { label: "None", value: "none" },
                { label: "English", value: "en" },
                { label: "Chinese", value: "zh" },
              ]}
            />
          </Panel>
          <Quality run={run} />
          <LongFormPanel run={run} />
          <MoreOptions run={run} />
          <GenerateBar run={run} />
          <OutputPanel run={run} />
        </>
      }
      below={<Takes run={run} />}
    />
  );
};

const Sound = ({ run }: { run: Run }) => {
  useTemplate(run, "text_to_audio");
  return (
    <Studio
      left={
        <>
          <TextPanel
            run={run}
            title="Sound description"
            description="Describe a sound instead of writing words to say."
            rows={5}
            examples={[
              { label: "Rain", text: "Steady rain on a tin roof with distant thunder." },
              { label: "Cafe", text: "A busy cafe: quiet chatter, cups clinking and an espresso machine." },
              { label: "Forest", text: "Birds singing in a forest at dawn beside a small stream." },
            ]}
          />
          {run.reference && (
            <Panel>
              <span className="text-sm">
                The reference clip from the voice view is still loaded and would be sent along.
              </span>
              <Button variant="outline" size="sm" className="self-start" onClick={() => run.setReference(null)}>
                Remove the clip
              </Button>
            </Panel>
          )}
        </>
      }
      right={
        <>
          <Quality run={run} />
          <MoreOptions run={run} />
          <GenerateBar run={run} />
          <OutputPanel run={run} label="Generated sound" />
        </>
      }
      below={<Takes run={run} />}
    />
  );
};

const ui: FamilyUi = {
  title: "DotTTS",
  tagline: "Multilingual voice cloning from a short clip, with long texts made in pieces that keep the voice.",
  group: "expressive",
  sample: "Our field team finished the morning inspection and prepared a concise update.",
  views: [
    { id: "clone", label: "Speak and clone", View: Clone },
    {
      id: "sound",
      label: "Sound from text",
      hint: "The model's sound-description template. Not documented beyond its name, and not tried here.",
      View: Sound,
    },
  ],
};

export default ui;
