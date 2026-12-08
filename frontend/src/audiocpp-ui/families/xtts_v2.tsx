// XTTS v2: clone a voice from a clip and have it speak any of 17 languages. It has no built-in voice, so the
// reference clip is required (the server refuses a request without one) and it takes no transcript.
import React from "react";
import { Chips, Panel, Presets, useClaim } from "../kit";
import { CloneStudio, LongTextPanel, OptionPanel, SamplingPanel } from "../shared/clone";
import type { Run } from "../useRun";
import type { FamilyUi } from "../types";

/** Language code (as XTTS wants it) to its name and a sentence to try it with. */
const LANGUAGES: Record<string, [string, string]> = {
  en: ["English", "Hello! This is a cloned voice, reading a short sentence in English."],
  es: ["Spanish", "¡Hola! Esta es una voz clonada que lee una frase corta en español."],
  fr: ["French", "Bonjour ! Ceci est une voix clonée qui lit une courte phrase en français."],
  de: ["German", "Hallo! Dies ist eine geklonte Stimme, die einen kurzen Satz auf Deutsch vorliest."],
  it: ["Italian", "Ciao! Questa è una voce clonata che legge una breve frase in italiano."],
  pt: ["Portuguese", "Olá! Esta é uma voz clonada que lê uma frase curta em português."],
  pl: ["Polish", "Cześć! To jest sklonowany głos, który czyta krótkie zdanie po polsku."],
  tr: ["Turkish", "Merhaba! Bu, Türkçe kısa bir cümle okuyan klonlanmış bir ses."],
  ru: ["Russian", "Здравствуйте! Это клонированный голос, читающий короткое предложение по-русски."],
  nl: ["Dutch", "Hallo! Dit is een gekloonde stem die een korte zin in het Nederlands voorleest."],
  cs: ["Czech", "Dobrý den! Toto je naklonovaný hlas, který čte krátkou větu v češtině."],
  ar: ["Arabic", "مرحباً! هذا صوت مستنسخ يقرأ جملة قصيرة باللغة العربية."],
  "zh-cn": ["Chinese", "你好！这是一个克隆的声音，正在朗读一句简短的中文。"],
  hu: ["Hungarian", "Üdvözlöm! Ez egy klónozott hang, amely egy rövid mondatot olvas fel magyarul."],
  ko: ["Korean", "안녕하세요! 이것은 한국어로 짧은 문장을 읽는 복제된 목소리입니다."],
  ja: ["Japanese", "こんにちは！これは日本語の短い文を読み上げる、複製された声です。"],
  hi: ["Hindi", "नमस्ते! यह एक क्लोन की गई आवाज़ है जो हिंदी में एक छोटा वाक्य पढ़ रही है।"],
};

const SAMPLES = Object.values(LANGUAGES).map(([, sample]) => sample);

/** The language as buttons. Picking one also swaps the example sentence, never a text the user wrote. */
const LanguagePanel = ({ run }: { run: Run }) => {
  useClaim("language");
  const o = run.option("language");
  if (!o) return null;
  const codes = run.model.languages?.length ? run.model.languages : Object.keys(LANGUAGES);
  const pick = (code: string) => {
    run.setValue("language", code);
    const sample = LANGUAGES[code]?.[1];
    if (sample && (!run.text.trim() || SAMPLES.includes(run.text))) run.setText(sample);
  };
  return (
    <Panel
      title="Language"
      description="The language of the text. The voice of your clip carries over, whatever language it speaks."
    >
      <Chips
        items={codes.map((c) => ({ label: LANGUAGES[c]?.[0] ?? c, value: c, title: c }))}
        active={String(run.values.language ?? o.default ?? "en")}
        onPick={pick}
      />
    </Panel>
  );
};

const Clone = ({ run }: { run: Run }) => {
  // The kit lets a speech model run without a clip; XTTS cannot.
  const guarded: Run =
    run.takesReference && !run.reference
      ? { ...run, blockers: [...run.blockers, "choose a reference voice"] }
      : run;
  return (
    <CloneStudio
      run={guarded}
      text={{ description: "What the cloned voice should say, written in the language picked on the right." }}
      referenceTitle="Voice to clone"
      referenceHint="Required: XTTS has no voice of its own. Use 6 to 30 seconds of one person speaking clearly, without music or noise. No transcript needed, and the clip is not saved."
      generateLabel="Speak in this voice"
      controls={
        <>
          <LanguagePanel run={run} />
          <OptionPanel run={run} names={["temperature"]} title="Delivery">
            <Presets
              run={run}
              presets={[
                { label: "Steady", title: "Temperature 0.5", values: { temperature: "0.5" } },
                { label: "Official", title: "The model's defaults", values: { temperature: undefined } },
                { label: "Lively", title: "Temperature 0.9", values: { temperature: "0.9" } },
              ]}
            />
          </OptionPanel>
          <SamplingPanel
            run={run}
            description="The defaults are XTTS's official ones. Its repetition penalty is high on purpose."
            ranges={{ repetition_penalty: { min: 1, max: 20, step: 0.5 } }}
          />
          <LongTextPanel run={run} />
        </>
      }
    />
  );
};

const ui: FamilyUi = {
  title: "XTTS v2",
  tagline: "Clones a voice from a short clip and speaks with it in 17 languages.",
  group: "clone",
  sample: LANGUAGES.en[1],
  views: [{ id: "clone", label: "Clone", View: Clone }],
};

export default ui;
