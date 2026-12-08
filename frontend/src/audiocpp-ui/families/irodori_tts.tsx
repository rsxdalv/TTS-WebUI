// Irodori-TTS: Japanese speech. Three tabs: no reference, clone from a clip, design from a description. The emoji
// controls are the model's own (its card, EMOJI_ANNOTATIONS.md), typed into the text.
import React from "react";
import { Textarea } from "../../components/ui/textarea";
import {
  Chips,
  GenerateBar,
  MoreOptions,
  OptionAuto,
  OptionSlider,
  OptionToggle,
  OutputPanel,
  Panel,
  ReferencePanel,
  SeedField,
  Studio,
  Takes,
  useClaim,
} from "../kit";
import { useDraft, useNoReference, useViewValues, VoiceDesigner, type Trait } from "../shared/design";
import type { Run } from "../useRun";
import type { FamilyUi } from "../types";

const EMOJI = [
  ["👂", "whisper"],
  ["🫶", "gently"],
  ["😆", "joyful"],
  ["😠", "angry"],
  ["😲", "surprised"],
  ["😭", "crying"],
  ["😪", "sleepy"],
  ["🤭", "chuckle"],
  ["😮‍💨", "sigh"],
  ["😮", "gasp"],
  ["🥱", "yawn"],
  ["⏸️", "pause"],
  ["⏩", "fast"],
  ["🐢", "slow"],
  ["📞", "phone"],
  ["📢", "echo"],
].map(([value, meaning]) => ({ value, label: `${value} ${meaning}` }));

const EXAMPLES = [
  { label: "Check", value: "今日は短い確認です。やさしく、聞き取りやすい声でお願いします。" },
  { label: "Welcome", value: "本日はお越しいただき、誠にありがとうございます。" },
  { label: "Why not sooner?", value: "どうしてもっと早く教えてくれなかったの？私、ずっと待ってたのに。" },
  { label: "With emoji", value: "🤭えへへ、実はね⏸️👂これは内緒だよ。" },
];

/** The values are pieces of a Japanese sentence that read well when joined in this order. */
const TRAITS: Trait[] = [
  {
    label: "Age",
    choices: [
      { label: "child", value: "子供の" },
      { label: "young", value: "若い" },
      { label: "adult", value: "大人の" },
      { label: "elderly", value: "年配の" },
    ],
  },
  {
    label: "Speaker",
    choices: [
      { label: "female", value: "女性。" },
      { label: "male", value: "男性。" },
    ],
  },
  {
    label: "Voice",
    choices: [
      { label: "low", value: "低めの声。" },
      { label: "high", value: "高めの声。" },
      { label: "deep", value: "深く響く声。" },
      { label: "soft", value: "柔らかい声。" },
      { label: "clear", value: "澄んだ声。" },
      { label: "husky", value: "ハスキーな声。" },
    ],
  },
  {
    label: "Delivery",
    choices: [
      { label: "polite", value: "丁寧に話している。" },
      { label: "calm", value: "落ち着いて話している。" },
      { label: "cheerful", value: "明るく元気に話している。" },
      { label: "slow", value: "ゆっくりと話している。" },
      { label: "whispering", value: "囁くように話している。" },
    ],
  },
];

const VOICES = [
  { label: "Calm man", value: "落ち着いた大人の男性。深く響く声で丁寧に話している。" },
  { label: "Bright young woman", value: "明るい若い女性。高めの澄んだ声で、元気よく話している。" },
  { label: "Gentle narrator", value: "穏やかな大人の女性。柔らかい声で、ゆっくりと語りかけるように読んでいる。" },
  { label: "Old storyteller", value: "年配の男性。しわがれた低い声で、ゆっくりと話している。" },
  { label: "Close whisper", value: "若い女性。耳元で囁くような、静かで優しい声。" },
];

const JapaneseText = ({ run }: { run: Run }) => {
  const box = React.useRef<HTMLTextAreaElement>(null);
  const insert = (tag: string) => {
    const el = box.current;
    const from = el?.selectionStart ?? run.text.length;
    const to = el?.selectionEnd ?? from;
    run.setText(run.text.slice(0, from) + tag + run.text.slice(to));
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(from + tag.length, from + tag.length);
    });
  };
  return (
    <Panel
      title="Text"
      description="Japanese only. An emoji sets a style or makes a sound; repeat it to strengthen it."
      actions={<span className="text-xs text-muted-foreground">{run.text.length} chars</span>}
    >
      <Textarea
        ref={box}
        rows={6}
        lang="ja"
        aria-label="Text"
        placeholder="読み上げる文章を入力してください"
        value={run.text}
        onChange={(e) => run.setText(e.target.value)}
      />
      <Chips items={EMOJI} onPick={insert} />
      <div className="flex flex-col gap-1">
        <span className="text-xs text-muted-foreground">Examples</span>
        <Chips items={EXAMPLES} onPick={run.setText} active={run.text} />
      </div>
    </Panel>
  );
};

