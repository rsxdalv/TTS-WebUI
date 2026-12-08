import React from "react";
import { MoreOptions, OptionSlider, OptionToggle, Panel, Presets } from "../kit";
import { SeparatorStudio } from "../shared/convert";
import type { Run } from "../useRun";
import type { FamilyUi } from "../types";

/** What the model would refuse about the windows, or "" when they are fine (spec defaults 2.4 s and 1.6 s). */
const windowProblem = (run: Run) => {
  const chunk = Number(run.values.audio_chunk_duration_sec ?? 2.4);
  const overlap = Number(run.values.audio_chunk_overlap_sec ?? 1.6);
  if (chunk === 0) return "";
  return overlap <= 0 || overlap >= chunk
    ? "The overlap must be above zero and shorter than the window, or the model refuses the run."
    : "";
};

const Settings = ({ run }: { run: Run }) => {
  const problem = windowProblem(run);
  return (
    <>
      <Panel title="Long recordings" description="The recording is separated in overlapping windows, which are then stitched.">
        <Presets
          run={run}
          presets={[
            {
              label: "Windows (default)",
              title: "2.4 s windows with 1.6 s overlap",
              values: { audio_chunk_duration_sec: undefined, audio_chunk_overlap_sec: undefined },
            },
            {
              label: "Whole file",
              title: "One pass with global context; memory grows with the length",
              values: { audio_chunk_duration_sec: "0", audio_chunk_overlap_sec: undefined },
            },
          ]}
        />
        <OptionSlider
          run={run}
          name="audio_chunk_duration_sec"
          label="Window (seconds)"
          min={0}
          max={10}
          step={0.1}
          hint="0 processes the whole file at once."
        />
        <OptionSlider
          run={run}
          name="audio_chunk_overlap_sec"
          label="Overlap (seconds)"
          min={0}
          max={8}
          step={0.1}
          hint="Used to keep each speaker on the same track from window to window. Ignored for the whole file."
        />
        {problem && <span className="text-xs text-amber-700">{problem}</span>}
        <OptionToggle
          run={run}
          name="normalize_output"
          label="Normalize each track"
          hint="Brings each speaker's track to a peak of 0.9."
        />
      </Panel>
      <MoreOptions run={run} />
    </>
  );
};

const Separate = ({ run }: { run: Run }) => (
  <SeparatorStudio
    run={run}
    inputTitle="Overlapping speech"
    inputHint="A recording of two people talking over each other. Stereo is mixed down and the audio is resampled to 8 kHz."
    stems={[
      { label: "Speaker 1", note: "8 kHz mono" },
      { label: "Speaker 2", note: "8 kHz mono" },
    ]}
    options={<Settings run={run} />}
    extra={
      <Panel title="Good to know">
        <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
          <li>This separates voices; it does not say who spoke when, and track numbers do not identify people.</li>
          <li>After a long silence a speaker may move to the other track.</li>
          <li>Trained on two-speaker mixtures; the output is narrow-band (8 kHz).</li>
          <li>The published checkpoint states no weight licence, so check before using the results commercially.</li>
        </ul>
      </Panel>
    }
  />
);

const ui: FamilyUi = {
  title: "TF-GridNet speaker separation",
  tagline: "Splits two people talking at once into one track per speaker.",
  group: "convert",
  views: [{ id: "separate", label: "Separate", View: Separate }],
};

export default ui;
