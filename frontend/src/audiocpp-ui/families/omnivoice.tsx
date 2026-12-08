import React from "react";
import {
  GenerateBar,
  MoreOptions,
  OptionAuto,
  OptionSelect,
  OptionSlider,
  OptionText,
  OptionToggle,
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
import { useDraft, useNoReference, useViewValues, VoiceDesigner, type Trait } from "../shared/design";
import type { Run } from "../useRun";
import type { FamilyUi } from "../types";

/** The non-verbal tags audio.cpp's OmniVoice docs list. */
const TAGS = [
  "[laughter]",
  "[sigh]",
  "[confirmation-en]",
  "[question-en]",
  "[question-ah]",
  "[question-oh]",
  "[question-ei]",
  "[question-yi]",
  "[surprise-ah]",
  "[surprise-oh]",
  "[surprise-wa]",
  "[surprise-yo]",
  "[dissatisfaction-hnn]",
];

const EXAMPLES = [
  { label: "English", text: "I did not expect that at all. [laughter] Tell me the whole story again." },
  { label: "Spanish", text: "Buenos días. El tren sale en diez minutos, así que date prisa." },
  { label: "French", text: "Merci d'être venu. Nous allons commencer dans un instant." },
  { label: "Japanese", text: "今日は来てくれてありがとう。ゆっくりしていってください。" },
  { label: "Chinese", text: "今天天气很好，我们一起去公园散步吧。" },
];

const LANGUAGES = [
  ["English", "en"],
  ["Chinese", "zh"],
  ["Spanish", "es"],
  ["French", "fr"],
  ["German", "de"],
  ["Japanese", "ja"],
  ["Korean", "ko"],
].map(([label, value]) => ({ label, value }));

const choices = (list: string[], strip = "") => list.map((v) => ({ label: v.replace(strip, ""), value: v }));

/** OmniVoice takes a fixed list of attributes, one per category, joined with commas (upstream docs/voice-design.md). */
const TRAITS: Trait[] = [
  { label: "Gender", choices: choices(["female", "male"]) },
  { label: "Age", choices: choices(["child", "teenager", "young adult", "middle-aged", "elderly"]) },
  {
    label: "Pitch",
    choices: choices(
      ["very low pitch", "low pitch", "moderate pitch", "high pitch", "very high pitch"],
      " pitch"
    ),
  },
  { label: "Style", choices: choices(["whisper"]) },
  {
    label: "Accent",
    choices: choices(
      [
        "american accent",
        "british accent",
        "australian accent",
        "canadian accent",
        "indian accent",
        "chinese accent",
        "korean accent",
        "japanese accent",
        "portuguese accent",
        "russian accent",
      ],
      " accent"
    ),
  },
  {
    label: "Dialect",
    choices: choices([
      "河南话",
      "陕西话",
      "四川话",
      "贵州话",
      "云南话",
      "桂林话",
      "济南话",
      "石家庄话",
      "甘肃话",
      "宁夏话",
      "青岛话",
      "东北话",
    ]),
  },
];

const VOICES = [
  { label: "British narrator", value: "female, young adult, moderate pitch, british accent" },
  { label: "Old storyteller", value: "male, elderly, low pitch" },
  { label: "American host", value: "male, young adult, moderate pitch, american accent" },
  { label: "Whisperer", value: "female, young adult, whisper" },
  { label: "Child", value: "child, high pitch" },
];

const Words = ({ run }: { run: Run }) => (
  <TextPanel
    run={run}
    description="Any of 600+ languages. The buttons add non-verbal sounds at the cursor."
    tags={TAGS}
    examples={EXAMPLES}
  />
);

const Delivery = ({ run }: { run: Run }) => (
  <Panel title="Delivery">
    <OptionText
      run={run}
      name="language"
      label="Language"
      placeholder="auto"
      suggestions={LANGUAGES}
      hint="A language code or name. Empty picks it automatically."
    />
    <OptionSlider run={run} name="speed" label="Speed" min={0.5} max={2} />
    <OptionAuto run={run} name="duration_sec" label="Target length (seconds)" hint="Empty lets the model estimate it." />
    <Presets
      run={run}
      presets={[
        { label: "Quick", values: { num_inference_steps: "16" } },
        { label: "Balanced", values: { num_inference_steps: undefined } },
        { label: "Fine", values: { num_inference_steps: "48" } },
      ]}
    />
    <OptionSlider run={run} name="num_inference_steps" label="Steps" min={4} max={64} />
    <OptionSlider run={run} name="guidance_scale" label="Guidance" min={0} max={5} step={0.1} />
    <SeedField run={run} />
  </Panel>
);

const Results = ({ run }: { run: Run }) => (
  <>
    <MoreOptions run={run} />
    <GenerateBar run={run} />
    <OutputPanel run={run} />
  </>
);

/** text_chunk_mode is an enum whose values the spec does not repeat; these are the documented ones. */
const ChunkMode = ({ run }: { run: Run }) =>
  run.values.text_chunk_size !== undefined || run.values.text_chunk_mode !== undefined ? (
    <OptionSelect
      run={run}
      name="text_chunk_mode"
      label="Chunking mode"
      choices={choices(["tag_aware", "default", "japanese", "endline"])}
    />
  ) : (
    <Claim name="text_chunk_mode" />
  );

const Claim = ({ name }: { name: string }) => {
  useClaim(name);
  return null;
};

const LongText = ({ run }: { run: Run }) => (
  <Panel title="Long text" description="Leave empty to split by estimated length.">
    <OptionAuto run={run} name="text_chunk_size" label="Characters per chunk" hint="Setting it splits by text instead." />
    <ChunkMode run={run} />
  </Panel>
);

const Speak = ({ run }: { run: Run }) => {
  useViewValues(run, { instruct: undefined });
  useNoReference(run);
  useClaim("denoise", "preprocess_prompt");
  return (
    <Studio
      left={
        <>
          <Words run={run} />
          <LongText run={run} />
        </>
      }
      right={
        <>
          <Delivery run={run} />
          <Results run={run} />
        </>
      }
      below={<Takes run={run} />}
    />
  );
};

const Clone = ({ run }: { run: Run }) => {
  useViewValues(run, { instruct: undefined });
  return (
    <Studio
      left={
        <>
          <ReferencePanel
            run={run}
            hint="A few seconds of clean speech. Without a clip the model picks a voice itself. The clip is not saved."
          />
          <Words run={run} />
          <Panel title="Clip handling">
            <OptionToggle run={run} name="denoise" label="Denoise" />
            <OptionToggle run={run} name="preprocess_prompt" label="Preprocess the clip" />
          </Panel>
        </>
      }
      right={
        <>
          <Delivery run={run} />
          <Results run={run} />
        </>
      }
      below={<Takes run={run} />}
    />
  );
};

const Design = ({ run }: { run: Run }) => {
  const [voice, setVoice] = useDraft(run, "design", "female, young adult, moderate pitch");
  useViewValues(run, { instruct: voice.trim() || undefined });
  useNoReference(run);
  useClaim("denoise", "preprocess_prompt");
  return (
    <Studio
      left={
        <>
          <VoiceDesigner
            value={voice}
            onChange={setVoice}
            description="One attribute per row, joined with commas. Accents work on English text, dialects on Chinese text."
            placeholder="female, young adult, moderate pitch"
            traits={TRAITS}
            presets={VOICES}
          />
          <Words run={run} />
        </>
      }
      right={
        <>
          <Delivery run={run} />
          <Results run={run} />
        </>
      }
      below={<Takes run={run} />}
    />
  );
};

const ui: FamilyUi = {
  title: "OmniVoice",
  tagline:
    "Speech in 600+ languages: let it pick a voice, clone one from a short clip, or describe one by its attributes.",
  group: "design",
  sample: "Hello there. [laughter] I can speak more than six hundred languages.",
  views: [
    { id: "speak", label: "Speak", hint: "The model picks the voice.", View: Speak },
    { id: "clone", label: "Clone", hint: "Speak in the voice of a reference clip.", View: Clone },
    { id: "design", label: "Design", hint: "Build a voice from attributes, no clip needed.", View: Design },
  ],
};

export default ui;
