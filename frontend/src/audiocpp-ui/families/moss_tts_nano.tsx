// MOSS-TTS-Nano: speech from text alone, or in the voice of a reference clip. It samples twice (audio tokens and the
// text gate), so the two sets of controls are separate cards.
import React from "react";
import { OptionSlider, Presets } from "../kit";
import { CloneStudio, LongTextPanel, OptionPanel, SamplingPanel } from "../shared/clone";
import type { Run } from "../useRun";
import type { FamilyUi } from "../types";

const EXAMPLES = [
  { label: "English", text: "This is a very small model, so it starts quickly and keeps up with you." },
  { label: "中文", text: "这是一个很小的语音模型，启动很快，也能用多种语言说话。" },
  { label: "日本語", text: "これはとても小さな音声モデルです。いくつもの言語で話せます。" },
  { label: "Español", text: "Este es un modelo muy pequeño que habla varios idiomas." },
  { label: "Deutsch", text: "Dieses sehr kleine Modell spricht mehrere Sprachen." },
  { label: "Français", text: "Ce tout petit modèle parle plusieurs langues." },
];

const Speak = ({ run }: { run: Run }) => (
  <CloneStudio
    run={run}
    text={{
      description: "There is no language setting: the model follows the language of the text.",
      examples: EXAMPLES,
    }}
    referenceTitle="Voice to clone (optional)"
    referenceHint="Leave it empty to speak from the text alone, or add a short clip of clean speech to clone that voice. The clip is not saved."
    controls={
      <>
        <SamplingPanel
          run={run}
          title="Audio sampling"
          description="How the sound itself is picked."
          ranges={{ temperature: { max: 3 }, repetition_penalty: { min: 0.5, max: 2 } }}
        />
        <OptionPanel
          run={run}
          names={["text_temperature", "text_top_p", "text_top_k"]}
          title="Text sampling"
          description="A second sampler of the model, on the text side of each step. Separate from the audio sampling above."
        >
          <OptionSlider run={run} name="text_temperature" label="Text temperature" min={0.05} max={3} />
          <OptionSlider run={run} name="text_top_p" label="Text top P" min={0} max={1} step={0.01} />
          <OptionSlider run={run} name="text_top_k" label="Text top K" min={0} max={200} step={1} />
        </OptionPanel>
        <OptionPanel
          run={run}
          names={["max_tokens"]}
          title="Length limit"
          description="Audio frames each chunk may use. If the end of a sentence goes missing, raise this or shorten the chunks."
        >
          <Presets
            run={run}
            presets={[
              { label: "Default", values: { max_tokens: undefined } },
              { label: "Longer", values: { max_tokens: "600" } },
            ]}
          />
          <OptionSlider run={run} name="max_tokens" label="Max frames per chunk" min={50} max={1200} step={10} />
        </OptionPanel>
        <LongTextPanel run={run} />
      </>
    }
  />
);

const ui: FamilyUi = {
  title: "MOSS-TTS-Nano",
  tagline: "A very small multilingual model that speaks from text alone or clones a voice from a short clip.",
  group: "clone",
  sample: "MOSS-TTS-Nano is a compact speech model. Give it a short recording and it will try to speak in that voice.",
  views: [{ id: "speak", label: "Speak", View: Speak }],
};

export default ui;
