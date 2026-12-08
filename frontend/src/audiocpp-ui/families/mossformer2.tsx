// MossFormer2 SS 16K: two overlapping speakers in, one 16 kHz mono track per speaker out. The enhancement and
// super-resolution checkpoints of the family are another task (s2s) that this app does not offer.
import React from "react";
import { Label } from "../../components/ui/label";
import { Switch } from "../../components/ui/switch";
import { MoreOptions, OptionSlider, Panel, Presets, useClaim } from "../kit";
import { SeparatorStudio } from "../shared/convert";
import type { Run } from "../useRun";
import type { FamilyUi } from "../types";

/** The spec leaves this option without a default; the two-speaker checkpoint turns it on. */
const MatchLoudness = ({ run }: { run: Run }) => {
  useClaim("normalize_output");
  if (!run.option("normalize_output")) return null;
  const set = run.values.normalize_output;
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center justify-between gap-2">
        <Label htmlFor="mossformer2-normalize">Match the input's loudness</Label>
        <Switch
          id="mossformer2-normalize"
          checked={typeof set === "boolean" ? set : true}
          onCheckedChange={(c) => run.setValue("normalize_output", c)}
        />
      </div>
      <span className="text-xs text-muted-foreground">Each speaker track gets the same RMS level as the recording. On by default.</span>
    </div>
  );
};

const Windows = ({ run }: { run: Run }) => (
  <>
    <Panel
      title="Long recordings"
      description="The recording is cut into short windows. Speaker 1 and 2 are not matched from one window to the next, so a voice can jump to the other track."
    >
      <Presets
        run={run}
        presets={[
          {
            label: "Windows (default)",
            title: "2 s windows with 0.5 s overlap",
            values: { audio_chunk_duration_sec: undefined, audio_chunk_overlap_sec: undefined },
          },
          {
            label: "Whole file",
            title: "No window boundaries, so no swapping at them; needs more memory the longer the recording is",
            values: { audio_chunk_duration_sec: "0", audio_chunk_overlap_sec: undefined },
          },
        ]}
      />
      <OptionSlider
        run={run}
        name="audio_chunk_duration_sec"
        label="Window length (seconds)"
        min={0}
        max={30}
        step={0.5}
        hint="Default 2. 0 processes the whole file at once."
      />
      <OptionSlider
        run={run}
        name="audio_chunk_overlap_sec"
        label="Window overlap (seconds)"
        min={0}
        max={5}
        step={0.1}
        hint="Default 0.5. Must be shorter than the window; ignored for the whole file."
      />
    </Panel>
    <Panel title="Output level">
      <MatchLoudness run={run} />
    </Panel>
    <MoreOptions run={run} />
  </>
);

const Separate = ({ run }: { run: Run }) => (
  <SeparatorStudio
    run={run}
    inputTitle="Two people talking"
    inputHint="Speech where two voices overlap. Stereo is mixed down to mono and the audio is resampled to 16 kHz."
    stems={[
      { label: "Speaker 1", note: "16 kHz mono" },
      { label: "Speaker 2", note: "16 kHz mono" },
    ]}
    options={<Windows run={run} />}
  />
);

const ui: FamilyUi = {
  title: "MossFormer2",
  tagline: "Pulls two overlapping speakers apart into one 16 kHz track each. For speech, not music.",
  group: "convert",
  views: [{ id: "separate", label: "Separate speakers", View: Separate }],
};

export default ui;
