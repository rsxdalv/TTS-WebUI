import React from "react";
import { MoreOptions, OptionSlider, Panel, Presets, SeedField } from "../kit";
import { ConverterStudio } from "../shared/convert";
import type { Run } from "../useRun";
import type { FamilyUi } from "../types";

const Convert = ({ run }: { run: Run }) => (
  <ConverterStudio
    run={run}
    sourceHint="The speech to convert. No transcript is needed."
    targetHint="A recording of the voice to borrow the tone color from: 6 to 30 seconds of clean speech from one person. The first 30 seconds are used. The clip is not saved."
    extra={
      <Panel title="Good to know">
        <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
          <li>The result is mono, 22.05 kHz. Both clips are resampled for the model, so any rate is fine.</li>
          <li>Expect a change of tone color more than a full change of speaker: in a test run in this app the pitch moved only part of the way to the target.</li>
          <li>No watermark model is applied to the output.</li>
        </ul>
      </Panel>
    }
    options={
      <>
        <Panel title="Sampling" description="The defaults are a good start.">
          <Presets
            run={run}
            presets={[
              { label: "No noise", title: "Temperature 0 turns the sampling noise off", values: { temperature: "0" } },
              { label: "Default", values: { temperature: undefined } },
              { label: "More variation", values: { temperature: "0.6" } },
            ]}
          />
          <OptionSlider
            run={run}
            name="temperature"
            label="Temperature"
            hint="How much random noise goes into the conversion (tau in OpenVoice)."
            min={0}
            max={1}
          />
          <SeedField run={run} />
          <span className="text-xs text-muted-foreground">
            The default seed is fixed, so the same inputs and settings are repeatable. A seed of -1 picks a new one each run.
          </span>
        </Panel>
        <MoreOptions run={run} />
      </>
    }
  />
);

const ui: FamilyUi = {
  title: "Tone Color VC",
  tagline: "OpenVoice V2's small tone color converter: say your recording in the tone of a reference voice.",
  group: "convert",
  views: [{ id: "convert", label: "Convert", View: Convert }],
};

export default ui;
