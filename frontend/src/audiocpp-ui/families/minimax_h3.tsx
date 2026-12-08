// MiniMax-H3: a joint audio/video model used here for its audio. Everything is one descriptive prompt, so the spoken
// scene view is a small composer that writes that prompt (after the radio studio example in audio.cpp's docs).
import React from "react";
import { PlusIcon, Trash2Icon } from "lucide-react";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { Label } from "../../components/ui/label";
import { Slider } from "../../components/ui/slider";
import { Textarea } from "../../components/ui/textarea";
import {
  Chips,
  GenerateBar,
  MoreOptions,
  OptionAuto,
  OptionSelect,
  OptionSlider,
  OptionText,
  OutputPanel,
  Panel,
  Presets,
  SeedField,
  Studio,
  Takes,
  TextPanel,
  useClaim,
} from "../kit";
import { Hide, PromptBoard, StyleTags, useDefault } from "../shared/music";
import { useStored, type Run } from "../useRun";
import type { FamilyUi } from "../types";

// ---- the spoken scene ----

type Speaker = { name: string; manner: string; line: string };
type Scene = { setting: string; speakers: Speaker[]; ending: string };

const NUMBERS = ["one", "two", "three", "four", "five", "six", "seven", "eight"];
const speakerName = (i: number) => `Speaker ${NUMBERS[i] ?? i + 1}`;

const FIRST_SCENE: Scene = {
  setting: "A lively two speaker comedy scene in a small radio studio",
  speakers: [
    {
      name: "Speaker one",
      manner: "cheerful",
      line: "Welcome back, everyone, today we are testing a microphone that only records embarrassing truths.",
    },
    { name: "Speaker two", manner: "dry", line: "That explains why it kept calling me a sandwich with ambition." },
  ],
  ending: "The speakers laugh and continue with clear natural voices, quick timing, and no background music.",
};

const sentence = (s: string) => {
  const t = s.trim();
  return !t || /[.!?]$/.test(t) ? t : `${t}.`;
};

const compose = ({ setting, speakers, ending }: Scene) =>
  [
    sentence(setting),
    ...speakers
      .map((s, i) => {
        const line = s.line.trim().replace(/"/g, "'");
        if (!line) return "";
        const manner = s.manner.trim() ? `, ${s.manner.trim()},` : "";
        return `${s.name.trim() || speakerName(i)}${manner} says, "${sentence(line)}"`;
      })
      .filter(Boolean),
    sentence(ending),
  ]
    .filter(Boolean)
    .join(" ");

const SceneComposer = ({ scene, onChange }: { scene: Scene; onChange: (s: Scene) => void }) => {
  const patch = (p: Partial<Scene>) => onChange({ ...scene, ...p });
  const speaker = (at: number, p: Partial<Speaker>) =>
    patch({ speakers: scene.speakers.map((s, i) => (i === at ? { ...s, ...p } : s)) });
  return (
    <Panel
      title="Scene"
      description="Who is where, and what they say. Every change here rewrites the prompt below."
      actions={
        <Button variant="ghost" size="sm" onClick={() => onChange({ ...scene })}>
          Rewrite prompt
        </Button>
      }
    >
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="h3-setting">Setting</Label>
        <Input id="h3-setting" value={scene.setting} onChange={(e) => patch({ setting: e.target.value })} />
      </div>
      {scene.speakers.map((s, i) => (
        <div key={i} className="flex flex-col gap-2 rounded-md border p-3">
          <div className="flex items-center gap-2">
            <Input
              aria-label={`Name of speaker ${i + 1}`}
              placeholder={speakerName(i)}
              value={s.name}
              onChange={(e) => speaker(i, { name: e.target.value })}
            />
            <Input
              aria-label={`Manner of speaker ${i + 1}`}
              placeholder="manner: calm, excited..."
              value={s.manner}
              onChange={(e) => speaker(i, { manner: e.target.value })}
            />
            <Button
              variant="ghost"
              size="sm"
              title="Remove speaker"
              disabled={scene.speakers.length < 2}
              onClick={() => patch({ speakers: scene.speakers.filter((_, j) => j !== i) })}
            >
              <Trash2Icon className="h-4 w-4" />
            </Button>
          </div>
          <Textarea
            rows={2}
            aria-label={`Line of speaker ${i + 1}`}
            placeholder="What this speaker says"
            value={s.line}
            onChange={(e) => speaker(i, { line: e.target.value })}
          />
        </div>
      ))}
      <Button
        variant="outline"
        size="sm"
        className="self-start"
        onClick={() =>
          patch({ speakers: [...scene.speakers, { name: speakerName(scene.speakers.length), manner: "", line: "" }] })
        }
      >
        <PlusIcon className="mr-1 h-4 w-4" /> Add speaker
      </Button>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="h3-ending">How it plays out</Label>
        <Textarea id="h3-ending" rows={2} value={scene.ending} onChange={(e) => patch({ ending: e.target.value })} />
      </div>
    </Panel>
  );
};

// ---- settings every view shares ----

const FPS = 24;
const framesFor = (seconds: number) => String(seconds * FPS + 1);

/** The model's length is a video frame count at 24 fps; this offers it in seconds. */
const LengthField = ({ run }: { run: Run }) => {
  useClaim("num_frames");
  const o = run.option("num_frames");
  if (!o) return null;
  const raw = typeof run.values.num_frames === "string" ? run.values.num_frames : "";
  const frames = Number(raw || o.default || 124);
  const set = (v: string) => run.setValue("num_frames", v || undefined);
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <Label>Length</Label>
        <span className="text-xs text-muted-foreground">
          about {(frames / FPS).toFixed(1)} s ({frames} frames)
        </span>
      </div>
      <Chips
        items={[
          { label: "Default", value: "" },
          ...[5, 10, 20, 30].map((s) => ({ label: `${s} s`, value: framesFor(s) })),
        ]}
        active={raw}
        onPick={set}
      />
      <Slider
        aria-label="Length in seconds"
        min={1}
        max={60}
        step={1}
        value={[Math.max(1, Math.min(60, Math.round(frames / FPS)))]}
        onValueChange={([s]) => set(framesFor(s))}
      />
    </div>
  );
};

