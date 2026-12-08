// CosyVoice3: three request templates (zero_shot, cross_lingual, instruct), one view each. Every template needs a
// reference clip; the view sets template_name itself and holds Generate back until what it needs is there.
import React from "react";
import {
  GenerateBar,
  MoreOptions,
  OptionSlider,
  OptionText,
  OutputPanel,
  Panel,
  Presets,
  ReferencePanel,
  Studio,
  Takes,
  TextPanel,
  useClaim,
} from "../kit";
import { LengthNote, LongFormPanel, SamplingPanel } from "../shared/expressive";
import type { Run } from "../useRun";
import type { FamilyUi } from "../types";

type Template = "zero_shot" | "cross_lingual" | "instruct";

const useTemplate = (run: Run, template: Template) => {
  useClaim("template_name");
  const { setValue } = run;
  const current = run.values.template_name;
  React.useEffect(() => {
    if (current !== template) setValue("template_name", template);
  }, [current, template, setValue]);
};

/** The run with what this view also needs before Generate. */
const needing = (run: Run, missing: (string | false)[]): Run => ({
  ...run,
  blockers: [...run.blockers, ...missing.filter((m): m is string => !!m)],
});

const noClip = (run: Run) => !run.reference && "choose a reference voice";

const Delivery = ({ run }: { run: Run }) => (
  <Panel title="Delivery">
    <Presets
      run={run}
      presets={[
        { label: "Slower", values: { speed: "0.85" } },
        { label: "Normal", values: { speed: undefined } },
        { label: "Faster", values: { speed: "1.2" } },
      ]}
    />
    <OptionSlider run={run} name="speed" label="Speed" min={0.5} max={2} />
    <OptionSlider run={run} name="num_inference_steps" label="Flow steps" min={1} max={50} step={1} />
  </Panel>
);

const Right = ({ run, gated, label }: { run: Run; gated: Run; label: string }) => (
  <>
    <Delivery run={run} />
    <SamplingPanel run={run} />
    <LongFormPanel run={run} />
    <MoreOptions run={run} />
    <GenerateBar run={gated} label={label} />
    <OutputPanel run={run} />
  </>
);

const Clone = ({ run }: { run: Run }) => {
  useTemplate(run, "zero_shot");
  const gated = needing(run, [noClip(run), !run.refText.trim() && "write what the reference clip says"]);
  return (
    <Studio
      left={
        <>
          <ReferencePanel
            run={run}
            hint="The voice to clone: a short, clean clip and the exact words spoken in it. Both are needed here."
          />
          <TextPanel run={run} description="What the cloned voice should say." />
          <LengthNote run={run} />
        </>
      }
      right={<Right run={run} gated={gated} label="Clone and speak" />}
      below={<Takes run={run} />}
    />
  );
};

const CrossLingual = ({ run }: { run: Run }) => {
  useTemplate(run, "cross_lingual");
  const gated = needing(run, [noClip(run)]);
  return (
    <Studio
      left={
        <>
          <ReferencePanel run={run} hint="The speaker's voice, from a clip in any of the model's languages." />
          <TextPanel
            run={run}
            description="Write in another language than the clip: Chinese, English, Japanese, Korean, German, Spanish, French, Italian, Russian or Cantonese."
            examples={[
              { label: "English", text: "It is a pleasure to meet you. I hope you have a wonderful day." },
              { label: "中文", text: "很高兴认识你，希望你今天过得愉快。" },
              { label: "日本語", text: "お会いできて嬉しいです。今日も良い一日をお過ごしください。" },
              { label: "한국어", text: "만나서 반갑습니다. 오늘도 좋은 하루 보내세요." },
              { label: "Deutsch", text: "Schön, dich kennenzulernen. Ich wünsche dir einen wunderbaren Tag." },
              { label: "Français", text: "Ravi de vous rencontrer. Je vous souhaite une excellente journée." },
            ]}
          />
          <LengthNote run={run} />
        </>
      }
      right={<Right run={run} gated={gated} label="Speak in this voice" />}
      below={<Takes run={run} />}
    />
  );
};

const Instruct = ({ run }: { run: Run }) => {
  useTemplate(run, "instruct");
  const instruct = typeof run.values.instruct === "string" ? run.values.instruct.trim() : "";
  const gated = needing(run, [noClip(run), !instruct && "write an instruction"]);
  return (
    <Studio
      left={
        <>
          <ReferencePanel run={run} hint="The voice to speak with. Adding what the clip says is recommended." />
          <Panel title="Instruction" description="A plain sentence about how to say it.">
            <OptionText
              run={run}
              name="instruct"
              label="How to speak"
              rows={2}
              placeholder="Speak warmly with clear articulation."
              suggestions={[
                { label: "Warm and clear", value: "Speak warmly with clear articulation." },
                { label: "Calm", value: "Speak calmly and gently." },
                { label: "Cheerful", value: "Speak in a cheerful, lively tone." },
                { label: "Serious", value: "Speak in a serious, measured tone." },
              ]}
            />
          </Panel>
          <TextPanel run={run} />
          <LengthNote run={run} />
        </>
      }
      right={<Right run={run} gated={gated} label="Speak as instructed" />}
      below={<Takes run={run} />}
    />
  );
};

const ui: FamilyUi = {
  title: "CosyVoice3",
  tagline: "Clones a voice from a short clip, carries it into other languages, and follows spoken-style instructions.",
  group: "expressive",
  sample: "Some mornings the harbour is so quiet that you can hear the ropes creak. This is one of those mornings.",
  views: [
    { id: "clone", label: "Clone", hint: "Zero-shot cloning from a clip and its transcript.", View: Clone },
    { id: "cross-lingual", label: "Cross-lingual", hint: "The same voice, speaking another language.", View: CrossLingual },
    { id: "instruct", label: "Instruct", hint: "Cloned voice, steered by an instruction.", View: Instruct },
  ],
};

export default ui;
