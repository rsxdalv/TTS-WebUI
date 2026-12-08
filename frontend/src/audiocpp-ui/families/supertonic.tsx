// Supertonic 3: ten preset voices picked by the voice_id option; the language is not a request option.
import React from "react";
import {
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
import { LongText, Note } from "../shared/preset";
import type { Run } from "../useRun";
import type { FamilyUi } from "../types";

/** "F2" -> female preset 2, "M1" -> male preset 1. */
const describe = (id: string) => {
  const female = id.startsWith("F");
  return {
    label: `${female ? "♀" : "♂"} ${female ? "Female" : "Male"} ${id.slice(1)}`,
    group: female ? "Female voices" : "Male voices",
  };
};

const EXAMPLES = [
  { label: "English", text: "Supertonic runs on your own machine and answers almost before you finish asking." },
  { label: "Español", text: "El tren sale en diez minutos, así que todavía tenemos tiempo para un café." },
  { label: "Français", text: "La bibliothèque ouvre à neuf heures et ferme quand le dernier lecteur s'en va." },
  { label: "Deutsch", text: "Heute Abend wird es kühl, nimm lieber eine Jacke mit." },
  { label: "한국어", text: "오늘은 날씨가 정말 좋아서 산책하기에 딱 좋아요." },
  { label: "日本語", text: "駅の近くに新しいパン屋さんができたので、行ってみませんか。" },
];

const Speak = ({ run }: { run: Run }) => (
  <Studio
    left={
      <>
        <TextPanel run={run} description="Write in any of the 31 languages." rows={8} examples={EXAMPLES} />
        <VoicePicker run={run} describe={describe} description="Ten preset voices, five of each." />
      </>
    }
    right={
      <>
        <Panel title="Delivery">
          <OptionSlider run={run} name="speed" label="Speed" min={0.5} max={2} />
          <div className="flex flex-col gap-2">
            <span className="text-sm font-medium">Quality</span>
            <Presets
              run={run}
              presets={[
                { label: "Draft", title: "4 denoising steps", values: { num_inference_steps: "4" } },
                { label: "Standard", title: "8 steps, the default", values: { num_inference_steps: undefined } },
                { label: "Fine", title: "16 denoising steps", values: { num_inference_steps: "16" } },
              ]}
            />
          </div>
          <OptionSlider
            run={run}
            name="num_inference_steps"
            label="Denoising steps"
            hint="More steps take longer."
            min={1}
            max={32}
          />
          <SeedField run={run} />
        </Panel>
        <LongText run={run} />
        <MoreOptions run={run} />
        <GenerateBar run={run} />
        <OutputPanel run={run} />
        <Note>There is no language setting: the model gets only the text. Pronunciation per language is not checked.</Note>
      </>
    }
    below={<Takes run={run} />}
  />
);

const ui: FamilyUi = {
  title: "Supertonic 3",
  tagline: "Fast on-device speech in 31 languages with ten preset voices.",
  group: "preset",
  sample: "Supertonic runs on your own machine and answers almost before you finish asking.",
  views: [{ id: "speak", label: "Speak", View: Speak }],
};

export default ui;