const Warning = () => (
  <div className="rounded-md border border-amber-300 p-3 text-sm text-amber-700">
    This model will probably not run here yet. The app starts it as a speech model (task tts) with
    text_encoder_q4_k.gguf as its main file; audio.cpp runs it with task gen from dit.gguf. It is also a 31 GB download.
  </div>
);

const Settings = ({ run }: { run: Run }) => {
  // A small video canvas, as the docs' audio-only command uses: the picture is not wanted here.
  useDefault(run, "height", "32");
  useDefault(run, "width", "32");
  return (
    <>
      <Hide names={["return_video"]} />
      <Panel title="Generation">
        <LengthField run={run} />
        <Presets
          run={run}
          presets={[
            { label: "Draft (20 steps)", values: { num_inference_steps: "20" } },
            { label: "Full (50 steps)", values: { num_inference_steps: undefined } },
          ]}
        />
        <OptionSlider run={run} name="num_inference_steps" label="Steps" min={1} max={100} step={1} />
        <OptionSlider run={run} name="guidance_scale" label="Guidance" min={1} max={8} step={0.1} />
        <OptionText
          run={run}
          name="negative_prompt"
          label="Avoid"
          placeholder="background noise, music"
          hint="Used only when guidance is not 1."
        />
        <OptionSelect run={run} name="sampler_mode" label="Sampler" />
        <SeedField run={run} />
      </Panel>
      <details className="rounded-lg border bg-card p-4 text-sm">
        <summary className="cursor-pointer font-medium">Memory and acceleration</summary>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <OptionAuto run={run} name="text_layerwise" label="Layerwise prompt encoder" hint="Less memory, slower." />
          <OptionAuto run={run} name="text_layerwise_batch" label="Encoder layers per group" />
          <OptionAuto run={run} name="dit_layerwise" label="Layerwise denoiser" hint="Less memory, slower." />
          <OptionAuto run={run} name="dit_layerwise_batch" label="Denoiser blocks per group" />
          <OptionAuto run={run} name="dit_mlp_chunk_tokens" label="MLP chunk tokens" hint="0 turns chunking off." />
          <OptionSelect
            run={run}
            name="dit_acceleration"
            label="Acceleration"
            hint="Needs the euler sampler and layerwise denoiser off; spectrum also needs guidance 1."
            choices={[
              { value: "none", label: "None" },
              { value: "first_block_cache", label: "First block cache" },
              { value: "spectrum", label: "Spectrum" },
            ]}
          />
        </div>
      </details>
      <MoreOptions run={run} />
    </>
  );
};

// ---- views ----

/** Each view keeps its own prompt, so a music prompt does not overwrite the scene and the other way round. */
const useDraft = (run: Run, view: string, initial: string) => {
  const [draft, setDraft] = useStored(`audiocpp-ui:minimax_h3:draft:${view}`, initial);
  const loaded = React.useRef(false);
  const { text, setText } = run;
  React.useEffect(() => {
    setText(draft);
    // Only when the view opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  React.useEffect(() => {
    if (loaded.current) setDraft(text);
    else loaded.current = true;
  }, [text, setDraft]);
};

