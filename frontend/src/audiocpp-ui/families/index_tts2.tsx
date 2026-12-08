// IndexTTS2: a cloned voice whose emotion is set apart from it. Each tab is one way to set the emotion, and only the
// open tab's emotion settings are sent. The order of the eight strengths is upstream index-tts's.
import React from "react";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { Slider } from "../../components/ui/slider";
import {
  Chips,
  GenerateBar,
  MoreOptions,
  OptionSelect,
  OptionSlider,
  OptionText,
  OptionToggle,
  OutputPanel,
  Panel,
  ReferencePanel,
  Studio,
  Takes,
  TextPanel,
  useClaim,
} from "../kit";
import { LengthNote, LongFormPanel, SamplingPanel } from "../shared/expressive";
import { useStored, type Run } from "../useRun";
import type { FamilyUi } from "../types";

const EMOTIONS = [
  { name: "Happy", icon: "😊" },
  { name: "Angry", icon: "😠" },
  { name: "Sad", icon: "😢" },
  { name: "Afraid", icon: "😨" },
  { name: "Disgusted", icon: "🤢" },
  { name: "Melancholic", icon: "🌧️" },
  { name: "Surprised", icon: "😲" },
  { name: "Calm", icon: "😌" },
];

const NONE = [0, 0, 0, 0, 0, 0, 0, 0];

const PRESETS: { label: string; mix: number[] }[] = [
  { label: "Off", mix: NONE },
  { label: "Joyful", mix: [0.8, 0, 0, 0, 0, 0, 0.2, 0] },
  { label: "Furious", mix: [0, 0.9, 0, 0, 0.1, 0, 0, 0] },
  { label: "Heartbroken", mix: [0, 0, 0.7, 0, 0, 0.4, 0, 0] },
  { label: "Terrified", mix: [0, 0, 0, 0.8, 0, 0, 0.3, 0] },
  { label: "Wistful", mix: [0, 0, 0, 0, 0, 0.7, 0, 0.3] },
  { label: "Astonished", mix: [0.2, 0, 0, 0, 0, 0, 0.8, 0] },
  { label: "Soothing", mix: [0.1, 0, 0, 0, 0, 0, 0, 0.8] },
];

const parseMix = (v: string | boolean | undefined): number[] | null => {
  if (typeof v !== "string") return null;
  const n = v.split(",").map(Number);
  return n.length === 8 && n.every(Number.isFinite) ? n : null;
};

/** IndexTTS2.5 has more languages and pronunciation overrides than 2.0. */
const is25 = (run: Run) => /tts[-_ ]?2[._]5/i.test(`${run.model.id} ${run.model.name}`);

/** Drops the emotion settings another tab made, so the open tab alone decides. */
const useOnlyEmotion = (run: Run, keep: "none" | "mix" | "text") => {
  const { setValue, values } = run;
  React.useEffect(() => {
    const drop = [
      ...(keep === "mix" ? [] : ["emotion_vector", "use_random_emotion"]),
      ...(keep === "text" ? [] : ["use_emotion_text", "emotion_text"]),
      ...(keep === "none" ? ["emotion_alpha"] : []),
    ];
    for (const n of drop) if (values[n] !== undefined) setValue(n, undefined);
  }, [keep, setValue, values]);
};

