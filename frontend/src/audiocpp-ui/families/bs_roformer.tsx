// BS-RoFormer: one mix in, vocals and an instrumental out. It takes no request options.
import React from "react";
import { Panel } from "../kit";
import { SeparatorStudio } from "../shared/convert";
import type { Run } from "../useRun";
import type { FamilyUi } from "../types";

const Separate = ({ run }: { run: Run }) => (
  <SeparatorStudio
    run={run}
    inputTitle="Song"
    inputHint="A music mix, mono or stereo. It is converted to the 44.1 kHz the model works at."
    stems={[
      { label: "Vocals", note: "The singing, as the model estimates it." },
      { label: "Instrumental", note: "The accompaniment, derived from your mix and the vocals." },
    ]}
    extra={
      <Panel title="Good to know">
        <ul className="list-disc space-y-1 pl-4 text-sm text-muted-foreground">
          <li>After a run, use the mixer's Karaoke button to hear the song without the singer.</li>
          <li>There is nothing to tune: this model takes no settings with a request.</li>
          <li>Cancelling a run stops the audio.cpp server; the next run starts it again.</li>
        </ul>
      </Panel>
    }
  />
);

const ui: FamilyUi = {
  title: "BS-RoFormer",
  tagline: "Splits a song into vocals and instrumental, for karaoke tracks and acapellas.",
  group: "convert",
  views: [{ id: "separate", label: "Separate", View: Separate }],
};

export default ui;
