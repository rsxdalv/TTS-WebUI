// Ming 3.0 TTS: one tab per way of conditioning it (the template_name option). The structured templates accept only
// their own controls and no raw instruction, so every tab pins what it sends and clears the rest.
import React from "react";
import {
  Chips,
  GenerateBar,
  LanguagePicker,
  MoreOptions,
  OptionSlider,
  OutputPanel,
  Panel,
  ReferencePanel,
  SeedField,
  Studio,
  Takes,
  TextPanel,
  useClaim,
} from "../kit";
import { Textarea } from "../../components/ui/textarea";
import { Input } from "../../components/ui/input";
import { ENGLISH_TRAITS, Note, useDraft, useNoReference, useViewValues, VoiceDesigner } from "../shared/design";
import type { Run } from "../useRun";
import type { FamilyUi } from "../types";

/** What a tab sends unless it says otherwise: none of the template controls. */
const NONE = {
  instruct: undefined,
  speed: undefined,
  pitch: undefined,
  volume: undefined,
  emotion: undefined,
  dialect: undefined,
  voice_id: undefined,
};

/** The run with this tab's own reasons not to generate added. */
const needing = (run: Run, ...reasons: (string | false)[]): Run => ({
  ...run,
  blockers: [...run.blockers, ...reasons.filter((r): r is string => !!r)],
});

/** The settings, the button and the results: the same on every tab. */
const Output = ({ run, children }: { run: Run; children?: React.ReactNode }) => (
  <>
    <Panel title="Generation">
      {children}
      <OptionSlider run={run} name="guidance_scale" label="Guidance" min={0} max={5} step={0.1} />
      <SeedField run={run} />
    </Panel>
    <MoreOptions run={run} />
    <GenerateBar run={run} />
    <OutputPanel run={run} />
  </>
);

type Mode = "tts" | "multilingual" | "freeform";

const MODES: { label: string; value: Mode; title: string }[] = [
  { label: "Standard", value: "tts", title: "Plain speech or cloning, with an optional instruction" },
  { label: "Multilingual", value: "multilingual", title: "Name the language to speak" },
  { label: "Freeform", value: "freeform", title: "Your own raw conditioning text" },
];

const Speak = ({ run }: { run: Run }) => {
  const [mode, setMode] = useDraft(run, "speak-mode", "tts");
  const [instruct, setInstruct] = useDraft(run, "instruct");
  useViewValues(run, {
    ...NONE,
    template_name: mode === "tts" ? undefined : mode,
    instruct: mode === "multilingual" ? undefined : instruct.trim() || undefined,
  });
  const guarded = needing(
    run,
    mode === "multilingual" && !run.values.language && "pick a language",
    mode === "freeform" && !instruct.trim() && "write the raw instruction"
  );
  return (
    <Studio
      left={
        <>
          <TextPanel run={run} description="What Ming should say. Spell out numbers and abbreviations." rows={7} />
          <ReferencePanel
            run={run}
            hint="Optional: clone this voice. With the transcript the clip also sets the delivery; without it only the speaker. The clip is not saved."
          />
        </>
      }
      right={
        <Output run={guarded}>
          <Chips items={MODES} active={mode} onPick={setMode} />
          <LanguagePicker run={run} />
          {mode !== "multilingual" && (
            <div className="flex flex-col gap-1">
              <span className="text-sm font-medium">
                {mode === "freeform" ? "Raw instruction (required)" : "Instruction (optional)"}
              </span>
              <Textarea rows={2} aria-label="Instruction" value={instruct} onChange={(e) => setInstruct(e.target.value)} />
            </div>
          )}
        </Output>
      }
      below={<Takes run={run} />}
    />
  );
};

const Design = ({ run }: { run: Run }) => {
  const [desc, setDesc] = useDraft(run, "design", "A calm adult man with a clear, warm voice.");
  useNoReference(run);
  useViewValues(run, { ...NONE, template_name: "voice_design", instruct: desc.trim() || undefined });
  return (
    <Studio
      left={
        <>
          <VoiceDesigner
            value={desc}
            onChange={setDesc}
            traits={ENGLISH_TRAITS}
            compose={(p) => (p.length ? `A voice that is ${p.join(", ")}.` : "")}
            presets={[
              { label: "Warm narrator", value: "A calm adult man with a clear, warm voice." },
              { label: "Bright host", value: "A cheerful young woman speaking with energy and a quick pace." },
              { label: "Old storyteller", value: "An elderly man with a low, gentle voice, telling a story slowly." },
            ]}
          />
          <TextPanel run={run} rows={6} />
        </>
      }
      right={
        <Output run={needing(run, !desc.trim() && "describe the voice")}>
          <LanguagePicker run={run} />
        </Output>
      }
      below={<Takes run={run} />}
    />
  );
};

const LEVELS: { name: "speed" | "pitch" | "volume"; label: string; choices: { label: string; value: string }[] }[] = [
  {
    name: "speed",
    label: "Speed",
    choices: [
      { label: "Slow", value: "慢速" },
      { label: "Medium", value: "中速" },
      { label: "Fast", value: "快速" },
    ],
  },
  ...(["pitch", "volume"] as const).map((name) => ({
    name,
    label: name === "pitch" ? "Pitch" : "Volume",
    choices: [
      { label: "Low", value: "低" },
      { label: "Medium", value: "中" },
      { label: "High", value: "高" },
    ],
  })),
];

