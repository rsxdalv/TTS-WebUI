import React from "react";
import { Button } from "../../components/ui/button";
import {
  GenerateBar,
  MoreOptions,
  OptionAuto,
  OptionSlider,
  OptionToggle,
  OutputPanel,
  Studio,
  Takes,
  TextPanel,
  useClaim,
  VoicePicker,
} from "../kit";
import { CloneStudio, OptionPanel, SamplingPanel } from "../shared/clone";
import type { Run } from "../useRun";
import type { FamilyUi } from "../types";

const EXAMPLES = [
  { label: "Greeting", text: "Hello! This is a very small model, and it is speaking to you from your own computer." },
  { label: "Story", text: "The lighthouse keeper climbed the stairs one last time, lit the lamp, and watched the fog roll in." },
  { label: "Announcement", text: "Attention please. The next train to the city centre will leave from platform two in five minutes." },
];

/** The cards both views share. */
const Controls = ({ run }: { run: Run }) => (
  <>
    <SamplingPanel
      run={run}
      title="Delivery"
      description="Temperature changes how lively the reading is. A fixed seed repeats a take."
      ranges={{ temperature: { max: 1.5 } }}
    />
    <OptionPanel
      run={run}
      names={["eos_threshold", "frames_after_eos", "max_frames", "noise_clamp"]}
      title="Ending and limits"
      description="Change these if a take is cut short or runs on."
    >
      <OptionSlider run={run} name="eos_threshold" label="End-of-speech threshold" min={-8} max={0} step={0.1} />
      <OptionSlider run={run} name="frames_after_eos" label="Frames after the end (-1: automatic)" min={-1} max={20} />
      <OptionAuto run={run} name="max_frames" label="Maximum frames (0: from text length)" />
      <OptionAuto run={run} name="noise_clamp" label="Noise clamp (negative: off)" />
    </OptionPanel>
    <OptionPanel
      run={run}
      names={["text_chunk_tokens", "text_chunk_size"]}
      title="Long text"
      description="Long text is split into chunks that are spoken one after another."
    >
      <OptionSlider run={run} name="text_chunk_tokens" label="Tokens per chunk" min={1} max={200} />
      <OptionAuto run={run} name="text_chunk_size" label="Characters per chunk" />
    </OptionPanel>
  </>
);

const BuiltIn = ({ run }: { run: Run }) => {
  // Only the Clone view has a use for it.
  useClaim("truncate_clone_audio");
  return (
    <Studio
      left={
        <>
          <TextPanel run={run} rows={8} description="English text." examples={EXAMPLES} />
          {run.reference && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-300 p-3 text-sm">
              <span>
                The clip <span className="font-medium">{run.reference.name}</span> from the Clone tab replaces the
                built-in voice.
              </span>
              <Button variant="outline" size="sm" onClick={() => run.setReference(null)}>
                Remove clip
              </Button>
            </div>
          )}
          <VoicePicker run={run} description="The voice that ships with the model." />
        </>
      }
      right={
        <>
          <Controls run={run} />
          <MoreOptions run={run} />
          <GenerateBar run={run} />
          <OutputPanel run={run} />
        </>
      }
      below={<Takes run={run} />}
    />
  );
};

const Clone = ({ run }: { run: Run }) => (
  <CloneStudio
    run={run}
    text={{ description: "English text, spoken in the voice of your clip.", examples: EXAMPLES }}
    referenceTitle="Voice to clone"
    referenceHint="A few seconds of clean English speech; no transcript is needed. It replaces the built-in voice. The clip is not saved."
    extra={
      <OptionPanel run={run} names={["truncate_clone_audio"]} title="Reference handling">
        <OptionToggle run={run} name="truncate_clone_audio" label="Truncate the clone audio" />
      </OptionPanel>
    }
    controls={
      <>
        {!run.reference && (
          <div className="rounded-md border p-3 text-sm text-muted-foreground">
            No clip yet: without one the built-in voice is used.
          </div>
        )}
        <Controls run={run} />
      </>
    }
    generateLabel={run.reference ? "Generate in this voice" : "Generate"}
  />
);

const ui: FamilyUi = {
  title: "PocketTTS Small",
  tagline: "A tiny English model from Kyutai: quick speech with a built-in voice, or cloned from a short clip.",
  group: "clone",
  sample: "PocketTTS Small is a tiny model. It can read this out loud in its own voice, or borrow yours.",
  views: [
    { id: "speak", label: "Built-in voice", View: BuiltIn },
    { id: "clone", label: "Clone a voice", View: Clone },
  ],
};

export default ui;
