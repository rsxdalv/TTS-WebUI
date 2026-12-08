// Plapre 3: Danish speech with five built-in speakers, cloning, and redoing a span of a recording.
import React from "react";
import { Input } from "../../components/ui/input";
import { Label } from "../../components/ui/label";
import { Switch } from "../../components/ui/switch";
import { Textarea } from "../../components/ui/textarea";
import {
  GenerateBar,
  MoreOptions,
  OptionSlider,
  OutputPanel,
  Panel,
  ReferencePanel,
  SeedField,
  Studio,
  Takes,
  TextPanel,
  VoicePicker,
} from "../kit";
import { Note, useDraft, useNoReference, useViewValues } from "../shared/design";
import type { Run } from "../useRun";
import type { FamilyUi } from "../types";

/** The codec's frame rate: edit_start_frame and edit_end_frame count in these. */
const FRAMES_PER_SECOND = 25;
/** The app cuts a reference clip to this length, so a span has to lie inside it. */
const CLIP_SECONDS = 30;

const EXAMPLES = [
  { label: "Greeting", text: "Hej, hvordan har du det?" },
  { label: "Announcement", text: "Toget mod Aarhus afgår om ti minutter fra spor tre." },
  { label: "Story", text: "Der var engang en lille pige, som boede i et rødt hus ved kanten af skoven." },
  { label: "Numbers", text: "Mødet begynder klokken 14 den 3. maj, og der kommer 25 gæster." },
];

/** What was said just before, so the new line carries on from it. Shared by Speak and Clone. */
const useContextLine = (run: Run) => {
  const [text, setText] = useDraft(run, "context");
  const [speaker, setSpeaker] = useDraft(run, "context-speaker", "same");
  const used = text.trim() !== "";
  useViewValues(run, {
    context_text: used ? text.trim() : undefined,
    same_speaker: used && speaker === "other" ? false : undefined,
  });
  if (!run.option("context_text")) return null;
  return (
    <Panel title="Context" description="Optional: the line spoken just before this one, to shape the intonation.">
      <Textarea
        rows={2}
        aria-label="Previous line"
        placeholder="Hvad sagde du i går?"
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      {run.option("same_speaker") && (
        <div className="flex items-center justify-between gap-2">
          <Label htmlFor="plapre-same">Same speaker said it</Label>
          <Switch
            id="plapre-same"
            checked={speaker !== "other"}
            onCheckedChange={(c) => setSpeaker(c ? "same" : "other")}
          />
        </div>
      )}
    </Panel>
  );
};

const Sampling = ({ run }: { run: Run }) => (
  <Panel title="Delivery">
    <OptionSlider
      run={run}
      name="temperature"
      label="Temperature"
      min={0}
      max={1.5}
      hint="0 is greedy and can repeat itself or fail to stop."
    />
    <OptionSlider run={run} name="top_p" label="Top P" min={0.05} max={1} />
    <OptionSlider run={run} name="top_k" label="Top K" min={0} max={200} />
    <OptionSlider run={run} name="silence_duration_sec" label="Pause between chunks (s)" min={0} max={2} />
    <SeedField run={run} />
  </Panel>
);

const Speak = ({ run }: { run: Run }) => {
  useNoReference(run);
  useViewValues(run, { x_vector_only_mode: undefined, edit_start_frame: undefined, edit_end_frame: undefined });
  const context = useContextLine(run);
  return (
    <Studio
      left={
        <>
          <TextPanel run={run} description="Danish text. Numbers are read out as Danish words." examples={EXAMPLES} />
          <VoicePicker run={run} title="Speaker" />
          {context}
        </>
      }
      right={
        <>
          <Sampling run={run} />
          <MoreOptions run={run} />
          <GenerateBar run={run} />
          <OutputPanel run={run} />
        </>
      }
      below={<Takes run={run} />}
    />
  );
};

