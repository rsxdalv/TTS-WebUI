// M5-TTS 50M VoiceClone: speaks in the voice of a reference clip, which needs its exact transcript.
import React from "react";
import { Chips, OptionSelect, OptionSlider, useClaim } from "../kit";
import { CloneStudio, LongTextPanel, OptionPanel, SamplingPanel } from "../shared/clone";
import type { Run } from "../useRun";
import type { FamilyUi } from "../types";

const LANGUAGES = [
  { value: "zh", label: "Chinese (Mandarin)", text: "今天天气很好，我们一起去公园散步吧。" },
  { value: "yue", label: "Cantonese", text: "今日天氣好好，我哋一齊去公園行下啦。" },
  { value: "zh-Sichuan", label: "Sichuanese", text: "今天天气巴适得很，我们一路去公园耍嘛。" },
  { value: "en", label: "English", text: "The weather is lovely today, so let us take a walk in the park." },
  { value: "de", label: "German", text: "Heute ist das Wetter schön, lass uns im Park spazieren gehen." },
  { value: "fr", label: "French", text: "Il fait beau aujourd'hui, allons nous promener dans le parc." },
  { value: "ja", label: "Japanese", text: "今日はいい天気なので、公園を散歩しましょう。" },
  { value: "ko", label: "Korean", text: "오늘은 날씨가 좋으니 공원에서 산책해요." },
];

/**
 * The platform marks the transcript "optional", but the VoiceClone checkpoint needs both the clip and its words,
 * so the page asks for them itself.
 */
const strict = (run: Run): Run => {
  if (/custom/i.test(run.model.id)) return run;
  const blockers = [...run.blockers];
  if (!run.reference) blockers.push("choose a reference clip");
  if (!run.refText.trim()) blockers.push("write what the reference clip says");
  return { ...run, model: { ...run.model, reference_text: "required" }, blockers };
};

const Clone = ({ run }: { run: Run }) => {
  // voice_id is the trained speaker of the CustomVoice checkpoint, a separate model.
  useClaim("voice_id");
  const language = typeof run.values.language === "string" ? run.values.language : "";
  return (
    <CloneStudio
      run={strict(run)}
      text={{
        description:
          "Chinese and English numbers and symbols are normalised for you; for other languages write them out in words.",
      }}
      referenceHint="Required: a clean recording of the voice and, below it, exactly what is said. The clip is not saved."
      extra={
        <OptionPanel
          run={run}
          names={["language"]}
          title="Language"
          description="Dialects are picked here too. Cantonese text is not converted to traditional characters."
        >
          <OptionSelect run={run} name="language" label="Language" choices={LANGUAGES} />
          <div className="flex flex-col gap-1">
            <span className="text-xs text-muted-foreground">Try a sentence</span>
            <Chips
              items={LANGUAGES.map((l) => ({ label: l.label, value: l.value, title: l.text }))}
              active={language}
              onPick={(code) => {
                run.setValue("language", code);
                run.setText(LANGUAGES.find((l) => l.value === code)!.text);
              }}
            />
          </div>
        </OptionPanel>
      }
      controls={
        <>
          <SamplingPanel
            run={run}
            description="The seed is 2026 unless you set one; -1 draws a random seed."
            ranges={{ top_k: { min: 1, max: 100 } }}
          />
          <OptionPanel run={run} names={["max_tokens"]} title="Length limit">
            <OptionSlider
              run={run}
              name="max_tokens"
              label="Most frames per chunk"
              min={1}
              max={2000}
              step={1}
              hint="12.5 frames are one second of audio: 500 allows 40 s."
            />
          </OptionPanel>
          <LongTextPanel run={run} />
        </>
      }
      generateLabel="Speak in this voice"
    />
  );
};

const ui: FamilyUi = {
  title: "M5-TTS",
  tagline: "Small voice cloning in Mandarin, Cantonese, Sichuanese, English, German, French, Japanese and Korean.",
  group: "clone",
  sample: "The weather is lovely today, so let us take a walk in the park.",
  views: [{ id: "clone", label: "Clone", View: Clone }],
};

export default ui;
