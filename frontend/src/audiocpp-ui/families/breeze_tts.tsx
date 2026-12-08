import React from "react";
import {
  GenerateBar,
  MoreOptions,
  OptionSlider,
  OutputPanel,
  Panel,
  ReferencePanel,
  SeedField,
  Studio,
  Takes,
  TextPanel,
} from "../kit";
import { ENGLISH_TRAITS, Note, VoiceDesigner, useDraft, useNoReference, useViewValues } from "../shared/design";
import type { Run } from "../useRun";
import type { FamilyUi } from "../types";

const EXAMPLES = [
  { label: "English", text: "Welcome to the local voice demo. Everything you hear is made on this computer." },
  { label: "中文", text: "欢迎收听本地语音演示。你听到的每一句话都是在这台电脑上生成的。" },
  { label: "Product demo", text: "Here is the part people like best: it works the first time, and it keeps working." },
];

const sentence = (picked: string[]) => {
  const s = picked.join(", ");
  return s ? `${s[0].toUpperCase()}${s.slice(1)}.` : "";
};

const DELIVERY_TRAITS = ENGLISH_TRAITS.filter((t) => t.label === "Pace" || t.label === "Tone");

const Sampling = ({ run }: { run: Run }) => (
  <>
    <Panel title="Generation">
      <OptionSlider
        run={run}
        name="guidance_scale"
        label="Guidance"
        min={0}
        max={5}
        step={0.1}
        hint="Classifier-free guidance. 1 is the default."
      />
      <OptionSlider run={run} name="temperature" label="Temperature" min={0.05} max={2} />
      <OptionSlider run={run} name="depth_temperature" label="Depth temperature" min={0.05} max={2} />
      <SeedField run={run} />
    </Panel>
    <MoreOptions run={run} />
  </>
);

const Output = ({ run }: { run: Run }) => (
  <>
    <GenerateBar run={run} />
    <OutputPanel run={run} />
  </>
);

const Design = ({ run }: { run: Run }) => {
  const [voice, setVoice] = useDraft(run, "design");
  useNoReference(run);
  useViewValues(run, { instruct: voice.trim() ? voice : undefined });
  return (
    <Studio
      left={
        <>
          <VoiceDesigner
            value={voice}
            onChange={setVoice}
            description="Say who is speaking and how, in English or Chinese. Left empty, the model is told to speak clearly and naturally."
            placeholder="A warm female narrator with calm pacing and studio clarity."
            compose={sentence}
            presets={[
              { label: "Warm narrator", value: "A warm female narrator with calm pacing and studio clarity." },
              { label: "Product demo", value: "A confident product demo narrator with steady pacing." },
              { label: "News reader", value: "A composed male news reader with crisp articulation and an even tone." },
              { label: "Storyteller", value: "An elderly man telling a bedtime story, slow, soft and gentle." },
              { label: "温柔女声", value: "一位年轻女性，声音温柔，语速稍慢，吐字清晰。" },
            ]}
          />
          <TextPanel
            run={run}
            description="English or Chinese. In long text the voice of the first part is kept for the rest."
            examples={EXAMPLES}
          />
        </>
      }
      right={
        <>
          <Sampling run={run} />
          <Output run={run} />
        </>
      }
      below={<Takes run={run} />}
    />
  );
};

const Clone = ({ run }: { run: Run }) => {
  const [delivery, setDelivery] = useDraft(run, "delivery");
  useViewValues(run, { instruct: delivery.trim() ? delivery : undefined });
  const noTranscript = !!run.reference && !run.refText.trim();
  return (
    <Studio
      left={
        <>
          <ReferencePanel
            run={run}
            hint="6 to 30 seconds of clean speech, plus what the clip says. BreezeTTS needs the transcript with a clip, even though the field is marked optional. The clip is not saved."
          />
          {noTranscript && (
            <Note>Write what the clip says. The model&apos;s documentation says a reference needs its transcript.</Note>
          )}
          <TextPanel run={run} description="What the cloned voice should say, in English or Chinese." examples={EXAMPLES} />
        </>
      }
      right={
        <>
          <VoiceDesigner
            value={delivery}
            onChange={setDelivery}
            title="Delivery"
            description="Optional instruction on how to say it. Left empty: speak clearly and naturally."
            placeholder="Speak clearly and naturally."
            traits={DELIVERY_TRAITS}
            compose={sentence}
            presets={[
              { label: "Natural", value: "Speak clearly and naturally." },
              { label: "Cheerful", value: "Speak in a bright, cheerful tone." },
              { label: "Calm", value: "Speak slowly and calmly." },
              { label: "Formal", value: "Speak in a formal, measured way." },
            ]}
          />
          <Sampling run={run} />
          <Output run={run} />
        </>
      }
      below={<Takes run={run} />}
    />
  );
};

const ui: FamilyUi = {
  title: "BreezeTTS 2",
  tagline:
    "English and Chinese speech from a voice you describe, or cloned from a short clip. For research and non-commercial use only.",
  group: "design",
  sample: "Welcome to the local voice demo. Everything you hear is made on this computer.",
  views: [
    { id: "design", label: "Design", hint: "Describe a voice; no recording needed.", View: Design },
    { id: "clone", label: "Clone", hint: "Copy a voice from a clip and say how it should deliver the text.", View: Clone },
  ],
};

export default ui;
