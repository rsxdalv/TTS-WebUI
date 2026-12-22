// YuE2: a song from lyrics and a style. The request's text is the lyrics; the style is the required `style` option.
//
// From audio.cpp v0.9.6's model spec and docs/models/yue2.md, and the authors' README, on 2026-12-10:
//  - lyrics take section marks such as [Verse] and [Chorus]; the spec lists English only;
//  - `cot` chooses whether the model first writes a score (ABC notation) for the song;
//  - there is no length option: `semantic_max_tokens` cuts the song off, at 25 tokens a second (default 9000);
//  - weights are CC BY-NC 4.0, with a permission for individuals and creators to monetize what they make.
// Not offered: stopping after the score or the tokens (no audio comes back), continuing a song, LoRA adapters.
import React from "react";
import {
  Chips,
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
  useClaim,
} from "../kit";
import { NotHere, StyleTags } from "../shared/music";
import type { Run } from "../useRun";
import type { FamilyUi } from "../types";

const TOKENS_PER_SECOND = 25;

const SAMPLE = `[Verse]
Soft morning light is touching the window.
I hear the city waking below.
[Chorus]
Stay with the rhythm, let it carry us home.
Sing with the sunrise, we are never alone.`;

const STYLE = "English, indie pop, bright acoustic guitar, soft drums, warm lead vocal";

const EXAMPLES = [
  { label: "Morning pop", text: SAMPLE },
  {
    label: "Road song",
    text: `[Verse]
Headlights drawing lines across the valley,
the radio is losing every town.
[Chorus]
Drive on, drive on, the night is wide open,
I won't be the one who slows us down.`,
  },
];

const STYLES = [
  { label: "Genre", items: ["indie pop", "pop rock", "folk pop", "city pop", "jazz", "hip hop", "electronic"] },
  { label: "Instruments", items: ["bright acoustic guitar", "electric guitar", "soft piano", "synth pads", "soft drums", "groovy bass"] },
  { label: "Voice", items: ["warm lead vocal", "female vocal", "male vocal", "airy vocal"] },
  { label: "Mood", items: ["upbeat", "mellow", "melancholic", "energetic", "dreamy"] },
];

const LENGTHS = [30, 60, 120, 240].map((s) => ({
  label: s < 60 ? `${s} s` : `${s / 60} min`,
  value: String(s * TOKENS_PER_SECOND),
}));

/** The longest the song may get: the model has no length setting, only a place to cut it off. */
const Limit = ({ run }: { run: Run }) => {
  useClaim("semantic_max_tokens");
  if (!run.option("semantic_max_tokens")) return null;
  const v = run.values.semantic_max_tokens;
  return (
    <div className="flex flex-col gap-2">
      <span className="text-sm font-medium">Cut off after</span>
      <Chips
        items={[{ label: "No limit", value: "" }, ...LENGTHS]}
        active={typeof v === "string" ? v : ""}
        onPick={(x) => run.setValue("semantic_max_tokens", x || undefined)}
      />
      <span className="text-xs text-muted-foreground">
        The lyrics decide how long the song is, up to 6 minutes. A limit ends it early, which saves time on a first try.
      </span>
    </div>
  );
};

const Song = ({ run }: { run: Run }) => {
  // The model refuses a request with no style, so the page opens with one. Once only: a box the visitor empties
  // stays empty.
  const filled = React.useRef(false);
  const { setValue } = run;
  React.useEffect(() => {
    if (filled.current) return;
    filled.current = true;
    if (run.values.style === undefined) setValue("style", STYLE);
  }, [run.values.style, setValue]);
  return (
    <Studio
      left={
        <>
          <TextPanel
            run={run}
            title="Lyrics"
            description="What is sung, in English. Mark the parts of the song with [Verse], [Chorus] and so on."
            placeholder={"[Verse]\nWe rise with the morning light\n[Chorus]\nThe river remembers our names"}
            rows={12}
            tags={["[Verse]", "[Chorus]", "[Bridge]"]}
            examples={EXAMPLES}
          />
          <Panel title="Style" description="Language, genre, instruments, mood and the kind of voice. Required.">
            <OptionText run={run} name="style" label="Style prompt" rows={3} placeholder={STYLE} />
          </Panel>
          <StyleTags run={run} option="style" groups={STYLES} title="Style words" />
        </>
      }
      right={
        <>
          <Panel title="Song settings">
            <Limit run={run} />
            <OptionSelect
              run={run}
              name="cot"
              label="Score planning"
              choices={[
                { value: "full", label: "Full score first" },
                { value: "melody", label: "Melody score first" },
                { value: "off", label: "No score (quicker to start)" },
              ]}
              hint="With a score, the model writes the music as notes before it sings it."
            />
            <OptionSlider run={run} name="num_inference_steps" label="Rendering steps" min={1} max={32} />
            <SeedField run={run} />
          </Panel>
          <MoreOptions run={run} />
          <NotHere
            items={[
              "Continuing a song, or saving the score or tokens it was made from: only audio comes back.",
              "A score from a file, and LoRA adapters: audio.cpp takes them as files on the server. Score text can be pasted under More options (abc).",
            ]}
          />
          <GenerateBar run={run} label="Make the song" />
          <OutputPanel run={run} label="Your song" />
        </>
      }
      below={<Takes run={run} />}
    />
  );
};

const ui: FamilyUi = {
  title: "YuE2",
  tagline:
    "Write lyrics and a style and get a whole song with vocals. English. For personal and creative use: companies need a licence from the authors.",
  group: "music",
  sample: SAMPLE,
  textNeeded: "write the lyrics",
  views: [{ id: "song", label: "Song", View: Song }],
};

export default ui;