const Layout = ({ run, initial, left }: { run: Run; initial: string; left: React.ReactNode }) => (
  <Studio
    left={left}
    right={
      <>
        <Warning />
        <Settings run={run} />
        <GenerateBar
          run={{
            ...run,
            reset: () => {
              run.reset();
              run.setText(initial);
            },
          }}
          label="Generate audio"
        />
        <OutputPanel run={run} />
      </>
    }
    below={<Takes run={run} />}
  />
);

const SceneView = ({ run }: { run: Run }) => {
  const initial = compose(FIRST_SCENE);
  useDraft(run, "scene", initial);
  const [scene, setScene] = useStored<Scene>("audiocpp-ui:minimax_h3:scene", FIRST_SCENE);
  const change = (s: Scene) => {
    setScene(s);
    run.setText(compose(s));
  };
  return (
    <Layout
      run={{
        ...run,
        reset: () => {
          run.reset();
          setScene(FIRST_SCENE);
        },
      }}
      initial={initial}
      left={
        <>
          <SceneComposer scene={scene} onChange={change} />
          <TextPanel run={run} title="Scene prompt" description="This is what is sent. You can edit it by hand." rows={7} />
        </>
      }
    />
  );
};

const MUSIC = "warm lo-fi hip hop, soft electric piano, mellow drums, no vocals";

const MusicView = ({ run }: { run: Run }) => {
  useDraft(run, "music", MUSIC);
  return (
    <Layout
      run={run}
      initial={MUSIC}
      left={
        <>
          <TextPanel run={run} title="Music prompt" description="Describe the style, instruments and mood." rows={4} />
          <StyleTags
            run={run}
            groups={[
              { label: "Style", items: ["lo-fi hip hop", "cinematic orchestral", "synth pop", "acoustic folk", "jazz trio"] },
              { label: "Instruments", items: ["electric piano", "acoustic guitar", "strings", "analog synths", "upright bass"] },
              { label: "Mood", items: ["warm", "uplifting", "tense", "dreamy", "melancholic"] },
              { label: "Vocals", items: ["no vocals", "female vocals", "male vocals", "choir"] },
            ]}
          />
        </>
      }
    />
  );
};

const SOUND = "Steady rain on a wooden roof, with distant rolling thunder and no music.";

const SoundView = ({ run }: { run: Run }) => {
  useDraft(run, "sound", SOUND);
  return (
    <Layout
      run={run}
      initial={SOUND}
      left={
        <>
          <TextPanel run={run} title="Sound prompt" description="Describe what happens, where, and how it sounds." rows={4} />
          <PromptBoard
            run={run}
            categories={[
              {
                label: "Nature",
                items: [
                  { label: "Rain on a roof", prompt: SOUND },
                  { label: "Forest morning", prompt: "A quiet forest at dawn, birds calling nearby, a light breeze in the leaves." },
                ],
              },
              {
                label: "Places",
                items: [
                  { label: "Busy café", prompt: "A busy café with murmuring voices, clinking cups and a hissing espresso machine." },
                  { label: "Train platform", prompt: "A train platform, an approaching train, squealing brakes and doors sliding open." },
                ],
              },
              {
                label: "Actions",
                items: [
                  { label: "Footsteps on gravel", prompt: "Slow footsteps on gravel, close perspective, crisp stone texture." },
                  { label: "Door and keys", prompt: "Keys jingle, a lock turns, and a heavy wooden door creaks open." },
                ],
              },
              {
                label: "Fiction",
                items: [
                  { label: "Spaceship hum", prompt: "The low hum of a spaceship bridge with soft electronic beeps and airy ventilation." },
                  { label: "Magic spell", prompt: "A shimmering magic spell builds with sparkling chimes and ends in a deep whoosh." },
                ],
              },
            ]}
          />
        </>
      }
    />
  );
};

const ui: FamilyUi = {
  title: "MiniMax-H3",
  tagline: "Generates a whole audio scene from one description: talking characters, music or sound. Experimental and very large.",
  group: "music",
  sample: compose(FIRST_SCENE),
  views: [
    { id: "scene", label: "Spoken scene", View: SceneView },
    { id: "music", label: "Music", View: MusicView },
    { id: "sound", label: "Sound", View: SoundView },
  ],
};

export default ui;
