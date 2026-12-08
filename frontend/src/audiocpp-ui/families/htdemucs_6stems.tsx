// HTDemucs 6-stem: split a song into the parts of a band, then mute yours in the mixer and play along.
import React from "react";
import { Panel } from "../kit";
import { SeparatorStudio, type Stem } from "../shared/convert";
import type { Run } from "../useRun";
import type { FamilyUi } from "../types";

const STEMS: Stem[] = [
  { label: "Drums", note: "The kit and percussion" },
  { label: "Bass", note: "The bass line" },
  { label: "Vocals", note: "The singing" },
  { label: "Guitar", note: "The guitars" },
  { label: "Piano", note: "The piano" },
  { label: "Other", note: "Whatever the five above do not cover" },
];

const PARTS: [who: string, how: string][] = [
  ["Drummer", "Mute Drums and play over the rest of the band."],
  ["Bassist", "Solo Bass to learn the line, then mute it and take over."],
  ["Singer", "Press Karaoke to drop the vocals."],
  ["Guitarist", "Solo Guitar to hear the part, then mute it."],
  ["Pianist", "Solo Piano to hear the part, then mute it."],
];

const PractiseGuide = () => (
  <Panel
    title="Band practice"
    description="After separating, the mixer below plays all six parts together. M mutes a part, S plays it alone."
  >
    <dl className="flex flex-col divide-y">
      {PARTS.map(([who, how]) => (
        <div key={who} className="grid grid-cols-[6rem_1fr] gap-3 py-1.5 text-sm">
          <dt className="font-medium">{who}</dt>
          <dd className="text-muted-foreground">{how}</dd>
        </div>
      ))}
    </dl>
  </Panel>
);

const Separate = ({ run }: { run: Run }) => (
  <SeparatorStudio
    run={run}
    inputTitle="Song"
    inputHint="A mono or stereo music mix. It is converted to 44.1 kHz for the model. A long song may have its end cut to fit one request: the note under the file says so."
    stems={STEMS}
    extra={<PractiseGuide />}
  />
);

const ui: FamilyUi = {
  title: "HTDemucs 6-stem",
  tagline: "Split a song into drums, bass, vocals, guitar, piano and the rest, then mute your own part and play along.",
  group: "convert",
  views: [{ id: "separate", label: "Separate", View: Separate }],
};

export default ui;
