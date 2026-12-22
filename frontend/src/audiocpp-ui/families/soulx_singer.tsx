// SoulX-Singer's singing voice conversion (SVC): a recording sung again in the voice of a reference clip. Its singing
// synthesis from notes and lyrics is not offered: the app cannot make the metadata files that needs.
import React from "react";
import { MoreOptions, OptionSlider, OptionToggle, Panel, SeedField } from "../kit";
import { ConverterStudio } from "../shared/convert";
import type { Run } from "../useRun";
import type { FamilyUi } from "../types";

const Convert = ({ run }: { run: Run }) => (
  <ConverterStudio
    run={run}
    sourceTitle="Source singing"
    sourceHint="The vocal to convert, without backing music: split a song with a stem separation model first."
    targetHint="A clip of the voice you want to hear, singing for preference: 6 to 30 seconds of one person, without music. The first 30 seconds are used. The clip is not saved."
    extra={
      <Panel title="Good to know">
        <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
          <li>The result is mono, 24 kHz.</li>
          <li>Upstream lists Mandarin, English and Cantonese.</li>
          <li>Only convert voices you have the right to use.</li>
        </ul>
      </Panel>
    }
    options={
      <>
        <Panel title="Pitch" description="For a source and a target that sing in different ranges.">
          <OptionToggle run={run} name="auto_pitch_shift" label="Match the target's pitch" hint="Used while the shift below is 0." />
          <OptionSlider run={run} name="pitch_shift" label="Pitch shift (semitones)" min={-24} max={24} step={1} />
        </Panel>
        <Panel title="Sampling" description="The defaults are a good start.">
          <OptionSlider run={run} name="num_steps" label="Steps" hint="More steps take longer." min={8} max={64} step={1} />
          <OptionSlider run={run} name="guidance_scale" label="Guidance" min={0} max={6} />
          <SeedField run={run} />
        </Panel>
        <MoreOptions run={run} />
      </>
    }
  />
);

const ui: FamilyUi = {
  title: "SoulX-Singer",
  tagline: "Singing voice conversion: the same performance in the voice of a reference clip.",
  group: "convert",
  views: [{ id: "convert", label: "Convert", View: Convert }],
};

export default ui;
