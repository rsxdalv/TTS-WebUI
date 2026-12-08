// Voxtral 4B TTS: twenty embedded preset voices (the voice_id option), no cloning.
import React from "react";
import {
  Chips,
  GenerateBar,
  MoreOptions,
  OptionSlider,
  OutputPanel,
  Panel,
  Presets,
  SeedField,
  Studio,
  Takes,
  TextPanel,
  VoicePicker,
} from "../kit";
import { LongText, Note, splitVoice } from "../shared/preset";
import type { Run } from "../useRun";
import type { FamilyUi } from "../types";

const LANGUAGE: Record<string, string> = {
  pt: "Portuguese",
  nl: "Dutch",
  it: "Italian",
  fr: "French",
  es: "Spanish",
  de: "German",
  ar: "Arabic",
  hi: "Hindi",
};

/** "casual_female" is a general preset; "fr_male" belongs to a language. */
const describe = (id: string) => {
  const { base, gender } = splitVoice(id);
  const language = LANGUAGE[id.split("_")[0]];
  return language
    ? { label: `${language} ${gender}`, group: language }
    : { label: `${base} ${gender}`, group: "General" };
};

/** A line in a language together with a preset made for it. */
const SAMPLES = [
  { label: "English", voice: "neutral_female", text: "The next train leaves in ten minutes." },
  { label: "French", voice: "fr_female", text: "Le prochain train part dans dix minutes." },
  { label: "German", voice: "de_male", text: "Der nächste Zug fährt in zehn Minuten ab." },
  { label: "Spanish", voice: "es_female", text: "El próximo tren sale en diez minutos." },
  { label: "Italian", voice: "it_male", text: "Il prossimo treno parte tra dieci minuti." },
  { label: "Portuguese", voice: "pt_female", text: "O próximo comboio parte daqui a dez minutos." },
  { label: "Dutch", voice: "nl_male", text: "De volgende trein vertrekt over tien minuten." },
  { label: "Hindi", voice: "hi_female", text: "अगली ट्रेन दस मिनट में रवाना होगी।" },
  { label: "Arabic", voice: "ar_male", text: "يغادر القطار التالي بعد عشر دقائق." },
];

const Speak = ({ run }: { run: Run }) => (
  <Studio
    left={
      <>
        <TextPanel run={run} description="What Voxtral should say." rows={8} />
        <Panel title="Try a language" description="Sets a short line and a voice made for that language.">
          <Chips
            items={SAMPLES.map((s) => ({ label: s.label, value: s.label, title: s.text }))}
            active={SAMPLES.find((s) => s.text === run.text)?.label}
            onPick={(label) => {
              const s = SAMPLES.find((x) => x.label === label)!;
              run.setText(s.text);
              run.setValue("voice_id", s.voice);
            }}
          />
        </Panel>
        <VoicePicker run={run} description="Five general presets, then voices by language." describe={describe} />
        <Note>
          Preset voices only: the released checkpoint cannot clone from a clip. The model and its voices are licensed CC
          BY-NC 4.0, so not for commercial use.
        </Note>
      </>
    }
    right={
      <>
        <Panel title="Acoustics" description="More steps take longer. Guidance shapes the sound, not the words.">
          <Presets
            run={run}
            presets={[
              { label: "Faster", values: { num_inference_steps: "4" } },
              { label: "Reference", title: "The released settings", values: { num_inference_steps: undefined } },
              { label: "More steps", values: { num_inference_steps: "12" } },
            ]}
          />
          <OptionSlider run={run} name="num_inference_steps" label="Flow steps" min={1} max={20} />
          <OptionSlider run={run} name="guidance_scale" label="Guidance scale" min={0} max={3} step={0.1} />
          <OptionSlider
            run={run}
            name="max_tokens"
            label="Max frames per chunk"
            hint="One frame is 80 ms, so 2048 frames is about 2.7 minutes."
            min={64}
            max={4096}
            step={64}
          />
          <SeedField run={run} />
        </Panel>
        <LongText run={run} />
        <MoreOptions run={run} />
        <GenerateBar run={run} />
        <OutputPanel run={run} />
      </>
    }
    below={<Takes run={run} />}
  />
);

const ui: FamilyUi = {
  title: "Voxtral 4B TTS",
  tagline: "Mistral's large preset-voice speech model, with twenty voices for nine languages. Non-commercial license.",
  group: "preset",
  sample: "Paris is a beautiful city, and it sounds even better when somebody tells you about it.",
  views: [{ id: "speak", label: "Speak", View: Speak }],
};

export default ui;
