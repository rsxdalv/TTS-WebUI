// Mel-Band RoFormer: vocals and instrumental out of a music mix. The two output names are audio.cpp's own
// (src/models/roformer/session.cpp at v0.9.6): "vocals", and "instrumental" as the mix minus the vocals.
import React from "react";
import { Link } from "react-router-dom";
import { Panel } from "../kit";
import { SeparatorStudio } from "../shared/convert";
import type { Run } from "../useRun";
import type { FamilyUi } from "../types";

const Separate = ({ run }: { run: Run }) => (
  <SeparatorStudio
    run={run}
    inputTitle="Song or mix"
    inputHint="A music file with singing. It is converted to 44.1 kHz for the model; a long file is cut at about 3 minutes of stereo."
    stems={[
      { label: "Vocals", note: "The singing, estimated by the model." },
      { label: "Instrumental", note: "The mix with those vocals taken away." },
    ]}
    extra={
      <Panel title="Good to know">
        <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
          <li>The instrumental is not predicted on its own: what the vocals miss or take too much of shows up there.</li>
          <li>
            The mixer below the result has a Karaoke button that mutes the vocals.
          </li>
          <li>
            For drums and bass as separate tracks use{" "}
            <Link className="underline" to="/audiocpp-ui/htdemucs">
              HTDemucs
            </Link>
            . Another vocal separator to compare with is{" "}
            <Link className="underline" to="/audiocpp-ui/bs_roformer">
              BS-RoFormer
            </Link>
            .
          </li>
        </ul>
      </Panel>
    }
  />
);

const ui: FamilyUi = {
  title: "Mel-Band RoFormer",
  tagline: "Splits a song into its vocals and an instrumental track.",
  group: "convert",
  views: [{ id: "separate", label: "Separate vocals", View: Separate }],
};

export default ui;
