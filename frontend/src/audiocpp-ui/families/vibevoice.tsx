// VibeVoice: long conversations from a "Speaker N:" script, up to four speakers. No reference clip: upstream takes one
// voice sample per speaker as files on the server, which this app cannot send.
import React from "react";
import { Textarea } from "../../components/ui/textarea";
import {
  Chips,
  GenerateBar,
  MoreOptions,
  OptionSlider,
  OptionToggle,
  OutputPanel,
  Panel,
  Studio,
  Takes,
} from "../kit";
import { DialogueEditor, LengthNote, LongFormPanel, SamplingPanel, SPEAKER_LINES } from "../shared/expressive";
import type { Run } from "../useRun";
import type { FamilyUi } from "../types";

/** The most text one request of this app takes (the platform's limit, not the model's). */
const MAX_CHARS = 20000;

const PODCAST =
  "Speaker 1: Welcome back to the show. Today we are talking about running speech models on your own computer.\n" +
  "Speaker 2: Thanks for having me. A year ago I would have said it was not worth the trouble.\n" +
  "Speaker 1: And now?\n" +
  "Speaker 2: Now I make whole episodes on a graphics card I bought for games.";

const DIALOGUES = [
  { label: "Podcast opening", text: PODCAST },
  {
    label: "Four-way meeting",
    text:
      "Speaker 1: Let's start with the launch date. Are we still on for Friday?\n" +
      "Speaker 2: The build is ready, but I want one more day of testing.\n" +
      "Speaker 3: Marketing already told people Friday.\n" +
      "Speaker 4: Then we ship Friday morning and keep someone on call.\n" +
      "Speaker 1: Agreed. Who takes the first shift?",
  },
  {
    label: "Chinese",
    text:
      "Speaker 1: 你昨天看那场比赛了吗？\n" +
      "Speaker 2: 看了，最后一分钟真是太紧张了。\n" +
      "Speaker 1: 我都不敢相信他们能赢。",
  },
];

const NARRATIONS = [
  {
    label: "Story",
    text:
      "The lighthouse keeper had not seen a ship in eleven days.\n" +
      "On the twelfth, a small boat came out of the fog with nobody at the oars.",
  },
  {
    label: "Article",
    text:
      "Local speech synthesis has changed quickly. Models that once needed a server now run on an ordinary desktop.\n" +
      "The trade is time: long recordings still take patience.",
  },
];

const tagParagraphs = (text: string) =>
  text
    .split("\n")
    .map((l) => (l.trim() ? `Speaker 1: ${l}` : l))
    .join("\n");

const Length = ({ run }: { run: Run }) => (
  <div className="flex flex-col gap-1">
    <LengthNote run={run} maxSeconds={90 * 60} />
    {run.text.length > MAX_CHARS && (
      <span className="text-xs text-amber-600">
        The script is {run.text.length} characters; one run takes at most {MAX_CHARS}. Split it into parts.
      </span>
    )}
  </div>
);

const Voices = () => (
  <Panel title="Voices">
    <p className="text-sm text-muted-foreground">
      The model tells speakers apart by their number. This page cannot send a voice sample for each speaker, so you do
      not choose how they sound. Try another seed with sampling on to hear other takes.
    </p>
  </Panel>
);

const Settings = ({ run }: { run: Run }) => (
  <>
    <Panel title="Generation">
      <OptionSlider run={run} name="guidance_scale" label="Guidance (CFG)" min={0} max={3} />
      <OptionSlider
        run={run}
        name="num_inference_steps"
        label="Diffusion steps"
        min={1}
        max={50}
        step={1}
        hint="Left on auto, the model's own setting is used. Fewer steps are faster."
      />
    </Panel>
    <SamplingPanel run={run}>
      <OptionToggle run={run} name="do_sample" label="Sampling" hint="Off by default: the same script reads the same way." />
    </SamplingPanel>
    <LongFormPanel run={run} title="Length" description="Ceilings for how long the audio may run.">
      <OptionSlider run={run} name="max_length_times" label="Length multiplier" min={1} max={4} step={0.1} />
    </LongFormPanel>
    <MoreOptions run={run} />
    <GenerateBar run={run} />
    <OutputPanel run={run} />
  </>
);

const Podcast = ({ run }: { run: Run }) => (
  <Studio
    left={
      <>
        <DialogueEditor
          run={run}
          format={SPEAKER_LINES}
          speakers={4}
          description="One card per turn. Up to four speakers."
          examples={DIALOGUES}
        />
        <Length run={run} />
        <Voices />
      </>
    }
    right={<Settings run={run} />}
    below={<Takes run={run} />}
  />
);

const Narrator = ({ run }: { run: Run }) => {
  const plain = run.text.replace(/^Speaker \d+: /gm, "");
  return (
    <Studio
      left={
        <>
          <Panel
            title="Narration"
            description="Plain text for one voice. Each paragraph is sent as Speaker 1."
            actions={<span className="text-xs text-muted-foreground">{plain.length} chars</span>}
          >
            <Textarea
              rows={14}
              aria-label="Narration"
              placeholder="Paste a story, an article, a chapter..."
              value={plain}
              onChange={(e) => run.setText(tagParagraphs(e.target.value))}
            />
            <Chips
              items={NARRATIONS.map((n) => ({ label: n.label, value: tagParagraphs(n.text), title: n.text }))}
              onPick={run.setText}
              active={run.text}
            />
          </Panel>
          <Length run={run} />
          <Voices />
        </>
      }
      right={<Settings run={run} />}
      below={<Takes run={run} />}
    />
  );
};

const ui: FamilyUi = {
  title: "VibeVoice",
  tagline:
    "Microsoft's long-form conversation model: podcasts and dialogues with up to four speakers, in English and Chinese.",
  group: "expressive",
  sample: PODCAST,
  views: [
    { id: "podcast", label: "Podcast", View: Podcast },
    {
      id: "narrator",
      label: "Narrator",
      hint: "Editing here gives the whole script to one speaker.",
      View: Narrator,
    },
  ],
};

export default ui;
