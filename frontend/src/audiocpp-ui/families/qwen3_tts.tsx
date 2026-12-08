// Qwen3-TTS comes as three checkpoints with one family id: Base clones a clip, VoiceDesign makes a voice from a
// description, CustomVoice has named speakers. Each tab says when the chosen checkpoint is not the one it needs.
import React from "react";
import {
  Chips,
  GenerateBar,
  LanguagePicker,
  MoreOptions,
  OptionSlider,
  OptionToggle,
  OutputPanel,
  Panel,
  Presets,
  ReferencePanel,
  SeedField,
  Studio,
  Takes,
  TextPanel,
  useClaim,
} from "../kit";
import { Note, useDraft, useNoReference, useViewValues, VoiceDesigner } from "../shared/design";
import type { Run } from "../useRun";
import type { FamilyUi } from "../types";

type Checkpoint = "base" | "voicedesign" | "customvoice";

const checkpoint = (run: Run): Checkpoint => {
  const id = run.model.id.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (id.includes("voicedesign")) return "voicedesign";
  if (id.includes("customvoice")) return "customvoice";
  return "base";
};

/** The run with this tab's own reasons not to generate. */
const blocked = (run: Run, ...why: (string | false)[]): Run => ({
  ...run,
  blockers: [...run.blockers, ...why.filter((w): w is string => !!w)],
});

const Delivery = ({ run }: { run: Run }) => (
  <Panel title="Delivery">
    <LanguagePicker run={run} />
    <Presets
      run={run}
      presets={[
        { label: "Steady", values: { temperature: "0.6" } },
        { label: "Default", values: { temperature: undefined } },
        { label: "Livelier", values: { temperature: "1.1" } },
      ]}
    />
    <OptionSlider run={run} name="temperature" label="Temperature" min={0.1} max={2} />
    <OptionSlider run={run} name="top_p" label="Top P" min={0} max={1} />
    <OptionSlider run={run} name="top_k" label="Top K" min={0} max={200} />
    <OptionSlider run={run} name="repetition_penalty" label="Repetition penalty" min={0.8} max={2} step={0.01} />
    <SeedField run={run} />
  </Panel>
);

const Result = ({ run, label }: { run: Run; label?: string }) => (
  <>
    <Delivery run={run} />
    <MoreOptions run={run} />
    <GenerateBar run={run} label={label} />
    <OutputPanel run={run} />
  </>
);

const Clone = ({ run }: { run: Run }) => {
  useViewValues(run, { instruct: undefined, voice_id: undefined });
  const base = checkpoint(run) === "base";
  const embeddingOnly = run.values.x_vector_only_mode === true;
  const gated = blocked(
    run,
    !base && "choose a Base model to clone",
    base && !run.reference && "choose a reference clip",
    base && !!run.reference && !embeddingOnly && !run.refText.trim() && "write what the clip says (or turn on voice only)"
  );
  return (
    <Studio
      left={
        <>
          {!base && <Note>Cloning needs the Base checkpoint. Pick a Base model above.</Note>}
          <ReferencePanel
            run={run}
            hint="3 seconds or more of clean speech, and the words it says. The clip is not saved."
          />
          <Panel title="Cloning mode">
            <OptionToggle
              run={run}
              name="x_vector_only_mode"
              label="Voice only (no transcript)"
              hint="Uses just the speaker's voice print, so the transcript can be left empty. With it off, the transcript is needed."
            />
          </Panel>
          <TextPanel run={run} description="What the cloned voice should say." />
        </>
      }
      right={<Result run={gated} label="Clone and speak" />}
      below={<Takes run={run} />}
    />
  );
};

const PRESET_VOICES = [
  { label: "Narrator", value: "A warm adult narrator with a calm, clear delivery." },
  { label: "Cheerful host", value: "A cheerful young woman with a bright voice and a lively pace." },
  { label: "Deep announcer", value: "A middle-aged man with a deep, resonant voice, speaking slowly and with confidence." },
  { label: "Gentle storyteller", value: "A soft-spoken elderly woman telling a bedtime story, slow and gentle." },
];

