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
  useClaim,
} from "../kit";
import { LongText, Note } from "../shared/preset";
import type { Run } from "../useRun";
import type { FamilyUi } from "../types";

/** The language frontends audio.cpp has for MagpieTTS, each with a sentence to try. */
const LANGUAGES: { code: string; label: string; sample: string }[] = [
  {
    code: "en",
    label: "English",
    sample: "The production coordinator reviewed the overnight audio report and sent one clear update.",
  },
  {
    code: "de",
    label: "German",
    sample: "Das Team überprüfte am Morgen die Aufzeichnungen und bereitete einen kurzen Bericht vor.",
  },
  {
    code: "es",
    label: "Spanish",
    sample: "El equipo revisó las grabaciones por la mañana y preparó un breve informe.",
  },
  {
    code: "fr",
    label: "French",
    sample: "L’équipe a écouté les enregistrements ce matin et a préparé un court rapport.",
  },
  {
    code: "it",
    label: "Italian",
    sample: "Stamattina la squadra ha controllato le registrazioni e ha preparato un breve resoconto.",
  },
  {
    code: "pt-BR",
    label: "Portuguese (Brazil)",
    sample: "A equipe revisou as gravações pela manhã e preparou um relatório curto.",
  },
  { code: "ar-MSA", label: "Arabic (Standard)", sample: "راجع الفريق التسجيلات في الصباح وأعد تقريرا قصيرا." },
  { code: "ar-SA", label: "Arabic (Saudi)", sample: "الفريق راجع التسجيلات الصباح وجهز تقرير قصير." },
  { code: "ar-AE", label: "Arabic (Emirati)", sample: "الفريق راجع التسجيلات الصبح وجهز تقرير قصير." },
  { code: "hi", label: "Hindi", sample: "टीम ने सुबह रिकॉर्डिंग की जाँच की और एक छोटी रिपोर्ट तैयार की।" },
  { code: "ko", label: "Korean", sample: "팀은 아침에 녹음을 확인하고 짧은 보고서를 준비했습니다." },
  { code: "vi", label: "Vietnamese", sample: "Buổi sáng, cả nhóm đã nghe lại bản ghi âm và chuẩn bị một báo cáo ngắn." },
  { code: "zh", label: "Chinese", sample: "团队今天早上检查了录音，并准备了一份简短的报告。" },
];

const VOICE_GENDER: Record<string, string> = { Aria: "♀", Sofia: "♀", Jason: "♂", John: "♂", Leo: "♂" };

const describe = (id: string) => ({ label: VOICE_GENDER[id] ? `${id} ${VOICE_GENDER[id]}` : id });

/** Picking a language also swaps the sample text, unless the text is the person's own. */
const Language = ({ run }: { run: Run }) => {
  useClaim("language");
  if (!run.option("language")) return null;
  const picked = typeof run.values.language === "string" ? run.values.language : "en";
  const pick = (code: string) => {
    run.setValue("language", code === "en" ? undefined : code);
    const own = run.text.trim() !== "" && !LANGUAGES.some((l) => l.sample === run.text);
    const sample = LANGUAGES.find((l) => l.code === code)?.sample;
    if (!own && sample) run.setText(sample);
  };
  return (
    <Panel
      title="Language"
      description="Must match the language of the text. Your own text is kept when you switch."
    >
      <Chips items={LANGUAGES.map((l) => ({ label: l.label, value: l.code }))} onPick={pick} active={picked} />
    </Panel>
  );
};

const Speak = ({ run }: { run: Run }) => (
  <Studio
    left={
      <>
        <Language run={run} />
        <TextPanel run={run} rows={7} />
        <VoicePicker run={run} describe={describe} description="Five packaged speakers; there is no voice cloning." />
      </>
    }
    right={
      <>
        <Panel title="Delivery">
          <Presets
            run={run}
            presets={[
              { label: "Steady", values: { temperature: "0.3" } },
              { label: "Default", values: { temperature: undefined } },
              { label: "Lively", values: { temperature: "0.9" } },
            ]}
          />
          <OptionSlider run={run} name="temperature" label="Temperature" min={0} max={1.5} />
          <OptionSlider run={run} name="top_k" label="Top K" min={1} max={200} step={1} />
          <OptionSlider run={run} name="guidance_scale" label="Guidance scale" min={0} max={5} step={0.1} />
          <SeedField run={run} />
        </Panel>
        <LongText run={run} maxChunk={600} />
        <Note>
          Long text is split at 300 characters (100 for Chinese and Korean). Japanese is in NVIDIA’s model but not in
          this runtime.
        </Note>
        <MoreOptions run={run} />
        <GenerateBar run={run} />
        <OutputPanel run={run} />
      </>
    }
    below={<Takes run={run} />}
  />
);

const ui: FamilyUi = {
  title: "MagpieTTS Multilingual",
  tagline: "NVIDIA’s 357M multilingual speech model with five packaged voices in eleven languages.",
  group: "preset",
  sample: LANGUAGES[0].sample,
  views: [{ id: "speak", label: "Speak", View: Speak }],
};

export default ui;
