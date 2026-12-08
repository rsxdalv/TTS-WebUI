/**
 * What the voice-cloning studios share: the page shape (text and reference on the left, controls and result on the
 * right) and the cards most of these models need. A card draws nothing when the model has none of its options.
 */
import React from "react";
import {
  GenerateBar,
  MoreOptions,
  OptionSelect,
  OptionSlider,
  OptionToggle,
  OutputPanel,
  Panel,
  ReferencePanel,
  SeedField,
  Studio,
  Takes,
  TextPanel,
} from "../kit";
import type { Run } from "../useRun";

/** A card that exists only when the model has at least one of the options `names`. */
export const OptionPanel = ({
  run,
  names,
  title,
  description,
  children,
}: {
  run: Run;
  names: string[];
  title: string;
  description?: React.ReactNode;
  children: React.ReactNode;
}) =>
  names.some((n) => run.option(n)) ? (
    <Panel title={title} description={description}>
      {children}
    </Panel>
  ) : null;

type Range = { min?: number; max?: number; step?: number };

const numberDefault = (run: Run, name: string): number => {
  const d = run.option(name)?.default;
  return typeof d === "number" ? d : 0;
};

const SAMPLING = ["temperature", "top_p", "top_k", "min_p", "repetition_penalty", "do_sample", "seed"];

/** Temperature, nucleus, top-k, penalties and seed: whichever the model has. `ranges` overrides a slider's range. */
export const SamplingPanel = ({
  run,
  title = "Sampling",
  description,
  ranges = {},
}: {
  run: Run;
  title?: string;
  description?: React.ReactNode;
  ranges?: Record<string, Range>;
}) => (
  <OptionPanel run={run} names={SAMPLING} title={title} description={description}>
    <OptionSlider run={run} name="temperature" label="Temperature" min={0.05} max={2} {...ranges.temperature} />
    <OptionSlider run={run} name="top_p" label="Top P" min={0} max={1} step={0.01} {...ranges.top_p} />
    <OptionSlider
      run={run}
      name="top_k"
      label="Top K"
      min={0}
      max={Math.max(100, numberDefault(run, "top_k") * 2)}
      step={1}
      {...ranges.top_k}
    />
    <OptionSlider run={run} name="min_p" label="Min P" min={0} max={0.5} step={0.01} {...ranges.min_p} />
    <OptionSlider
      run={run}
      name="repetition_penalty"
      label="Repetition penalty"
      min={1}
      max={Math.max(2, numberDefault(run, "repetition_penalty") * 2)}
      {...ranges.repetition_penalty}
    />
    <OptionToggle run={run} name="do_sample" label="Sample (off: greedy)" />
    <SeedField run={run} />
  </OptionPanel>
);

/** How a long text is split before synthesis. */
export const LongTextPanel = ({ run, maxChunk = 600 }: { run: Run; maxChunk?: number }) => (
  <OptionPanel
    run={run}
    names={["text_chunk_size", "text_chunk_mode"]}
    title="Long text"
    description="Long text is split into chunks that are spoken one after another."
  >
    <OptionSlider
      run={run}
      name="text_chunk_size"
      label="Characters per chunk"
      min={20}
      max={Math.max(maxChunk, numberDefault(run, "text_chunk_size"))}
      step={1}
    />
    <OptionSelect
      run={run}
      name="text_chunk_mode"
      label="Split mode"
      // Some specs type it as a choice and list no values: these are the ones audio.cpp's docs give.
      choices={
        run.option("text_chunk_mode")?.values?.length
          ? undefined
          : ["word_budget", "tag_aware", "japanese", "endline"].map((v) => ({ value: v, label: v }))
      }
    />
  </OptionPanel>
);

/**
 * The page of a cloning model. `controls` are the model's own cards (right column, above the result), `extra` goes
 * under the reference (left column).
 */
export const CloneStudio = ({
  run,
  text,
  referenceTitle,
  referenceHint,
  controls,
  extra,
  generateLabel,
}: {
  run: Run;
  text?: Omit<React.ComponentProps<typeof TextPanel>, "run">;
  referenceTitle?: string;
  referenceHint?: string;
  controls?: React.ReactNode;
  extra?: React.ReactNode;
  generateLabel?: string;
}) => (
  <Studio
    left={
      <>
        <TextPanel run={run} rows={7} {...text} />
        <ReferencePanel run={run} title={referenceTitle} hint={referenceHint} />
        {extra}
      </>
    }
    right={
      <>
        {controls}
        <MoreOptions run={run} />
        <GenerateBar run={run} label={generateLabel} />
        <OutputPanel run={run} />
      </>
    }
    below={<Takes run={run} />}
  />
);
