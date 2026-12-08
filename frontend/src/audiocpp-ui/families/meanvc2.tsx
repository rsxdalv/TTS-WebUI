// MeanVC2: zero-shot voice conversion. One request option (seed). Upstream also streams; this app runs it offline.
import React from "react";
import { MoreOptions, Panel, SeedField } from "../kit";
import { ConverterStudio } from "../shared/convert";
import type { Run } from "../useRun";
import type { FamilyUi } from "../types";

const Convert = ({ run }: { run: Run }) => (
  <ConverterStudio
    run={run}
    sourceHint="The speech you want to change. Its words stay; the voice becomes the target voice."
    targetHint="A clip of the person you want to sound like: 6 to 30 seconds of clean speech from one speaker. No training and no transcript needed. The first 30 seconds are used, and the clip is not saved."
    options={
      <>
        <Panel
          title="Variation"
          description="MeanVC2 starts from random noise set by the seed. The default is 42, so the same inputs repeat; try another seed for a different take."
        >
          <SeedField run={run} />
        </Panel>
        <MoreOptions run={run} />
      </>
    }
    extra={
      <Panel title="How it runs">
        <p className="text-sm text-muted-foreground">
          The whole file is converted in one go and the result is saved in History. MeanVC2 can also convert a live
          stream, but this app does not offer that. The model resamples the audio itself.
        </p>
      </Panel>
    }
  />
);

const ui: FamilyUi = {
  title: "MeanVC2",
  tagline: "Light zero-shot voice conversion: say a recording in the voice of a short reference clip.",
  group: "convert",
  views: [{ id: "convert", label: "Convert", View: Convert }],
};

export default ui;