const Design = ({ run }: { run: Run }) => {
  const [description, setDescription] = useDraft(run, "design", PRESET_VOICES[0].value);
  useViewValues(run, { instruct: description.trim() ? description : undefined, voice_id: undefined });
  useNoReference(run);
  useClaim("x_vector_only_mode");
  const fits = checkpoint(run) === "voicedesign";
  return (
    <Studio
      left={
        <>
          {!fits && (
            <Note>
              Voice design needs the Qwen3-TTS 1.7B VoiceDesign checkpoint. This app installs only the Base model for now,
              so this tab cannot generate yet.
            </Note>
          )}
          <VoiceDesigner value={description} onChange={setDescription} presets={PRESET_VOICES} />
          <TextPanel run={run} description="What the designed voice should say." />
        </>
      }
      right={<Result run={blocked(run, !fits && "this tab needs the VoiceDesign checkpoint")} />}
      below={<Takes run={run} />}
    />
  );
};

const SPEAKERS = ["vivian", "serena", "uncle_fu", "dylan", "eric", "ryan", "aiden", "ono_anna", "sohee"];

const STYLES = [
  { label: "Plain", value: "" },
  { label: "Very happy", value: "Very happy." },
  { label: "Calm", value: "Speak calmly and softly." },
  { label: "Serious", value: "Speak in a serious, measured tone." },
  { label: "Excited", value: "Sound excited and energetic." },
];

const speakerName = (id: string) => id.split("_").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");

const Speakers = ({ run }: { run: Run }) => {
  const [speaker, setSpeaker] = useDraft(run, "speaker", "vivian");
  const [style, setStyle] = useDraft(run, "style");
  useViewValues(run, { voice_id: speaker, instruct: style.trim() ? style : undefined });
  useNoReference(run);
  useClaim("x_vector_only_mode");
  const fits = checkpoint(run) === "customvoice";
  const speakers = run.option("voice_id")?.values ?? SPEAKERS;
  return (
    <Studio
      left={
        <>
          {!fits && (
            <Note>
              Named speakers need the Qwen3-TTS 1.7B CustomVoice checkpoint. This app installs only the Base model for now,
              so this tab cannot generate yet.
            </Note>
          )}
          <Panel title="Speaker" description="The voices packaged with CustomVoice.">
            <Chips
              items={speakers.map((v) => ({ label: speakerName(v), value: v }))}
              active={speaker}
              onPick={setSpeaker}
            />
          </Panel>
          <Panel title="Style" description="Optional: how the speaker should say it.">
            <Chips items={STYLES} active={style} onPick={setStyle} />
            <input
              aria-label="Style instruction"
              className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              placeholder="Very happy."
              value={style}
              onChange={(e) => setStyle(e.target.value)}
            />
          </Panel>
          <TextPanel run={run} />
        </>
      }
      right={<Result run={blocked(run, !fits && "this tab needs the CustomVoice checkpoint")} />}
      below={<Takes run={run} />}
    />
  );
};

const ui: FamilyUi = {
  title: "Qwen3-TTS",
  tagline:
    "Speech in ten languages: clone a voice from a few seconds of audio, describe a new one, or direct a named speaker.",
  group: "design",
  sample: "Hello! This is Qwen3 TTS. I can borrow a voice from a short clip, or invent one from a description.",
  views: [
    { id: "clone", label: "Clone", hint: "Speak in the voice of your own clip (Base checkpoint).", View: Clone },
    { id: "design", label: "Voice design", hint: "Describe a voice in plain words (VoiceDesign checkpoint).", View: Design },
    { id: "speakers", label: "Preset speakers", hint: "Pick a packaged speaker and a style (CustomVoice checkpoint).", View: Speakers },
  ],
};

export default ui;
