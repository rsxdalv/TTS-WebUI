// Audio8 TTS: speech in 11 languages, or in the voice of a reference clip. No inline tags are documented.
import React from "react";
import { OptionSelect, OptionSlider, Presets, useClaim } from "../kit";
import { CloneStudio, LongTextPanel, OptionPanel, SamplingPanel } from "../shared/clone";
import type { Run } from "../useRun";
import type { FamilyUi } from "../types";

const LANGUAGES = [
  ["en", "English"],
  ["zh", "Mandarin Chinese"],
  ["yue", "Cantonese"],
  ["ja", "Japanese"],
  ["ko", "Korean"],
  ["de", "German"],
  ["fr", "French"],
  ["es", "Spanish"],
  ["it", "Italian"],
  ["nl", "Dutch"],
  ["pl", "Polish"],
].map(([value, label]) => ({ value, label: `${label} (${value})` }));

const EXAMPLES = [
  { label: "English", text: "The ferry leaves at nine, so we have just enough time for one more coffee." },
  { label: "中文", text: "今天天气很好，我们下午一起去公园散步吧。" },
  { label: "廣東話", text: "你食咗飯未呀？不如我哋一齊去飲茶啦。" },
  { label: "日本語", text: "駅の近くに新しいパン屋ができたので、帰りに寄ってみます。" },
  { label: "한국어", text: "주말에는 가족과 함께 바닷가에 다녀올 생각이에요." },
  { label: "Deutsch", text: "Der Zug hat zehn Minuten Verspätung, wir sehen uns gleich am Bahnhof." },
  { label: "Français", text: "La boulangerie du coin sort ses premiers croissants à sept heures." },
  { label: "Español", text: "Esta tarde vamos a caminar por el casco antiguo antes de cenar." },
];

const Speak = ({ run }: { run: Run }) => {
  // A JSON array of file paths on the server's disk: a browser has nothing to put there.
  useClaim("multi_reference_cond");
  return (
    <CloneStudio
      run={run}
      text={{
        description: "The language follows the text. Long text is split into chunks and joined.",
        examples: EXAMPLES,
      }}
      referenceTitle="Voice to clone (optional)"
      referenceHint="Leave empty for plain speech. To clone, use a clean clip and type exactly the words spoken in it below. The clip is not saved."
      extra={
        run.reference && !run.refText.trim() ? (
          <div className="rounded-md border border-amber-300 p-3 text-sm text-amber-700">
            Cloning expects the exact words of the clip. Without them the voice may not follow it.
          </div>
        ) : null
      }
      controls={
        <>
          <OptionPanel run={run} names={["language", "temperature", "max_tokens"]} title="Delivery">
            <Presets
              run={run}
              presets={[
                { label: "Steady", values: { temperature: "0.6" } },
                { label: "Default", values: { temperature: undefined } },
                { label: "Lively", values: { temperature: "1" } },
              ]}
            />
            <OptionSelect
              run={run}
              name="language"
              label="Language hint"
              choices={LANGUAGES}
              hint="Only guides how Chinese script is normalized; leave it on default otherwise."
            />
            <OptionSlider
              run={run}
              name="max_tokens"
              label="Max semantic tokens"
              min={0}
              max={4096}
              step={16}
              hint="Caps the length of what is generated. 0 is the default."
            />
          </OptionPanel>
          <SamplingPanel
            run={run}
            ranges={{
              temperature: { min: 0.05, max: 1.95 },
              top_p: { min: 0.01, max: 1 },
              top_k: { min: 1, max: 100 },
            }}
          />
          <LongTextPanel run={run} />
        </>
      }
    />
  );
};

const ui: FamilyUi = {
  title: "Audio8 TTS",
  tagline: "Compact, expressive speech in eleven languages, with quick voice cloning from a short sample.",
  group: "clone",
  sample: "Audio8 speaks eleven languages, and with a short clip and its words it can borrow a voice.",
  views: [{ id: "speak", label: "Speak", View: Speak }],
};

export default ui;
