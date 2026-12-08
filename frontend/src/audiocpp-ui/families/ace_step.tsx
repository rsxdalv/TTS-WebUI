// ACE-Step 1.5: a song composer. Only the text2music route is offered: the other routes need source audio, which
// this app cannot send to a music model.
import React from "react";
import { Textarea } from "../../components/ui/textarea";
import {
  GenerateBar,
  MoreOptions,
  OptionSlider,
  OptionText,
  OptionToggle,
  OutputPanel,
  Panel,
  SeedField,
  Studio,
  Takes,
  TextPanel,
  useClaim,
} from "../kit";
import { DurationField, Hide, NotHere, PromptBoard, StyleTags } from "../shared/music";
import { useStored, type Run } from "../useRun";
import type { FamilyUi } from "../types";

/** Options of the editing routes (they need source audio), and the guidance turbo checkpoints ignore. */
const UNUSED = [
  "route",
  "track_name",
  "complete_track_classes",
  "repainting_start",
  "repainting_end",
  "repaint_mode",
  "repaint_strength",
  "audio_cover_strength",
  "cover_noise_strength",
  "guidance_scale",
];

const STYLES = [
  { label: "Genre", items: ["synth pop", "lo-fi hip hop", "acoustic folk", "rock", "house", "jazz", "cinematic"] },
  { label: "Instruments", items: ["rhodes piano", "acoustic guitar", "electric guitar", "strings", "synth pads", "punchy drums", "deep bass"] },
  { label: "Mood", items: ["uplifting", "mellow", "melancholic", "energetic", "dreamy", "dark"] },
];

const VOCALS = { label: "Vocals", items: ["clear female vocals", "clear male vocals", "soft vocals", "energetic vocals"] };

const useLyricsBackup = () => useStored<string>("audiocpp-ui:ace_step:lyrics", "");

const Q8Note = ({ run }: { run: Run }) =>
  /q8/i.test(`${run.model.id} ${run.model.name}`) ? (
    <div className="rounded-md border border-amber-300 p-3 text-sm text-amber-700">
      The model's docs warn that the planner of a Q8_0 build can sample badly and return a song unrelated to what you
      asked. The BF16 variant is the safer choice if you have the disk space and memory.
    </div>
  ) : null;

/** The lyrics live in the `lyrics` option; a copy survives a visit to the Instrumental tab. */
const Lyrics = ({ run }: { run: Run }) => {
  useClaim("lyrics");
  const [backup, setBackup] = useLyricsBackup();
  const { setValue } = run;
  const lyrics = typeof run.values.lyrics === "string" ? run.values.lyrics : "";
  const restored = React.useRef(false);
  React.useEffect(() => {
    if (restored.current) return;
    restored.current = true;
    if (run.values.lyrics === undefined && backup) setValue("lyrics", backup);
  }, [run.values.lyrics, backup, setValue]);
  if (!run.option("lyrics")) return null;
  return (
    <Panel
      title="Lyrics"
      description="What the singer sings. Left empty, no lyrics are sent."
      actions={<span className="text-xs text-muted-foreground">{lyrics.split("\n").filter((l) => l.trim()).length} lines</span>}
    >
      <Textarea
        aria-label="Lyrics"
        rows={10}
        placeholder={"We rise with the morning light\nThe river remembers our names"}
        value={lyrics}
        onChange={(e) => {
          setBackup(e.target.value);
          setValue("lyrics", e.target.value === "" ? undefined : e.target.value);
        }}
      />
    </Panel>
  );
};

/** Takes the lyrics out of the request while the Instrumental tab is open (the Song tab puts them back). */
const NoLyrics = ({ run }: { run: Run }) => {
  useClaim("lyrics", "language");
  const [, setBackup] = useLyricsBackup();
  const { setValue } = run;
  React.useEffect(() => {
    const v = run.values.lyrics;
    if (v === undefined) return;
    if (typeof v === "string") setBackup(v);
    setValue("lyrics", undefined);
  }, [run.values.lyrics, setBackup, setValue]);
  return null;
};

