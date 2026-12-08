// FireRedTTS3 (Instruct package): clone a voice from a clip, or design one from a description. The family's two edit
// templates need input audio, which the speech route cannot send, so the page only says so.
import React from "react";
import {
  GenerateBar,
  MoreOptions,
  OptionSelect,
  OptionSlider,
  OutputPanel,
  Panel,
  ReferencePanel,
  SeedField,
  Studio,
  Takes,
  TextPanel,
} from "../kit";
import { Note, useDraft, useNoReference, useViewValues, VoiceDesigner, type Trait } from "../shared/design";
import type { Run } from "../useRun";
import type { FamilyUi } from "../types";

const languageChoices = (tags: string[]) =>
  tags.map((tag) => ({
    value: tag,
    label: tag.startsWith("ZH_") ? `Chinese dialect: ${tag.slice(3)}` : tag,
  }));

const EXAMPLES = [
  { label: "中文", text: "今天天气很好，我们一起去公园散步吧。" },
  { label: "English", text: "The weather is lovely today, so let's take a walk in the park." },
];

const zh = (label: string, value: string) => ({ label, value });

// Chinese wording, as in the docs' example instruction; the buttons are labelled in English.
const TRAITS: Trait[] = [
  { label: "Speaker", choices: [zh("female", "女性"), zh("male", "男性")] },
  { label: "Age", choices: [zh("child", "儿童"), zh("young", "年轻"), zh("middle-aged", "中年"), zh("elderly", "年长")] },
  { label: "Pitch", choices: [zh("low", "音调偏低"), zh("high", "音调偏高")] },
  { label: "Pace", choices: [zh("slow", "语速稍慢"), zh("fast", "语速稍快")] },
  { label: "Tone", choices: [zh("gentle", "嗓音温柔"), zh("calm", "语气沉稳"), zh("playful", "带一点俏皮"), zh("lively", "充满活力")] },
];

const compose = (picked: string[]) => (picked.length ? `${picked.join("，")}。` : "");

const PRESETS = [
  { label: "Playful young woman", value: "一个年轻女性的温柔嗓音，语速稍慢，带一点俏皮。" },
  { label: "Calm narrator", value: "一位中年男性旁白，声音低沉沉稳，语速平缓，吐字清晰。" },
  { label: "News anchor", value: "一位专业的女性新闻主播，声音清亮，语气正式，语速适中。" },
];

const Delivery = ({ run, guidance, seed }: { run: Run; guidance: number; seed: number }) => (
  <Panel title="Delivery">
    <OptionSelect
      run={run}
      name="language"
      label="Language of the text"
      choices={languageChoices(run.model.languages ?? [])}
      hint="Outside Chinese, English and Cantonese the quality can be weaker."
    />
    <OptionSlider
      run={run}
      name="guidance_scale"
      label="Guidance scale"
      min={0}
      max={5}
      step={0.1}
      hint={`Left alone, this is ${guidance} here.`}
    />
    <OptionSlider run={run} name="num_inference_steps" label="Flow steps" min={1} max={32} />
    <OptionSlider
      run={run}
      name="stop_threshold"
      label="Stop threshold"
      min={0}
      max={1}
      hint="How sure the model must be that the speech has ended."
    />
    <div className="flex flex-col gap-1">
      <SeedField run={run} />
      <span className="text-xs text-muted-foreground">Left empty, the model uses seed {seed}.</span>
    </div>
  </Panel>
);

/** The kit's button with one more thing to fill in before it runs. */
const Generate = ({ run, missing, label }: { run: Run; missing?: string; label: string }) => (
  <GenerateBar run={missing ? { ...run, blockers: [...run.blockers, missing] } : run} label={label} />
);

const EditNote = () => (
  <Note>
    FireRedTTS3 can also edit a recording by instruction (semantic and acoustic edit). Those need an input audio file,
    which this app cannot send to the model yet.
  </Note>
);

const Below = ({ run }: { run: Run }) => (
  <div className="flex flex-col gap-4">
    <EditNote />
    <Takes run={run} />
  </div>
);

const Clone = ({ run }: { run: Run }) => {
  useViewValues(run, { template_name: "instruct_tts", instruct: undefined });
  return (
    <Studio
      left={
        <>
          <ReferencePanel
            run={run}
            hint="6 to 30 seconds of clean speech, with what it says written below. The clip is not saved."
          />
          <TextPanel run={run} description="What the cloned voice should say." rows={6} examples={EXAMPLES} />
        </>
      }
      right={
        <>
          <Delivery run={run} guidance={2} seed={1234} />
          <MoreOptions run={run} />
          <Generate
            run={run}
            label="Clone and speak"
            missing={run.takesReference && !run.reference ? "choose a reference voice" : undefined}
          />
          <OutputPanel run={run} />
        </>
      }
      below={<Below run={run} />}
    />
  );
};

const Design = ({ run }: { run: Run }) => {
  const [voice, setVoice] = useDraft(run, "design", PRESETS[0].value);
  useViewValues(run, { template_name: "voice_design", instruct: voice.trim() || undefined });
  useNoReference(run);
  return (
    <Studio
      left={
        <>
          <VoiceDesigner
            value={voice}
            onChange={setVoice}
            description="Who is speaking and how. The docs write this in Chinese."
            placeholder={PRESETS[0].value}
            traits={TRAITS}
            compose={compose}
            presets={PRESETS}
          />
          <TextPanel run={run} description="What the designed voice should say." rows={6} examples={EXAMPLES} />
        </>
      }
      right={
        <>
          <Delivery run={run} guidance={1.2} seed={2} />
          <MoreOptions run={run} />
          <Generate run={run} label="Design and speak" missing={voice.trim() ? undefined : "describe the voice"} />
          <OutputPanel run={run} />
        </>
      }
      below={<Below run={run} />}
    />
  );
};

const ui: FamilyUi = {
  title: "FireRedTTS3",
  tagline:
    "Speech in two dozen languages and many Chinese dialects: clone a voice from a clip, or describe one in words.",
  group: "design",
  sample: EXAMPLES[0].text,
  views: [
    { id: "clone", label: "Clone", hint: "Speak your text in the voice of a reference clip.", View: Clone },
    { id: "design", label: "Voice design", hint: "No clip: the voice comes from a description.", View: Design },
  ],
};

export default ui;
