// NeuTTS 2E: nine built-in speakers, each speakable with one of seven emotions.
import React from "react";
import {
  GenerateBar,
  MoreOptions,
  OptionSlider,
  OutputPanel,
  Panel,
  Presets,
  SeedField,
  Studio,
  Takes,
  TextPanel,
  useClaim,
  VoicePicker,
} from "../kit";
import { LongText, Note } from "../shared/preset";
import { cn } from "../../lib/utils";
import type { Run } from "../useRun";
import type { FamilyUi } from "../types";

const EMOTIONS: { value: string; label: string; face: string }[] = [
  { value: "neutral", label: "Neutral", face: "😐" },
  { value: "happy", label: "Happy", face: "😊" },
  { value: "sad", label: "Sad", face: "😢" },
  { value: "angry", label: "Angry", face: "😠" },
  { value: "surprised", label: "Surprised", face: "😮" },
  { value: "fearful", label: "Fearful", face: "😨" },
  { value: "disgusted", label: "Disgusted", face: "🤢" },
];

/** The `emotion` option as one card per emotion. */
const EmotionCards = ({ run }: { run: Run }) => {
  useClaim("emotion");
  const o = run.option("emotion");
  if (!o) return null;
  const picked = String(run.values.emotion ?? o.default ?? "neutral");
  const shown = EMOTIONS.filter((e) => !o.values || o.values.includes(e.value));
  return (
    <Panel title="Emotion" description="How the line is delivered. Neutral adds no emotion token.">
      <div role="radiogroup" aria-label="Emotion" className="grid grid-cols-3 gap-2 sm:grid-cols-4">
        {shown.map((e) => (
          <button
            key={e.value}
            type="button"
            role="radio"
            aria-checked={picked === e.value}
            onClick={() => run.setValue("emotion", e.value)}
            className={cn(
              "flex flex-col items-center gap-1 rounded-lg border p-3 text-xs transition-colors hover:bg-accent",
              picked === e.value && "border-primary bg-accent font-medium ring-1 ring-primary"
            )}
          >
            <span aria-hidden className="text-2xl leading-none">
              {e.face}
            </span>
            {e.label}
          </button>
        ))}
      </div>
    </Panel>
  );
};

const Speak = ({ run }: { run: Run }) => (
  <Studio
    left={
      <>
        <TextPanel
          run={run}
          description="English text. Pick a speaker, then how they should sound."
          rows={6}
          examples={[
            { label: "Good news", text: "We did it! The release went out this morning and everything is working." },
            { label: "Bad news", text: "I waited at the station for an hour, but the last train had already gone." },
            { label: "Warning", text: "Please do not open that door. I told you twice, and I will not say it again." },
            { label: "Update", text: "The release checklist is almost complete, and the baseline run looks healthy." },
          ]}
        />
        <VoicePicker run={run} title="Speaker" description="Nine built-in speakers." />
        <EmotionCards run={run} />
      </>
    }
    right={
      <>
        <Panel title="Sampling">
          <Presets
            run={run}
            presets={[
              { label: "Steadier", values: { temperature: "0.7", top_k: "30" } },
              { label: "Default", values: { temperature: undefined, top_k: undefined } },
              { label: "Livelier", values: { temperature: "1.2", top_k: "80" } },
            ]}
          />
          <OptionSlider run={run} name="temperature" label="Temperature" min={0.1} max={2} />
          <OptionSlider run={run} name="top_k" label="Top K" min={1} max={200} />
          <OptionSlider
            run={run}
            name="min_tokens"
            label="Minimum length (tokens)"
            hint="The speech cannot end before this many tokens."
            min={0}
            max={500}
          />
          <OptionSlider
            run={run}
            name="max_tokens"
            label="Maximum length (tokens)"
            hint="0 uses all the room the model has left."
            min={0}
            max={2048}
          />
          <SeedField run={run} />
        </Panel>
        <LongText run={run} />
        <MoreOptions run={run} />
        <GenerateBar run={run} />
        <OutputPanel run={run} />
        <Note>
          The model's context holds at most 2048 tokens for prompt and speech together, so keep long-text chunks moderate.
          There is no voice cloning here.
        </Note>
      </>
    }
    below={<Takes run={run} />}
  />
);

const ui: FamilyUi = {
  title: "NeuTTS 2E",
  tagline: "English speech from nine built-in speakers, each with a choice of seven emotions.",
  group: "preset",
  sample: "We did it! The release went out this morning and everything is working.",
  views: [{ id: "speak", label: "Speak", View: Speak }],
};

export default ui;
