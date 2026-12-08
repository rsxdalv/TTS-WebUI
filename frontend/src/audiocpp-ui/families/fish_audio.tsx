// Fish Audio S2 Pro: plain speech or a clone from one clip, and speaker-tagged turns.
import React from "react";
import {
  GenerateBar,
  MoreOptions,
  OutputPanel,
  Presets,
  ReferencePanel,
  Studio,
  Takes,
  TextPanel,
} from "../kit";
import { DialogueEditor, FISH_TAGS, LengthNote, LongFormPanel, SamplingPanel, writeScript } from "../shared/expressive";
import type { Run } from "../useRun";
import type { FamilyUi } from "../types";

const NEEDS_TEXT = "write what the reference clip says";

/** The docs require the transcript with a clip sent in the request, though the spec calls it optional. */
const withTranscriptRule = (run: Run): Run =>
  run.reference && !run.refText.trim() ? { ...run, blockers: [...run.blockers, NEEDS_TEXT] } : run;

const Reference = ({ run }: { run: Run }) => (
  <>
    <ReferencePanel
      run={run}
      title="Voice to clone"
      hint="Optional. 6 to 30 seconds of clean speech. With a clip, also type exactly what it says: Fish Audio needs both. The clip is not saved."
    />
    {run.reference && !run.refText.trim() && (
      <div className="rounded-md border border-amber-300 p-3 text-sm text-amber-700">
        Type what the clip says: Fish Audio S2 Pro needs the transcript to clone it.
      </div>
    )}
  </>
);

const Output = ({ run, label }: { run: Run; label: string }) => (
  <>
    <SamplingPanel
      run={run}
      temperature={{ min: 0.05, max: 1.95 }}
      topP={{ min: 0.05, max: 1 }}
      topK={{ min: 1, max: 100 }}
    >
      <Presets
        run={run}
        presets={[
          { label: "Steady", values: { temperature: "0.6" } },
          { label: "Default", values: { temperature: undefined } },
          { label: "Lively", values: { temperature: "1" } },
        ]}
      />
    </SamplingPanel>
    <LongFormPanel run={run} />
    <MoreOptions run={run} />
    <GenerateBar run={withTranscriptRule(run)} />
    <OutputPanel run={run} label={label} />
  </>
);

const Speak = ({ run }: { run: Run }) => (
  <Studio
    left={
      <>
        <TextPanel
          run={run}
          description="The language is picked up from the text."
          rows={8}
          examples={[
            { label: "Review", text: "The final render is ready for review." },
            { label: "Welcome", text: "Hello from Fish Audio. Type anything here and I will read it back to you." },
            { label: "Chinese", text: "你好，欢迎使用语音合成。今天天气很好，我们出去走走吧。" },
          ]}
        />
        <LengthNote run={run} />
        <Reference run={run} />
      </>
    }
    right={<Output run={run} label="Speech" />}
    below={<Takes run={run} />}
  />
);

const SCRIPTS = [
  {
    label: "Review",
    text: writeScript(
      [
        { speaker: 0, text: "The review is ready." },
        { speaker: 1, text: "I will check the final numbers." },
        { speaker: 0, text: "Please send me the final summary." },
      ],
      FISH_TAGS
    ),
  },
  {
    label: "Weekend",
    text: writeScript(
      [
        { speaker: 0, text: "Any plans for the weekend?" },
        { speaker: 1, text: "A long walk, if the rain holds off." },
        { speaker: 0, text: "Bring an umbrella anyway." },
      ],
      FISH_TAGS
    ),
  },
];

const Dialogue = ({ run }: { run: Run }) => (
  <Studio
    left={
      <>
        <DialogueEditor
          run={run}
          format={FISH_TAGS}
          speakers={4}
          description="Each turn is sent with its <|speaker:N|> tag."
          examples={SCRIPTS}
        />
        <LengthNote run={run} />
        <Reference run={run} />
      </>
    }
    right={<Output run={run} label="Dialogue" />}
    below={<Takes run={run} />}
  />
);

const ui: FamilyUi = {
  title: "Fish Audio S2 Pro",
  tagline: "Expressive speech in many languages, a voice cloned from one clip, and speaker-tagged dialogue.",
  group: "expressive",
  sample: "Hello from Fish Audio. The final render is ready for review, so give it a listen when you have a moment.",
  views: [
    { id: "speak", label: "Speak", View: Speak },
    {
      id: "dialogue",
      label: "Dialogue",
      hint: "Only one reference clip can be sent, so speakers cannot each be given their own voice here. How different they sound is up to the model and has not been checked.",
      View: Dialogue,
    },
  ],
};

export default ui;