const Clone = ({ run }: { run: Run }) => {
  const [only, setOnly] = useDraft(run, "speaker-only");
  useViewValues(run, {
    x_vector_only_mode: only === "on" ? true : undefined,
    edit_start_frame: undefined,
    edit_end_frame: undefined,
  });
  const context = useContextLine(run);
  return (
    <Studio
      left={
        <>
          <ReferencePanel
            run={run}
            hint="A few seconds of clean speech, cut at 30 s. With no clip the built-in speaker is used. The clip is not saved."
          />
          <TextPanel run={run} description="What the cloned voice should say, in Danish." examples={EXAMPLES} />
          {context}
        </>
      }
      right={
        <>
          {run.option("x_vector_only_mode") && (
            <Panel title="Cloning">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="plapre-only">Speaker identity only</Label>
                <Switch id="plapre-only" checked={only === "on"} onCheckedChange={(c) => setOnly(c ? "on" : "")} />
              </div>
              <span className="text-xs text-muted-foreground">
                Takes just the voice from the clip, without continuing from its audio or transcript. Off, a transcript
                that matches the recording helps.
              </span>
            </Panel>
          )}
          <Sampling run={run} />
          <MoreOptions run={run} />
          <GenerateBar run={run} label="Clone and speak" />
          <OutputPanel run={run} />
        </>
      }
      below={<Takes run={run} />}
    />
  );
};

const Seconds = ({ id, label, value, onChange }: { id: string; label: string; value: string; onChange: (v: string) => void }) => (
  <div className="flex flex-col gap-1">
    <Label htmlFor={id}>{label}</Label>
    <Input
      id={id}
      type="number"
      min={0}
      max={CLIP_SECONDS}
      step={1 / FRAMES_PER_SECOND}
      placeholder="seconds"
      value={value}
      onChange={(e) => onChange(e.target.value)}
    />
  </div>
);

const Edit = ({ run }: { run: Run }) => {
  const [start, setStart] = useDraft(run, "edit-start");
  const [end, setEnd] = useDraft(run, "edit-end");
  const from = start === "" ? NaN : Math.round(Number(start) * FRAMES_PER_SECOND);
  const to = end === "" ? NaN : Math.round(Number(end) * FRAMES_PER_SECOND);
  const valid = from >= 0 && to > from && to <= CLIP_SECONDS * FRAMES_PER_SECOND;
  useViewValues(run, {
    edit_start_frame: valid ? String(from) : undefined,
    edit_end_frame: valid ? String(to) : undefined,
    x_vector_only_mode: undefined,
    context_text: undefined,
    same_speaker: undefined,
    word_duration_frames: undefined,
  });
  const missing = [
    ...(run.reference ? [] : ["choose the recording to edit"]),
    ...(valid ? [] : [`give a start and a later end between 0 and ${CLIP_SECONDS} s`]),
  ];
  return (
    <Studio
      left={
        <>
          <ReferencePanel
            run={run}
            title="Recording to edit"
            hint={`The first ${CLIP_SECONDS} s are used. The transcript below is of the recording as it is now. The file is not saved.`}
          />
          <TextPanel
            run={run}
            title="Complete new text"
            description="Everything the result should say, not only the changed words."
          />
        </>
      }
      right={
        <>
          <Panel title="Span to redo" description="The part of the recording that is generated again.">
            <div className="grid grid-cols-2 gap-3">
              <Seconds id="plapre-from" label="Start (s)" value={start} onChange={setStart} />
              <Seconds id="plapre-to" label="End (s)" value={end} onChange={setEnd} />
            </div>
            {valid && (
              <span className="text-xs text-muted-foreground">
                Frames {from} to {to} ({((to - from) / FRAMES_PER_SECOND).toFixed(2)} s) at {FRAMES_PER_SECOND} per second.
              </span>
            )}
          </Panel>
          <Note>Editing runs the whole text as one chunk, so keep it short. It has not been tried in this app.</Note>
          <Sampling run={run} />
          <MoreOptions run={run} />
          <GenerateBar run={{ ...run, blockers: [...run.blockers, ...missing] }} label="Redo the span" />
          <OutputPanel run={run} />
        </>
      }
      below={<Takes run={run} />}
    />
  );
};

const ui: FamilyUi = {
  title: "Plapre 3",
  tagline: "Danish speech with five built-in speakers, voice cloning and redoing part of a recording.",
  group: "design",
  sample: "Hej, og velkommen. I dag skal vi høre, hvordan en computer kan læse dansk højt.",
  views: [
    { id: "speak", label: "Speak", View: Speak },
    { id: "clone", label: "Clone", View: Clone },
    { id: "edit", label: "Edit", hint: "Say part of a recording again with different words.", View: Edit },
  ],
};

export default ui;
