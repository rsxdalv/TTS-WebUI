// ZONOS3-Mini: speech and speaker-embedding cloning, steered by loudness, bandwidth and speaking rate.
import React from "react";
import { Button } from "../../components/ui/button";
import {
  GenerateBar,
  MoreOptions,
  OptionSelect,
  OptionSlider,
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

/** The values of `language`: it only picks the grammar that spells out numbers and symbols. */
const GRAMMARS = [
  { value: "en_us", label: "English (US)" },
  { value: "en_gb", label: "English (UK)" },
  { value: "fr_fr", label: "French" },
  { value: "de", label: "German" },
  { value: "es", label: "Spanish" },
  { value: "it", label: "Italian" },
  { value: "pt_br", label: "Portuguese (Brazil)" },
  { value: "ja", label: "Japanese" },
  { value: "cmn", label: "Chinese (Mandarin)" },
  { value: "ko", label: "Korean" },
];

const CHUNK_MODES = [
  { value: "word_budget", label: "By word budget" },
  { value: "tag_aware", label: "Keep tags with their text" },
  { value: "japanese", label: "Japanese" },
  { value: "endline", label: "One chunk per line" },
];

const EXAMPLES = [
  {
    label: "English",
    text: "The train leaves at a quarter past seven, so we still have time for one more coffee.",
  },
  { label: "French", text: "Le train part à sept heures et quart, nous avons encore le temps de prendre un café." },
  { label: "German", text: "Der Zug fährt um Viertel nach sieben, wir haben also noch Zeit für einen Kaffee." },
  { label: "Japanese", text: "電車は七時十五分に出ますから、もう一杯コーヒーを飲む時間があります。" },
];

/** The voice to clone and how hard to hold on to it. */
const Voice = ({ run }: { run: Run }) => {
  // `reference` mode needs the raw-reference package's two extra encoders; the default package has only the embedding.
  const rawReference = run.model.id.includes("raw_reference");
  useClaim("speaker_mode", "encode_reference_only");
  const guided = Number(run.values.guidance_scale ?? 1) > 1;
  return (
    <>
      <ReferencePanel
        run={run}
        title="Voice to clone (optional)"
        hint="6 to 30 seconds of clean speech. Without a clip the model picks a voice itself. The clip is not saved."
      />
      <Panel
        title="Voice match"
        description="Above 1, the output follows the clip's speaker more strongly and takes about twice the work. It needs a clip."
      >
        {rawReference && (
          <OptionSelect
            run={run}
            name="speaker_mode"
            label="How the clip is used"
            choices={[
              { value: "embedding", label: "Speaker embedding" },
              { value: "reference", label: "Raw reference (very slow to encode on CPU)" },
            ]}
          />
        )}
        <OptionSlider run={run} name="guidance_scale" label="Speaker guidance" min={0} max={4} step={0.1} />
        {guided && !run.reference && (
          <div className="flex items-center justify-between gap-2 text-xs text-amber-600">
            <span>Guidance above 1 needs a voice clip.</span>
            <Button variant="ghost" size="sm" onClick={() => run.setValue("guidance_scale", undefined)}>
              Reset guidance
            </Button>
          </div>
        )}
      </Panel>
    </>
  );
};

/** The three condition rows of the prompt. Left alone, each is "unknown" and the model decides. */
const Sound = ({ run }: { run: Run }) => (
  <Panel title="Sound" description="Targets, not exact values: each picks the nearest step the model was trained on.">
    <Presets
      run={run}
      presets={[
        { label: "Model decides", values: { speaking_rate_bps: undefined, loudness: undefined, fmax: undefined } },
        { label: "Slower", values: { speaking_rate_bps: "10", loudness: undefined, fmax: undefined } },
        { label: "Faster", values: { speaking_rate_bps: "20", loudness: undefined, fmax: undefined } },
      ]}
    />
    <OptionSlider run={run} name="speaking_rate_bps" label="Speaking rate (bytes/s)" min={5} max={30} step={1} />
    <OptionSlider run={run} name="loudness" label="Loudness (LUFS)" min={-40} max={-8} step={1} />
    <OptionSlider run={run} name="fmax" label="Bandwidth (Hz)" min={4000} max={22050} step={50} />
    <OptionSlider run={run} name="headroom_db" label="Headroom (dB)" min={0} max={24} step={0.5} />
    <OptionToggle run={run} name="soft_limit" label="Soft limiter" hint="Keeps peaks under -1 dBFS." />
  </Panel>
);

const Numbers = ({ run }: { run: Run }) => (
  <Panel
    title="Numbers and symbols"
    description="Spelled out only if audio.cpp was built with Zyphra's text normalizer. Otherwise write them as words."
  >
    <OptionSelect run={run} name="language" label="Grammar" choices={GRAMMARS} />
    <OptionToggle run={run} name="text_normalization" label="Normalize text" />
  </Panel>
);

const Sampling = ({ run }: { run: Run }) => (
  <SamplingPanel
    run={run}
    temperature={{ min: 0, max: 2, hint: "0 always takes the most likely sound." }}
    topK={{ max: 200 }}
    repetition={{ min: 1, max: 4 }}
  >
    <OptionSlider run={run} name="min_p" label="Min-p" min={0} max={1} />
  </SamplingPanel>
);

const Result = ({ run }: { run: Run }) => (
  <>
    <MoreOptions run={run} />
    <GenerateBar run={run} />
    <OutputPanel run={run} />
  </>
);

const Speak = ({ run }: { run: Run }) => (
  <Studio
    left={
      <>
        <TextPanel run={run} description="Write numbers as words for the most reliable reading." examples={EXAMPLES} />
        <Voice run={run} />
        <Numbers run={run} />
      </>
    }
    right={
      <>
        <Sound run={run} />
        <Sampling run={run} />
        <Result run={run} />
      </>
    }
    below={<Takes run={run} />}
  />
);

const LongRead = ({ run }: { run: Run }) => (
  <Studio
    left={
      <>
        <TextPanel run={run} title="Manuscript" rows={16} placeholder="Paste a long text..." />
        <LengthNote run={run} />
        <Voice run={run} />
      </>
    }
    right={
      <>
        <Panel title="Chunking" description="Every chunk gets the same voice and settings; chunk i uses seed + i.">
          <OptionSlider run={run} name="text_chunk_size" label="Chunk size (characters)" min={50} max={1000} step={10} />
          <OptionSelect run={run} name="text_chunk_mode" label="Where to cut" choices={CHUNK_MODES} />
          <OptionSlider
            run={run}
            name="max_tokens"
            label="Max length per chunk (15 per second)"
            min={15}
            max={4000}
            step={5}
          />
        </Panel>
        <Sound run={run} />
        <Result run={run} />
      </>
    }
    below={<Takes run={run} />}
  />
);

const ui: FamilyUi = {
  title: "ZONOS3-Mini",
  tagline: "Compact 44.1 kHz speech and voice cloning in nine languages, with control over pace, loudness and bandwidth.",
  group: "expressive",
  sample: "Hello from ZONOS three. Give me a short voice clip and I will try to sound like it.",
  views: [
    { id: "speak", label: "Speak", View: Speak },
    {
      id: "long",
      label: "Long read",
      hint: "Long text is cut into chunks and joined. Without a clip, later chunks copy the first chunk's voice.",
      View: LongRead,
    },
  ],
};

export default ui;