const Controls = ({ run }: { run: Run }) => {
  const [kind, setKind] = useDraft(run, "control-kind", "basic");
  const [speed, setSpeed] = useDraft(run, "speed", "中速");
  const [pitch, setPitch] = useDraft(run, "pitch");
  const [volume, setVolume] = useDraft(run, "volume");
  const [emotion, setEmotion] = useDraft(run, "emotion");
  const basic = kind === "basic";
  const levels = { speed: [speed, setSpeed], pitch: [pitch, setPitch], volume: [volume, setVolume] } as const;
  useViewValues(run, {
    ...NONE,
    template_name: kind,
    speed: basic ? speed || undefined : undefined,
    pitch: basic ? pitch || undefined : undefined,
    volume: basic ? volume || undefined : undefined,
    emotion: basic ? undefined : emotion.trim() || undefined,
  });
  const guarded = needing(
    run,
    basic && !speed && !pitch && !volume && "pick a speed, pitch or volume",
    !basic && !emotion.trim() && "name an emotion"
  );
  return (
    <Studio
      left={
        <>
          <TextPanel run={run} rows={6} />
          <ReferencePanel run={run} hint="Optional: keep this voice while the controls shape the delivery. The clip is not saved." />
        </>
      }
      right={
        <>
          <Panel title="Delivery" description="The model takes either the three levels or an emotion, not both.">
            <Chips
              items={[
                { label: "Levels", value: "basic" },
                { label: "Emotion", value: "emotion" },
              ]}
              active={kind}
              onPick={setKind}
            />
            {basic ? (
              LEVELS.map((l) => {
                const [value, set] = levels[l.name];
                return (
                  <div key={l.name} className="flex items-center gap-3">
                    <span className="w-16 text-sm">{l.label}</span>
                    <Chips items={l.choices} active={value} onPick={(v) => set(v === value ? "" : v)} />
                  </div>
                );
              })
            ) : (
              <div className="flex flex-col gap-1">
                <Input aria-label="Emotion" placeholder="Emotion label" value={emotion} onChange={(e) => setEmotion(e.target.value)} />
                <span className="text-xs text-muted-foreground">
                  A free label. audio.cpp's documentation does not list the ones the model knows.
                </span>
              </div>
            )}
          </Panel>
          <Output run={guarded}>
            <LanguagePicker run={run} />
          </Output>
        </>
      }
      below={<Takes run={run} />}
    />
  );
};

const VOICES = [
  { label: "Emma (US)", value: "US_Emma" },
  { label: "James (US)", value: "US_James" },
  { label: "George (UK)", value: "UK_George" },
  { label: "Charlotte (UK)", value: "UK_Charlotte" },
];

const BuiltIn = ({ run }: { run: Run }) => {
  const [voice, setVoice] = useDraft(run, "voice", "US_Emma");
  useNoReference(run);
  useViewValues(run, { ...NONE, template_name: "ip", voice_id: voice });
  return (
    <Studio
      left={
        <>
          <Panel title="Voice" description="Four built-in English voices.">
            <Chips items={VOICES} active={voice} onPick={setVoice} />
          </Panel>
          <TextPanel run={run} rows={7} />
        </>
      }
      right={<Output run={run} />}
      below={<Takes run={run} />}
    />
  );
};

const Dialect = ({ run }: { run: Run }) => {
  const [dialect, setDialect] = useDraft(run, "dialect", "cantonese");
  useViewValues(run, { ...NONE, template_name: "dialect", dialect });
  // The dialect template ignores the language option, so this tab does not offer it.
  useClaim("language");
  return (
    <Studio
      left={
        <>
          <Panel title="Dialect">
            <Chips
              items={[
                { label: "Cantonese", value: "cantonese" },
                { label: "Chuanyu (Sichuan)", value: "chuanyu dialect" },
              ]}
              active={dialect}
              onPick={setDialect}
            />
          </Panel>
          <TextPanel
            run={run}
            description="Chinese text, spoken in the dialect."
            rows={6}
            examples={[
              { label: "Greeting", text: "大家好，好高兴今日见到你哋。" },
              { label: "Weather", text: "今天天气很好，我们一起去公园散步吧。" },
            ]}
          />
          <ReferencePanel run={run} hint="Optional: keep this voice while it speaks the dialect. The clip is not saved." />
        </>
      }
      right={
        <>
          <Note>Only these two dialects are listed for the model.</Note>
          <Output run={run} />
        </>
      }
      below={<Takes run={run} />}
    />
  );
};

const ui: FamilyUi = {
  title: "Ming 3.0 TTS",
  tagline: "Multilingual 44.1 kHz speech in seven languages: clone a voice, describe one, or steer delivery and dialect.",
  group: "design",
  sample: "Good evening. The harbor is quiet tonight.",
  views: [
    { id: "speak", label: "Speak and clone", View: Speak },
    { id: "design", label: "Design", hint: "Describe a voice; no clip needed.", View: Design },
    { id: "controls", label: "Controls", hint: "Speed, pitch and volume levels, or an emotion.", View: Controls },
    { id: "voices", label: "Built-in voices", View: BuiltIn },
    { id: "dialect", label: "Dialect", hint: "Chinese dialect speech.", View: Dialect },
  ],
};

export default ui;
