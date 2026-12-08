// MOSS-TTSD: a conversation in one take from a "[S1] ... [S2] ..." script.
import React from "react";
import {
  GenerateBar,
  MoreOptions,
  OptionSelect,
  OptionSlider,
  OptionText,
  OutputPanel,
  Panel,
  ReferencePanel,
  Studio,
  Takes,
} from "../kit";
import { DialogueEditor, LengthNote, S_TAGS, SamplingPanel } from "../shared/expressive";
import type { Run } from "../useRun";
import type { FamilyUi } from "../types";

const INTERVIEW =
  "[S1] So what did you make of it?\n[S2] Honestly, I was not expecting that ending.\n[S1] Neither was I. I had to watch the last ten minutes twice.\n[S2] And did it make more sense the second time?\n[S1] A little. I still think the letter was a trick.";

const examples = [
  { label: "After the film", text: INTERVIEW },
  {
    label: "Podcast opening",
    text: "[S1] Welcome back to the show. Today we are talking about growing food on a balcony.\n[S2] Thanks for having me. I started with one pot of basil, and now there is no room to sit.\n[S1] That sounds like success to me.",
  },
  {
    label: "中文对话",
    text: "[S1] 周末你打算做什么？\n[S2] 我想去山上走走，天气预报说是晴天。\n[S1] 那带上我吧，我很久没出门了。",
  },
];

const Dialogue = ({ run }: { run: Run }) => (
  <Studio
    left={
      <>
        <DialogueEditor
          run={run}
          format={S_TAGS}
          speakers={2}
          description="Two speakers, alternating as often as you like. The whole conversation is rendered in one take."
          examples={examples}
        />
        <LengthNote run={run} />
        <ReferencePanel
          run={run}
          title="Reference voice (optional)"
          hint="One clip only, so give its transcript starting with [S1]. The model continues the recording rather than copying it, and cloning is not reliable. How one clip behaves with two speakers has not been checked. The clip is not saved."
        />
      </>
    }
    right={
      <>
        <Panel title="Delivery">
          <OptionSelect
            run={run}
            name="language"
            label="Language"
            choices={[
              { value: "English", label: "English" },
              { value: "Chinese", label: "Chinese" },
            ]}
          />
          <OptionText
            run={run}
            name="instruct"
            label="Direction"
            rows={2}
            placeholder="How the conversation should sound"
            suggestions={[
              { label: "Relaxed podcast", value: "A relaxed, friendly podcast conversation." },
              { label: "Lively debate", value: "A lively debate between two people who disagree." },
              { label: "Quiet and calm", value: "A quiet, calm late-night talk." },
            ]}
          />
          <OptionSlider
            run={run}
            name="max_frames"
            label="Length ceiling (frames, 12.5 per second)"
            min={0}
            max={4500}
            step={25}
            hint="0 works it out from the length of the script."
          />
        </Panel>
        <SamplingPanel run={run} topK={{ min: 0 }}>
          <OptionSlider run={run} name="text_temperature" label="Text temperature" min={0.05} max={2.5} />
        </SamplingPanel>
        <MoreOptions run={run} />
        <GenerateBar run={run} label="Generate dialogue" />
        <OutputPanel run={run} label="Dialogue" />
      </>
    }
    below={<Takes run={run} />}
  />
);

const ui: FamilyUi = {
  title: "MOSS-TTSD",
  tagline: "Two-speaker conversations from a tagged script, rendered in one take. English and Chinese.",
  group: "expressive",
  sample: INTERVIEW,
  views: [{ id: "dialogue", label: "Dialogue", View: Dialogue }],
};

export default ui;
