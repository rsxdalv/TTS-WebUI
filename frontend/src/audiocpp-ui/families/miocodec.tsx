// MioCodec as a voice converter: the words of one recording in the voice of another clip. It takes no request options.
import React from "react";
import { Panel } from "../kit";
import { ConverterStudio } from "../shared/convert";
import type { Run } from "../useRun";
import type { FamilyUi } from "../types";

const STEPS = [
  ["1. Source speech", "The recording whose words you want to keep."],
  ["2. Target voice", "A clip of the person it should sound like."],
  ["3. Convert", "One 44.1 kHz file comes out and is saved in History."],
];

const Convert = ({ run }: { run: Run }) => (
  <ConverterStudio
    run={run}
    sourceHint="The speech to convert. Any sample rate: the model resamples it itself."
    options={
      <Panel title="No settings to tune" description="Pick the two clips and convert.">
        <ol className="flex flex-col gap-2">
          {STEPS.map(([title, note]) => (
            <li key={title} className="rounded-md border p-2">
              <div className="text-sm font-medium">{title}</div>
              <div className="text-xs text-muted-foreground">{note}</div>
            </li>
          ))}
        </ol>
      </Panel>
    }
  />
);

const ui: FamilyUi = {
  title: "MioCodec",
  tagline: "Light and quick voice conversion: say a recording in the voice of a reference clip.",
  group: "convert",
  views: [{ id: "convert", label: "Convert", View: Convert }],
};

export default ui;
