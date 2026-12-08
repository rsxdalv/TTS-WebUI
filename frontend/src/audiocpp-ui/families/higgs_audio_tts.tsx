// Higgs Audio v3 TTS. Its docs list no inline control tags, so the page offers none.
import React from "react";
import {
  GenerateBar,
  MoreOptions,
  OptionSlider,
  OptionToggle,
  OutputPanel,
  Panel,
  Presets,
  ReferencePanel,
  SeedField,
  Studio,
  Takes,
  TextPanel,
  useClaim,
} from "../kit";
import { LengthNote, LongFormPanel } from "../shared/expressive";
import type { Run } from "../useRun";
import type { FamilyUi } from "../types";

const EXAMPLES = [
  { label: "English", text: "Welcome back. Today we are looking at how a small idea turned into a very large project." },
  { label: "Spanish", text: "Bienvenidos de nuevo. Hoy veremos cómo una idea pequeña se convirtió en un gran proyecto." },
  { label: "German", text: "Willkommen zurück. Heute sehen wir, wie aus einer kleinen Idee ein großes Projekt wurde." },
  { label: "Japanese", text: "おかえりなさい。今日は、小さなアイデアが大きなプロジェクトになるまでをご紹介します。" },
  { label: "Chinese", text: "欢迎回来。今天我们来看看一个小小的想法是怎样变成一个大项目的。" },
];

/**
 * Streaming options do nothing for a saved clip, and the docs say audio sampling ignores the repetition penalty:
 * none of the three gets a field.
 */
const useHidden = () => useClaim("stream_frames_per_event", "stream_chunk_policy", "repetition_penalty");

const Voice = ({ run }: { run: Run }) => (
  <ReferencePanel
    run={run}
    title="Voice to clone"
    hint="Optional: 6 to 30 seconds of clean speech. Without a clip the model picks a voice itself. Adding what the clip says is worth it. The clip is not saved."
  />
);

const Sampling = ({ run }: { run: Run }) => (
  <Panel title="Delivery">
    <Presets
      run={run}
      presets={[
        { label: "Steady", values: { temperature: "0.5" } },
        { label: "Default", values: { temperature: undefined } },
        { label: "Lively", values: { temperature: "1" } },
      ]}
    />
    <OptionSlider run={run} name="temperature" label="Temperature" min={0.05} max={2} />
    <OptionSlider run={run} name="top_p" label="Top-p" min={0.05} max={1} />
    <OptionSlider run={run} name="top_k" label="Top-k" min={0} max={100} step={1} />
    <SeedField run={run} />
  </Panel>
);

const Speak = ({ run }: { run: Run }) => {
  useHidden();
  return (
    <Studio
      left={
        <>
          <TextPanel
            run={run}
            description="Write in almost any language: the model works out which one it is."
            rows={6}
            examples={EXAMPLES}
          />
          <Voice run={run} />
        </>
      }
      right={
        <>
          <Sampling run={run} />
          <MoreOptions run={run} />
          <GenerateBar run={run} />
          <OutputPanel run={run} />
        </>
      }
      below={<Takes run={run} />}
    />
  );
};

const LongRead = ({ run }: { run: Run }) => {
  useHidden();
  return (
    <Studio
      left={
        <>
          <TextPanel
            run={run}
            title="Script"
            description="Paste an article or a chapter. It is read in pieces and joined into one clip."
            rows={16}
          />
          <LengthNote run={run} />
          <Voice run={run} />
        </>
      }
      right={
        <>
          <LongFormPanel
            run={run}
            description="Without a reference clip, the voice of the first piece carries over to the rest."
          >
            <OptionToggle
              run={run}
              name="allow_incomplete_generation"
              label="Keep cut-off audio"
              hint="If a piece hits the token limit, return it with a warning instead of failing. It may end in silence or noise."
            />
          </LongFormPanel>
          <Sampling run={run} />
          <MoreOptions run={run} />
          <GenerateBar run={run} label="Read it" />
          <OutputPanel run={run} />
        </>
      }
      below={<Takes run={run} />}
    />
  );
};

const ui: FamilyUi = {
  title: "Higgs Audio v3 TTS",
  tagline: "Expressive speech in 100+ languages, with voice cloning from a short clip and long-form reading.",
  group: "expressive",
  sample:
    "Higgs Audio reads in more than a hundred languages. Give it a short clip and it speaks in that voice, or leave the clip out and let it choose one.",
  views: [
    { id: "speak", label: "Speak", View: Speak },
    {
      id: "long",
      label: "Long read",
      hint: "For longer scripts: chunking controls and a length estimate.",
      View: LongRead,
    },
  ],
};

export default ui;