const Settings = ({ run, vocal }: { run: Run; vocal?: boolean }) => (
  <>
    <Panel title={vocal ? "Song settings" : "Track settings"}>
      <DurationField
        run={run}
        min={10}
        max={240}
        picks={[15, 30, 60, 120, 180]}
        auto="-1"
        hint="Auto lets the planner choose the length."
      />
      {vocal && (
        <OptionText
          run={run}
          name="language"
          label="Vocal language"
          placeholder="en"
          suggestions={["en", "zh", "es", "fr", "de", "ja", "ko"].map((c) => ({ label: c, value: c }))}
          hint="Language code of the lyrics. 50+ languages; English if left empty."
        />
      )}
      <SeedField run={run} />
    </Panel>
    <Panel title="Tempo and key" description="Left alone, the planner decides.">
      <OptionSlider run={run} name="bpm" label="BPM" min={40} max={220} />
      <div className="grid gap-4 sm:grid-cols-2">
        <OptionText run={run} name="keyscale" label="Key" placeholder="planner chooses" />
        <OptionText run={run} name="timesignature" label="Time signature" placeholder="planner chooses" />
      </div>
    </Panel>
    <Panel title="Quality">
      <OptionSlider run={run} name="num_inference_steps" label="Denoising steps" min={1} max={8} hint="Turbo checkpoints stop at 8." />
      <OptionToggle run={run} name="enable_thinking" label="Planner thinking" />
      <OptionText run={run} name="negative_prompt" label="Avoid" placeholder="optional" />
    </Panel>
    <Hide names={UNUSED} />
    <MoreOptions run={run} />
    <NotHere
      items={[
        "Cover, repaint, extract and lego editing, and completing a track: they work on a source audio file, which this app cannot send to a music model yet.",
        "A timbre reference clip: audio.cpp takes it as a file path on the server.",
      ]}
    />
  </>
);

const Song = ({ run }: { run: Run }) => (
  <div className="flex flex-col gap-4">
    <Q8Note run={run} />
    <Studio
      left={
        <>
          <TextPanel run={run} title="Style" description="Genre, instruments, mood and the kind of voice." rows={3} placeholder="acoustic folk song with clear vocals" />
          <StyleTags run={run} groups={[...STYLES, VOCALS]} title="Style words" />
          <Lyrics run={run} />
        </>
      }
      right={
        <>
          <Settings run={run} vocal />
          <GenerateBar run={run} label="Compose song" />
          <OutputPanel run={run} label="Your song" />
        </>
      }
      below={<Takes run={run} />}
    />
  </div>
);

const Instrumental = ({ run }: { run: Run }) => (
  <div className="flex flex-col gap-4">
    <NoLyrics run={run} />
    <Q8Note run={run} />
    <Studio
      left={
        <>
          <TextPanel run={run} title="Style" description="Genre, instruments and mood." rows={3} placeholder="warm lo-fi hip hop with a soft rhodes piano" />
          <StyleTags run={run} groups={STYLES} title="Style words" />
          <PromptBoard
            run={run}
            categories={[
              {
                label: "Beats",
                items: [
                  { label: "Lo-fi study", prompt: "warm lo-fi hip hop with a soft rhodes piano, instrumental", seconds: 60 },
                  { label: "Festival house", prompt: "uplifting house music with bright synths and festival drums, instrumental", seconds: 60 },
                ],
              },
              {
                label: "Scores",
                items: [
                  { label: "Cinematic ambient", prompt: "wide cinematic ambient music with soft piano and evolving strings, instrumental", seconds: 60 },
                  { label: "Acoustic morning", prompt: "gentle acoustic folk with fingerpicked guitar, instrumental", seconds: 30 },
                ],
              },
            ]}
          />
        </>
      }
      right={
        <>
          <Settings run={run} />
          <GenerateBar run={run} label="Compose track" />
          <OutputPanel run={run} label="Your track" />
        </>
      }
      below={<Takes run={run} />}
    />
  </div>
);

const ui: FamilyUi = {
  title: "ACE-Step 1.5",
  tagline: "Write a style and lyrics and get a whole song, or an instrumental track, in more than 50 languages.",
  group: "music",
  sample: "warm lo-fi hip hop, soft rhodes piano, mellow drums",
  views: [
    { id: "song", label: "Song", View: Song },
    { id: "instrumental", label: "Instrumental", View: Instrumental },
  ],
};

export default ui;
