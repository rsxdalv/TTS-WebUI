// Stable Audio 3: one studio for its three variants. Medium and Small Music make music, Small SFX makes sound
// effects; the page follows the variant. Only text to audio: the app cannot send it a source clip.
import React from "react";
import {
  GenerateBar,
  MoreOptions,
  OptionSelect,
  OptionSlider,
  OptionText,
  OutputPanel,
  Panel,
  SeedField,
  Studio,
  Takes,
  TextPanel,
} from "../kit";
import { DurationField, Hide, NotHere, PromptBoard, StyleTags, useDefault } from "../shared/music";
import { useStored, type Run } from "../useRun";
import type { FamilyUi } from "../types";

const MUSIC_SAMPLE = "uplifting house music with bright synths and festival drums";
const SFX_SAMPLE = "footsteps on gravel, close perspective, crisp natural stone texture";

type Kind = "music" | "sfx";

const LENGTH: Record<Kind, { start: string; max: number; picks: number[] }> = {
  music: { start: "30", max: 180, picks: [10, 30, 60, 120, 180] },
  sfx: { start: "8", max: 30, picks: [3, 5, 8, 15, 30] },
};

const MUSIC_TAGS = [
  { label: "Genre", items: ["house", "ambient", "downtempo", "cinematic", "lo-fi hip hop", "synthwave", "jazz", "folk"] },
  { label: "Instruments", items: ["bright synths", "soft piano", "evolving strings", "deep bass", "festival drums", "acoustic guitar"] },
  { label: "Mood", items: ["uplifting", "mellow", "dreamy", "tense", "warm", "energetic"] },
];

const MUSIC_IDEAS = [
  {
    label: "Dance and electronic",
    items: [
      { label: "Festival house", prompt: MUSIC_SAMPLE, seconds: 30 },
      { label: "Downtempo", prompt: "mellow downtempo music with deep bass and soft pads", seconds: 60 },
    ],
  },
  {
    label: "Score and calm",
    items: [
      { label: "Cinematic ambient", prompt: "wide cinematic ambient music with soft piano and evolving strings", seconds: 60 },
      { label: "Acoustic morning", prompt: "warm acoustic guitar, light percussion, relaxed morning mood", seconds: 30 },
    ],
  },
];

const SFX_IDEAS = [
  {
    label: "Movement",
    items: [
      { label: "Footsteps on gravel", prompt: SFX_SAMPLE, seconds: 8 },
      { label: "Wooden door", prompt: "an old wooden door creaking open slowly, then closing with a solid thud", seconds: 5 },
    ],
  },
  {
    label: "Weather and nature",
    items: [
      { label: "Rain and thunder", prompt: "steady rain on a wooden roof with distant rolling thunder", seconds: 15 },
      { label: "Forest morning", prompt: "birds calling in a quiet forest at dawn, light wind in the leaves", seconds: 15 },
    ],
  },
  {
    label: "Machines",
    items: [
      { label: "Car passing", prompt: "a car passing by quickly on a wet road, left to right", seconds: 5 },
      { label: "Keyboard typing", prompt: "fast typing on a mechanical keyboard, close and dry", seconds: 8 },
    ],
  },
  {
    label: "Impacts",
    items: [
      { label: "Glass breaking", prompt: "a glass bottle shattering on a stone floor", seconds: 3 },
      { label: "Deep boom", prompt: "a deep cinematic impact boom with a long low tail", seconds: 5 },
    ],
  },
];

/**
 * The prompt and the length are stored per family, but a song prompt and 30 seconds are no use to the sound effect
 * variant: each kind keeps its own pair, swapped when the variant changes kind.
 */
const usePerKind = (run: Run, kind: Kind) => {
  const [memo, setMemo] = useStored<{ kind: Kind; texts: Partial<Record<Kind, string>>; lengths: Partial<Record<Kind, string>> }>(
    "audiocpp-ui:stable_audio:kinds",
    { kind: "music", texts: {}, lengths: {} }
  );
  React.useEffect(() => {
    if (memo.kind === kind) return;
    const length = typeof run.values.duration_sec === "string" ? run.values.duration_sec : undefined;
    const remembered = memo.lengths[kind];
    setMemo({
      kind,
      texts: { ...memo.texts, [memo.kind]: run.text },
      lengths: { ...memo.lengths, [memo.kind]: length },
    });
    run.setText(memo.texts[kind] ?? (kind === "sfx" ? SFX_SAMPLE : MUSIC_SAMPLE));
    if (remembered !== undefined || length !== undefined) run.setValue("duration_sec", remembered);
    // Only a change of kind swaps; the view is remounted when the variant changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind]);
};

const Create = ({ run }: { run: Run }) => {
  const kind: Kind = run.model.task === "sfx" ? "sfx" : "music";
  const sfx = kind === "sfx";
  const length = LENGTH[kind];
  // Before the swap below: a remembered length wins over this starting one.
  useDefault(run, "duration_sec", length.start);
  usePerKind(run, kind);
  const reset = () => {
    run.reset();
    if (sfx) run.setText(SFX_SAMPLE);
  };
  return (
    <Studio
      left={
        <>
          <TextPanel
            run={run}
            title={sfx ? "Sound description" : "Music description"}
            description={
              sfx
                ? "Say what makes the sound, how close it is and what it is made of. English only."
                : "Genre, instruments, mood and tempo. English only."
            }
            placeholder={sfx ? "Describe the sound..." : "Describe the music..."}
            rows={4}
          />
          {sfx ? (
            <PromptBoard run={run} title="Sound board" categories={SFX_IDEAS} />
          ) : (
            <>
              <StyleTags run={run} groups={MUSIC_TAGS} />
              <PromptBoard run={run} title="Music ideas" categories={MUSIC_IDEAS} />
            </>
          )}
        </>
      }
      right={
        <>
          <Panel title="Length and content">
            <DurationField run={run} max={length.max} picks={length.picks} />
            <OptionText run={run} name="negative_prompt" label="Avoid" placeholder="What you do not want to hear" />
          </Panel>
          <Panel title="Sampling">
            <OptionSlider run={run} name="num_inference_steps" label="Diffusion steps" min={1} max={50} />
            <OptionSlider run={run} name="guidance_scale" label="Guidance" min={0} max={10} step={0.1} />
            <OptionSelect run={run} name="sampler_mode" label="Sampler" />
            <SeedField run={run} />
          </Panel>
          <MoreOptions run={run} />
          <Hide
            names={[
              "prompt",
              "batch_size",
              "init_noise_level",
              "audio_input_kind",
              "inpaint_mask_start_sec",
              "inpaint_mask_end_sec",
            ]}
          />
          <NotHere
            items={[
              "Init audio and inpainting start from a source clip, which this app cannot send.",
              "Batches of several prompts: one request makes one clip here.",
            ]}
          />
          <GenerateBar run={{ ...run, reset }} label={sfx ? "Generate sound" : "Generate music"} />
          <OutputPanel run={run} label={sfx ? "Generated sound" : "Generated music"} />
        </>
      }
      below={<Takes run={run} />}
    />
  );
};

const ui: FamilyUi = {
  title: "Stable Audio 3",
  tagline: "Music or sound effects from an English description. Pick the music or the sound effect variant. Powered by Stability AI.",
  group: "music",
  sample: MUSIC_SAMPLE,
  views: [{ id: "create", label: "Create", View: Create }],
};

export default ui;
