// HTDemucs: a music mix into four stems. The model takes no request options.
import React from "react";
import { Panel } from "../kit";
import { SeparatorStudio } from "../shared/convert";
import type { Run } from "../useRun";
import type { FamilyUi } from "../types";

const Separate = ({ run }: { run: Run }) => (
  <SeparatorStudio
    run={run}
    inputTitle="Song"
    inputHint="A finished music mix. It is converted to 44.1 kHz for the model; a long file is cut to about 3 minutes of stereo."
    stems={[
      { label: "Vocals", note: "The singing" },
      { label: "Drums", note: "Kit and percussion" },
      { label: "Bass", note: "The low line" },
      { label: "Other", note: "Everything else in the mix" },
    ]}
    extra={
      <Panel title="Karaoke or a cappella">
        <p className="text-sm text-muted-foreground">
          After a run, the mixer below plays the four stems together. Karaoke mutes the vocals and Vocals only keeps
          just the voice. This changes what you hear: History keeps the four stems, not a combined backing track.
        </p>
        <p className="text-sm text-muted-foreground">
          Stereo in gives stereo stems, mono in gives mono stems. Guitar and piano stay inside Other; HTDemucs 6-stem
          splits them out.
        </p>
      </Panel>
    }
  />
);

const ui: FamilyUi = {
  title: "HTDemucs",
  tagline: "Splits a song into vocals, drums, bass and the rest. Small enough to try first.",
  group: "convert",
  views: [{ id: "separate", label: "Separate", View: Separate }],
};

export default ui;
