// FireRedAudio, speech generation only: cloning (tts_clone) and voice design (voice_design). Its transcription,
// understanding and editing templates need input audio, which the speech route does not send. Each view sets
// template_name itself.
import React from "react";
import {
  Chips,
  GenerateBar,
  MoreOptions,
  OptionSlider,
  OptionText,
  OutputPanel,
  Panel,
  ReferencePanel,
  SeedField,
  Studio,
  Takes,
  TextPanel,
  useClaim,
} from "../kit";
import { useStored, type Run } from "../useRun";
import type { FamilyUi } from "../types";

/** Options of the understanding mode only: kept off the page. */
const UNDERSTANDING = ["enable_thinking", "top_k", "top_p", "temperature", "max_tokens"];

const LANGUAGES = [
  { value: "en", label: "English" },
  { value: "zh", label: "中文 (Chinese)" },
];

const EXAMPLES = [
  { label: "English", text: "The meeting has moved to three o'clock, so there is still time for a short walk." },
  { label: "中文", text: "今天天气很好，我们一起去公园走一走吧。" },
];

/** Keeps template_name at the view's own, and a language chosen: the model's own default is Chinese. */
const useTemplate = (run: Run, template: "tts_clone" | "voice_design") => {
  useClaim("template_name", "language", ...UNDERSTANDING);
  const { setValue } = run;
  const current = run.values.template_name;
  const language = run.values.language;
  React.useEffect(() => {
    if (current !== template) setValue("template_name", template);
  }, [current, template, setValue]);
  React.useEffect(() => {
    if (language === undefined) setValue("language", "en");
  }, [language, setValue]);
};

const Script = ({ run }: { run: Run }) => {
  const language = String(run.values.language ?? "en");
  const chinese = /[㐀-鿿]/.test(run.text);
  const mismatch = run.text.trim() !== "" && chinese !== (language === "zh");
  return (
    <>
      <Panel title="Language" description="The language of the text. The model reads it as Chinese unless told otherwise.">
        <Chips items={LANGUAGES} active={language} onPick={(v) => run.setValue("language", v)} />
        {mismatch && (
          <span className="text-xs text-amber-600">
            The text looks {chinese ? "Chinese" : "not Chinese"}: check the language.
          </span>
        )}
      </Panel>
      <TextPanel run={run} rows={6} examples={EXAMPLES} />
    </>
  );
};

const Output = ({ run, missing }: { run: Run; missing: string[] }) => (
  <>
    <Panel title="Rendering">
      <OptionSlider run={run} name="num_inference_steps" label="Flow steps" min={1} max={50} step={1} />
      <OptionSlider run={run} name="guidance_scale" label="Guidance" min={0.1} max={6} step={0.1} />
      <OptionSlider
        run={run}
        name="max_audio_steps"
        label="Longest output (audio patches)"
        min={50}
        max={2000}
        step={10}
        hint="Raise it if a long line is cut off."
      />
      <SeedField run={run} />
    </Panel>
    <MoreOptions run={run} />
    <GenerateBar run={{ ...run, blockers: [...run.blockers, ...missing] }} />
    <OutputPanel run={run} />
  </>
);

const Clone = ({ run }: { run: Run }) => {
  useTemplate(run, "tts_clone");
  useClaim("instruct");
  const { setValue } = run;
  const instruct = run.values.instruct;
  // A voice description left over from the design view is not part of a clone.
  React.useEffect(() => {
    if (instruct !== undefined) setValue("instruct", undefined);
  }, [instruct, setValue]);
  return (
    <Studio
      left={
        <>
          <ReferencePanel
            run={run}
            title="Voice to clone"
            hint="6 to 30 seconds of clean speech. Required. Add what it says for a closer match. The clip is not saved."
          />
          <Script run={run} />
        </>
      }
      right={<Output run={run} missing={run.reference ? [] : ["choose a reference voice"]} />}
      below={<Takes run={run} />}
    />
  );
};

const Design = ({ run }: { run: Run }) => {
  useTemplate(run, "voice_design");
  const [saved, setSaved] = useStored("audiocpp-ui:firered_audio:design", "");
  const instruct = typeof run.values.instruct === "string" ? run.values.instruct : "";
  // The description survives a visit to the clone view, which does not send it.
  React.useEffect(() => {
    if (run.values.instruct === undefined && saved) run.setValue("instruct", saved);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  React.useEffect(() => setSaved(instruct), [instruct, setSaved]);
  // A chosen clip would otherwise be sent along and replace the designed voice.
  const { reference, setReference } = run;
  React.useEffect(() => {
    if (reference) setReference(null);
  }, [reference, setReference]);
  return (
    <Studio
      left={
        <>
          <Panel title="Voice description" description="Say who is speaking and how. Required.">
            <OptionText
              run={run}
              name="instruct"
              label="Description"
              rows={3}
              placeholder="A calm, middle-aged man with a low voice, speaking slowly"
              suggestions={[
                { label: "Warm narrator", value: "A warm, middle-aged woman narrating slowly and clearly." },
                { label: "News reader", value: "A confident male news anchor speaking at a steady pace." },
                { label: "Cheerful", value: "A cheerful young woman speaking quickly with a bright tone." },
                { label: "温柔女声", value: "一位年轻女性，声音温柔，语速较慢。" },
              ]}
            />
          </Panel>
          <Script run={run} />
        </>
      }
      right={<Output run={run} missing={instruct.trim() ? [] : ["describe the voice"]} />}
      below={<Takes run={run} />}
    />
  );
};

const ui: FamilyUi = {
  title: "FireRedAudio",
  tagline: "Chinese and English speech: clone a voice from a clip, or describe the voice you want.",
  group: "expressive",
  sample: EXAMPLES[0].text,
  views: [
    { id: "clone", label: "Clone a voice", hint: "Speaks your text in the voice of a reference clip.", View: Clone },
    { id: "design", label: "Design a voice", hint: "Speaks your text in a voice made from a description.", View: Design },
  ],
};

export default ui;
