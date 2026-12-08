// PocketTTS. The installed English build (pocket-tts-en) has three voices and nothing else, so every card past the
// voice shows only for a build that lists a reference clip or request options.
import React from "react";
import {
  GenerateBar,
  MoreOptions,
  OptionSlider,
  OptionToggle,
  OutputPanel,
  ReferencePanel,
  SeedField,
  Studio,
  Takes,
  TextPanel,
  VoicePicker,
} from "../kit";
import { OptionPanel } from "../shared/clone";
import type { Run } from "../useRun";
import type { FamilyUi } from "../types";

const EXAMPLES = [
  {
    label: "Announcement",
    text: "Good evening, everyone. The doors open at seven, and the music starts half an hour later.",
  },
  {
    label: "Story",
    text: "The lighthouse had been dark for years, until one winter night somebody lit the lamp again.",
  },
  {
    label: "Assistant",
    text: "I found two meetings tomorrow morning. Would you like me to read them to you?",
  },
];

const Speak = ({ run }: { run: Run }) => (
  <Studio
    left={
      <>
        <TextPanel run={run} rows={8} examples={EXAMPLES} />
        <VoicePicker run={run} description="Voices that come with the model." />
        <ReferencePanel run={run} title="Clone a voice" />
        {run.takesReference && (
          <OptionPanel run={run} names={["truncate_clone_audio"]} title="Reference handling">
            <OptionToggle run={run} name="truncate_clone_audio" label="Truncate long reference audio" />
          </OptionPanel>
        )}
      </>
    }
    right={
      <>
        <OptionPanel run={run} names={["temperature", "seed"]} title="Delivery">
          <OptionSlider
            run={run}
            name="temperature"
            label="Temperature"
            min={0.05}
            max={1.5}
            hint="Higher varies the reading more. Empty uses the model's own value."
          />
          <SeedField run={run} />
        </OptionPanel>
        <OptionPanel
          run={run}
          names={["eos_threshold", "frames_after_eos", "max_frames"]}
          title="Ending and length"
          description="For clips that stop too early or trail on."
        >
          <OptionSlider run={run} name="eos_threshold" label="End-of-speech threshold" min={-10} max={0} step={0.5} />
          <OptionSlider
            run={run}
            name="frames_after_eos"
            label="Frames after the end"
            min={-1}
            max={50}
            step={1}
            hint="-1 lets the model decide."
          />
          <OptionSlider
            run={run}
            name="max_frames"
            label="Frame limit"
            min={0}
            max={3000}
            step={50}
            hint="0 estimates the limit from the length of the text."
          />
        </OptionPanel>
        <OptionPanel
          run={run}
          names={["text_chunk_tokens", "text_chunk_size"]}
          title="Long text"
          description="Long text is split into chunks that are spoken one after another."
        >
          <OptionSlider run={run} name="text_chunk_tokens" label="Tokens per chunk" min={10} max={200} step={1} />
          <OptionSlider
            run={run}
            name="text_chunk_size"
            label="Characters per chunk"
            min={20}
            max={600}
            step={1}
            hint="Empty splits by sentences and tokens."
          />
        </OptionPanel>
        <MoreOptions run={run} />
        <GenerateBar run={run} />
        <OutputPanel run={run} />
      </>
    }
    below={<Takes run={run} />}
  />
);

const ui: FamilyUi = {
  title: "PocketTTS",
  tagline: "Kyutai's 100M model: quick speech that is comfortable on an ordinary processor, in a few built-in voices.",
  group: "clone",
  sample:
    "PocketTTS is a small model from Kyutai. It is built to speak quickly on an ordinary computer, with no big graphics card.",
  views: [{ id: "speak", label: "Speak", View: Speak }],
};

export default ui;
