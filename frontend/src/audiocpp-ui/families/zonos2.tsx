import React from "react";
import {
  GenerateBar,
  MoreOptions,
  OptionSelect,
  OptionSlider,
  OptionText,
  OptionToggle,
  OutputPanel,
  Panel,
  Presets,
  ReferencePanel,
  Studio,
  Takes,
  TextPanel,
  useClaim,
} from "../kit";
import { LengthNote, SamplingPanel } from "../shared/expressive";
import type { Run } from "../useRun";
import type { FamilyUi } from "../types";

const EXAMPLES = [
  {
    label: "English",
    text: "The harbour was quiet at dawn, and for a while the only sound was the water against the hulls.",
  },
  { label: "French", text: "Le port était calme à l'aube, et l'on n'entendait que l'eau contre les coques." },
  { label: "German", text: "Der Hafen war im Morgengrauen still, nur das Wasser schlug leise gegen die Boote." },
  { label: "Japanese", text: "夜明けの港は静かで、聞こえるのは船に当たる水の音だけでした。" },
];

const Voice = ({ run }: { run: Run }) => (
  <>
    <ReferencePanel
      run={run}
      title="Voice to clone"
      hint="Optional: a few seconds of speech. Without a clip the model picks a voice of its own. The clip is not saved."
    />
    <Panel title="Delivery" description="The first two settings apply only when you give a voice clip.">
      <Presets
        run={run}
        presets={[
          { label: "Accurate", title: "Stays close to the clip (the model's default)", values: { accurate_mode: undefined } },
          { label: "Expressive", title: "Freer delivery", values: { accurate_mode: false } },
        ]}
      />
      <OptionToggle run={run} name="accurate_mode" label="Accurate mode" />
      <OptionToggle
        run={run}
        name="clean_speaker_background"
        label="The clip is clean"
        hint="Off tells the model the clip has background noise."
      />
      <OptionSlider
        run={run}
        name="speaking_rate_bucket"
        label="Speaking rate step"
        min={0}
        max={7}
        step={1}
        hint="Leave unset for the model's own pace."
      />
    </Panel>
  </>
);

const Result = ({ run }: { run: Run }) => (
  <>
    <GenerateBar run={run} />
    <OutputPanel run={run} />
  </>
);

const Sampling = ({ run }: { run: Run }) => (
  <SamplingPanel run={run} temperature={{ min: 0, max: 2 }} topK={{ max: 300 }} repetition={{ min: 1 }}>
    <OptionSlider run={run} name="min_p" label="Min-p" min={0} max={1} step={0.01} />
  </SamplingPanel>
);

const Speak = ({ run }: { run: Run }) => {
  // Returns a speaker embedding and no speech.
  useClaim("encode_reference_only");
  return (
    <Studio
      left={
        <>
          <TextPanel
            run={run}
            description="Write numbers and abbreviations out in words: the port does no text normalization."
            examples={EXAMPLES}
          />
          <Voice run={run} />
        </>
      }
      right={
        <>
          <Result run={run} />
          <Sampling run={run} />
          <Panel title="Ending and recording">
            <OptionSlider run={run} name="fade_out_ms" label="Fade out (ms)" min={0} max={2000} step={10} />
            <OptionText
              run={run}
              name="quality_buckets"
              label="Recording-quality conditioning"
              hint="Comma list of feature:bucket, for example trailing_silence_s:3."
              suggestions={[
                { label: "Default", value: "trailing_silence_s:3" },
                { label: "None", value: "none" },
              ]}
            />
          </Panel>
          <MoreOptions run={run} />
        </>
      }
      below={<Takes run={run} />}
    />
  );
};

const LongForm = ({ run }: { run: Run }) => {
  useClaim("encode_reference_only");
  return (
    <Studio
      left={
        <>
          <div className="flex flex-col gap-1">
            <TextPanel run={run} title="Script" rows={16} placeholder="Paste a long text..." />
            <LengthNote run={run} />
          </div>
          <Voice run={run} />
        </>
      }
      right={
        <>
          <Result run={run} />
          <Panel title="Chunks" description="Long text is generated piece by piece.">
            <OptionToggle
              run={run}
              name="long_form_continuation"
              label="Continue from earlier chunks"
              hint="Keeps voice and pacing steady. Off, each chunk is independent and an unreferenced voice can change."
            />
            <OptionSlider run={run} name="text_chunk_size" label="Chunk size (characters)" min={50} max={600} step={10} />
            <OptionSelect
              run={run}
              name="text_chunk_mode"
              label="Where to cut"
              choices={[
                { value: "word_budget", label: "By word budget" },
                { value: "tag_aware", label: "Keep tags with their text" },
                { value: "japanese", label: "Japanese" },
                { value: "endline", label: "One chunk per line" },
              ]}
            />
            <OptionSlider
              run={run}
              name="max_tokens"
              label="Max frames per chunk"
              min={1}
              max={8000}
              step={1}
              hint="About 86 frames make one second."
            />
          </Panel>
          <Sampling run={run} />
          <MoreOptions run={run} />
        </>
      }
      below={<Takes run={run} />}
    />
  );
};

const ui: FamilyUi = {
  title: "ZONOS2",
  tagline: "Expressive 44.1 kHz speech in nine languages, with voice cloning and steady long-form reading.",
  group: "expressive",
  sample: EXAMPLES[0].text,
  views: [
    { id: "speak", label: "Speak and clone", View: Speak },
    { id: "long", label: "Long form", View: LongForm },
  ],
};

export default ui;
