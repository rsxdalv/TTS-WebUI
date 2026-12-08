// Confucius4-TTS: one reference voice, spoken in any of 14 languages. The model's own default language is Chinese,
// so the target language is picked first and is always sent.
import React from "react";
import {
  Chips,
  GenerateBar,
  MoreOptions,
  OptionSelect,
  OptionSlider,
  OutputPanel,
  Panel,
  ReferencePanel,
  Studio,
  Takes,
  TextPanel,
  useClaim,
} from "../kit";
import { LengthNote, SamplingPanel } from "../shared/expressive";
import type { Run } from "../useRun";
import type { FamilyUi } from "../types";

const LANGUAGES: { code: string; label: string; line: string }[] = [
  { code: "en", label: "English", line: "The same voice can carry on in another language without a new recording." },
  { code: "zh", label: "Chinese", line: "同一个声音，不需要重新录音，就可以用另一种语言继续说下去。" },
  { code: "ja", label: "Japanese", line: "同じ声のまま、録り直さずに別の言語で話し続けることができます。" },
  { code: "ko", label: "Korean", line: "새로 녹음하지 않아도 같은 목소리로 다른 언어를 이어서 말할 수 있습니다." },
  { code: "de", label: "German", line: "Dieselbe Stimme kann ohne neue Aufnahme in einer anderen Sprache weitersprechen." },
  { code: "fr", label: "French", line: "La même voix peut continuer dans une autre langue, sans nouvel enregistrement." },
  { code: "es", label: "Spanish", line: "La misma voz puede seguir en otro idioma sin necesidad de grabar de nuevo." },
  { code: "id", label: "Indonesian", line: "Suara yang sama bisa melanjutkan dalam bahasa lain tanpa rekaman baru." },
  { code: "it", label: "Italian", line: "La stessa voce può continuare in un'altra lingua senza una nuova registrazione." },
  { code: "th", label: "Thai", line: "เสียงเดิมสามารถพูดต่อเป็นภาษาอื่นได้โดยไม่ต้องอัดเสียงใหม่" },
  { code: "pt", label: "Portuguese", line: "A mesma voz pode continuar em outro idioma sem uma nova gravação." },
  { code: "ru", label: "Russian", line: "Тот же голос может продолжить на другом языке без новой записи." },
  { code: "ms", label: "Malay", line: "Suara yang sama boleh terus bercakap dalam bahasa lain tanpa rakaman baharu." },
  { code: "vi", label: "Vietnamese", line: "Cùng một giọng nói có thể tiếp tục bằng ngôn ngữ khác mà không cần thu âm lại." },
];

const LanguagePanel = ({ run }: { run: Run }) => {
  useClaim("language");
  const has = !!run.option("language");
  const picked = typeof run.values.language === "string" ? run.values.language : "";
  const { setValue } = run;
  React.useEffect(() => {
    if (has && !picked) setValue("language", "en");
  }, [has, picked, setValue]);
  if (!has) return null;
  const choose = (code: string) => {
    // A sample line follows the language; text of your own is left alone.
    if (!run.text.trim() || LANGUAGES.some((l) => l.line === run.text))
      run.setText(LANGUAGES.find((l) => l.code === code)!.line);
    setValue("language", code);
  };
  return (
    <Panel
      title="Target language"
      description="The language of the text. The reference clip may be in a different one."
    >
      <Chips
        items={LANGUAGES.map((l) => ({ label: l.label, value: l.code, title: l.code }))}
        onPick={choose}
        active={picked || "en"}
      />
    </Panel>
  );
};

const Reference = ({ run }: { run: Run }) => (
  <ReferencePanel run={run} hint="6 to 30 seconds of clean speech, in any language. No transcript is needed. The clip is not saved." />
);

/** Segments here are counted in text tokens, so this is not the shared long-text card. */
const SegmentPanel = ({ run }: { run: Run }) => (
  <Panel title="Segments" description="A long text is spoken in pieces that are then joined.">
    <OptionSlider run={run} name="text_chunk_size" label="Segment size (text tokens)" min={10} max={300} step={5} />
    <OptionSelect
      run={run}
      name="text_chunk_mode"
      label="Where to cut"
      choices={[
        { value: "default", label: "The model's own segments" },
        { value: "tag_aware", label: "Keep tags with their text" },
        { value: "japanese", label: "Japanese" },
        { value: "endline", label: "One segment per line" },
      ]}
    />
    <OptionSlider run={run} name="cross_fade_duration_sec" label="Cross-fade (s)" min={0} max={1} />
    <OptionSlider run={run} name="edge_fade_duration_sec" label="Edge fade (s)" min={0} max={1} />
    <OptionSlider run={run} name="edge_pad_duration_sec" label="Edge silence (s)" min={0} max={1} />
    <OptionSlider run={run} name="max_tokens" label="Max sequence length" min={100} max={1520} step={10} />
  </Panel>
);

const Render = ({ run }: { run: Run }) => (
  <Panel title="Rendering">
    <OptionSlider run={run} name="num_inference_steps" label="Flow steps" min={1} max={60} hint="More steps take longer." />
    <OptionSlider run={run} name="guidance_scale" label="Guidance" min={0} max={2} />
  </Panel>
);

const Sampling = ({ run }: { run: Run }) => (
  <SamplingPanel
    run={run}
    temperature={{ min: 0.05, max: 2 }}
    topK={{ min: 1, max: 100 }}
    repetition={{ min: 1, max: 20, step: 0.5 }}
  >
    <OptionSlider run={run} name="num_beams" label="Beams" min={1} max={8} />
  </SamplingPanel>
);

const Speak = ({ run }: { run: Run }) => (
  <Studio
    left={
      <>
        <LanguagePanel run={run} />
        <TextPanel run={run} rows={6} placeholder="Text in the target language..." />
        <Reference run={run} />
      </>
    }
    right={
      <>
        <GenerateBar run={run} />
        <OutputPanel run={run} />
        <Render run={run} />
        <Sampling run={run} />
        <MoreOptions run={run} />
      </>
    }
    below={<Takes run={run} />}
  />
);

const LongRead = ({ run }: { run: Run }) => (
  <Studio
    left={
      <>
        <LanguagePanel run={run} />
        <TextPanel run={run} title="Script" rows={16} placeholder="Paste a long text in the target language..." />
        <LengthNote run={run} />
        <Reference run={run} />
      </>
    }
    right={
      <>
        <GenerateBar run={run} label="Read it" />
        <OutputPanel run={run} />
        <SegmentPanel run={run} />
        <MoreOptions run={run} />
      </>
    }
    below={<Takes run={run} />}
  />
);

const ui: FamilyUi = {
  title: "Confucius4-TTS",
  tagline: "Clone a voice from a short clip and have it speak any of 14 languages.",
  group: "expressive",
  sample: LANGUAGES[0].line,
  views: [
    { id: "speak", label: "Cross-lingual clone", View: Speak },
    { id: "long", label: "Long read", View: LongRead },
  ],
};

export default ui;