const EmotionMixer = ({ run }: { run: Run }) => {
  const [stored, setStored] = useStored<number[]>("audiocpp-ui:index_tts2:mix", NONE);
  const mix = parseMix(run.values.emotion_vector) ?? stored;
  const { setValue } = run;
  const apply = (next: number[]) => {
    setStored(next);
    setValue("emotion_vector", next.some((x) => x > 0) ? next.join(",") : undefined);
  };
  useOnlyEmotion(run, "mix");
  useClaim("emotion_vector", "emotion_text", "use_emotion_text");
  // The mix last used comes back when the tab is opened again.
  React.useEffect(() => {
    if (run.values.emotion_vector === undefined && stored.some((x) => x > 0)) setValue("emotion_vector", stored.join(","));
    // only on opening the tab
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const active = PRESETS.find((p) => p.mix.every((x, i) => x === mix[i]))?.label;
  return (
    <Panel title="Emotion mixer" description="How strongly each feeling colours the voice. All at zero keeps the clip's own mood.">
      <Chips
        items={PRESETS.map((p) => ({ label: p.label, value: p.label }))}
        active={active}
        onPick={(label) => apply(PRESETS.find((p) => p.label === label)!.mix)}
      />
      <div className="grid gap-x-6 gap-y-1 sm:grid-cols-2">
        {EMOTIONS.map((e, i) => (
          <div key={e.name} className="flex flex-col">
            <div className="flex items-center justify-between text-sm">
              <span>
                <span aria-hidden>{e.icon}</span> {e.name}
              </span>
              <span className="tabular-nums text-muted-foreground">{mix[i].toFixed(2)}</span>
            </div>
            <Slider
              aria-label={e.name}
              min={0}
              max={1}
              step={0.05}
              value={[mix[i]]}
              onValueChange={([v]) => apply(mix.map((x, j) => (j === i ? v : x)))}
            />
          </div>
        ))}
      </div>
      <OptionSlider run={run} name="emotion_alpha" label="Overall strength" min={0} max={1} />
      <OptionToggle run={run} name="use_random_emotion" label="Random emotion samples" hint="Varies the take; the likeness to the clip may drop." />
    </Panel>
  );
};

const EmotionText = ({ run }: { run: Run }) => {
  useOnlyEmotion(run, "text");
  useClaim("emotion_vector", "use_emotion_text", "use_random_emotion");
  const { setValue, values } = run;
  React.useEffect(() => {
    if (values.use_emotion_text !== true) setValue("use_emotion_text", true);
  }, [setValue, values.use_emotion_text]);
  return (
    <Panel
      title="Describe the emotion"
      description="A line that carries the mood; the model reads the emotion out of it. Empty: it is read from the text itself."
    >
      <OptionText
        run={run}
        name="emotion_text"
        label="Mood line"
        rows={2}
        placeholder="你吓死我了！你是鬼吗？"
        suggestions={[
          { label: "Scared", value: "You scared me to death! Are you a ghost?" },
          { label: "Thrilled", value: "I can't believe it, we actually won!" },
          { label: "Annoyed", value: "How many times do I have to tell you? Stop that." },
          { label: "Grieving", value: "I miss her so much it hurts to breathe." },
        ]}
      />
      <OptionSlider run={run} name="emotion_alpha" label="Strength" min={0} max={1} hint="Around 0.6 usually sounds natural." />
    </Panel>
  );
};

const Natural = ({ run }: { run: Run }) => {
  useOnlyEmotion(run, "none");
  useClaim("emotion_vector", "emotion_text", "use_emotion_text", "use_random_emotion", "emotion_alpha");
  return null;
};

/** `<word|pronunciation>`: pinyin, CMU phonemes or kana (IndexTTS2.5 only). */
const Pronounce = ({ run }: { run: Run }) => {
  const [word, setWord] = React.useState("");
  const [say, setSay] = React.useState("");
  return (
    <Panel title="Pronunciation" description="Force how a word is said, with pinyin, CMU phonemes or kana.">
      <div className="flex flex-wrap gap-2">
        <Input className="w-36" aria-label="Word" placeholder="Word" value={word} onChange={(e) => setWord(e.target.value)} />
        <Input className="min-w-40 flex-1" aria-label="Pronunciation" placeholder="Pronunciation" value={say} onChange={(e) => setSay(e.target.value)} />
        <Button
          variant="outline"
          disabled={!word.trim() || !say.trim()}
          onClick={() => {
            run.setText(`${run.text}<${word.trim()}|${say.trim()}>`);
            setWord("");
            setSay("");
          }}
        >
          Add to text
        </Button>
      </div>
    </Panel>
  );
};

const makeView = (Emotion: React.FC<{ run: Run }>) => {
  const View = ({ run }: { run: Run }) => {
    const v25 = is25(run);
    // `text` repeats the main text; 2.0 refuses switching normalization off.
    useClaim("text", "language", ...(v25 ? [] : ["text_normalization"]));
    const gated = run.reference ? run : { ...run, blockers: [...run.blockers, "choose a reference voice"] };
    const languages = v25 ? ["auto", "zh", "en", "ja", "es", "ar"] : ["zh", "en"];
    const names: Record<string, string> = { auto: "Auto", zh: "Chinese", en: "English", ja: "Japanese", es: "Spanish", ar: "Arabic" };
    return (
      <Studio
        left={
          <>
            <TextPanel run={run} description="What the cloned voice should say." />
            <LengthNote run={run} />
            <ReferencePanel
              run={run}
              title="Speaker voice"
              hint="Required: 6 to 30 seconds of clean speech. It gives the timbre; the emotion is set separately. The clip is not saved."
            />
            <Emotion run={run} />
            {v25 && <Pronounce run={run} />}
          </>
        }
        right={
          <>
            <Panel title="Delivery">
              <OptionSelect run={run} name="language" label="Language" choices={languages.map((c) => ({ value: c, label: names[c] }))} />
              <OptionSlider run={run} name="duration_scale" label="Length (higher is slower)" min={0.5} max={2} />
              <OptionSlider run={run} name="interval_silence_ms" label="Pause between segments (ms)" min={0} max={1000} step={25} />
              {v25 && <OptionToggle run={run} name="text_normalization" label="Spell out numbers and symbols" />}
            </Panel>
            <GenerateBar run={gated} />
            <OutputPanel run={run} />
            <SamplingPanel run={run} repetition={{ min: 1, max: 20, step: 0.5 }}>
              <OptionSlider run={run} name="num_beams" label="Beams" min={1} max={8} step={1} />
              <OptionToggle run={run} name="do_sample" label="Sample" />
            </SamplingPanel>
            <LongFormPanel run={run}>
              <OptionSlider run={run} name="text_chunk_tokens" label="Text tokens per segment" min={20} max={600} step={10} />
            </LongFormPanel>
            <MoreOptions run={run} />
          </>
        }
        below={<Takes run={run} />}
      />
    );
  };
  return View;
};

const ui: FamilyUi = {
  title: "IndexTTS2",
  tagline: "Clones a voice and sets its emotion separately: mix eight feelings or describe the mood in words.",
  group: "expressive",
  sample: "I waited by the window all evening, and then the phone finally rang.",
  views: [
    { id: "mixer", label: "Emotion mixer", View: makeView(EmotionMixer) },
    { id: "describe", label: "Describe emotion", View: makeView(EmotionText) },
    { id: "natural", label: "Natural", hint: "The emotion follows the speaker clip.", View: makeView(Natural) },
  ],
};

export default ui;