/** The right column, the same on every tab. `need` keeps Generate off until the tab has what it is about. */
const Output = ({ run, need, children }: { run: Run; need?: string; children?: React.ReactNode }) => {
  useClaim("language"); // Japanese only: nothing to choose
  const gated = need ? { ...run, blockers: [...run.blockers, need] } : run;
  return (
    <>
      <Panel title="Delivery">
        <OptionSlider
          run={run}
          name="duration_scale"
          label="Length scale"
          hint="Multiplies the predicted duration: above 1 is slower."
          min={0.5}
          max={2}
        />
        <OptionAuto run={run} name="duration_sec" label="Fixed length (seconds)" hint="Empty: predicted from the text." />
        <OptionSlider run={run} name="num_inference_steps" label="Steps" hint="Default 40." min={4} max={80} step={1} />
        {children}
        <SeedField run={run} />
        <OptionToggle run={run} name="trim_tail" label="Trim trailing silence" />
      </Panel>
      <MoreOptions run={run} />
      <GenerateBar run={gated} />
      <OutputPanel run={run} />
    </>
  );
};

const Speak = ({ run }: { run: Run }) => {
  useNoReference(run);
  useViewValues(run, { no_ref: true, instruct: undefined });
  return <Studio left={<JapaneseText run={run} />} right={<Output run={run} />} below={<Takes run={run} />} />;
};

const Clone = ({ run }: { run: Run }) => {
  const [style, setStyle] = useDraft(run, "clone-style");
  useViewValues(run, { no_ref: false, instruct: style.trim() || undefined });
  return (
    <Studio
      left={
        <>
          <JapaneseText run={run} />
          <ReferencePanel
            run={run}
            hint="A clip of clean speech; only the first 30 seconds are sent. The clip is not saved. The model may add a short extra phrase at the end."
          />
          <Panel title="Delivery instruction" description="Optional, in Japanese: how the cloned voice should speak.">
            <Textarea
              rows={2}
              lang="ja"
              aria-label="Delivery instruction"
              placeholder="嬉しそうに、少し早口で話している。"
              value={style}
              onChange={(e) => setStyle(e.target.value)}
            />
          </Panel>
        </>
      }
      right={
        <Output run={run} need={run.reference ? undefined : "choose a reference clip"}>
          <OptionSlider run={run} name="speaker_guidance_scale" label="Speaker guidance" min={0} max={10} step={0.5} />
        </Output>
      }
      below={<Takes run={run} />}
    />
  );
};

const Design = ({ run }: { run: Run }) => {
  const [voice, setVoice] = useDraft(run, "design", VOICES[0].value);
  useNoReference(run);
  useViewValues(run, { no_ref: true, instruct: voice.trim() || undefined });
  return (
    <Studio
      left={
        <>
          <VoiceDesigner
            value={voice}
            onChange={setVoice}
            description="Written in Japanese. The buttons write it for you."
            placeholder="落ち着いた大人の男性。深く響く声で丁寧に話している。"
            traits={TRAITS}
            compose={(picked) => picked.join("")}
            presets={VOICES}
          />
          <JapaneseText run={run} />
        </>
      }
      right={
        <Output run={run} need={voice.trim() ? undefined : "describe the voice"}>
          <OptionSlider run={run} name="caption_guidance_scale" label="Description guidance" min={0} max={10} step={0.5} />
        </Output>
      }
      below={<Takes run={run} />}
    />
  );
};

const ui: FamilyUi = {
  title: "Irodori-TTS",
  tagline: "Japanese speech with emoji style control, voice cloning and voices designed from a description.",
  group: "design",
  sample: "今日は短い確認です。やさしく、聞き取りやすい声でお願いします。",
  views: [
    { id: "speak", label: "Speak", hint: "The model picks a voice itself.", View: Speak },
    { id: "clone", label: "Clone", hint: "Speak in the voice of your clip.", View: Clone },
    { id: "design", label: "Design", hint: "Describe the voice you want.", View: Design },
  ],
};

export default ui;
