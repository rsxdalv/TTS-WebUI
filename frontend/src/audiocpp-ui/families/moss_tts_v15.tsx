import React from "react";
import { Button } from "../../components/ui/button";
import { Label } from "../../components/ui/label";
import { Slider } from "../../components/ui/slider";
import {
  GenerateBar,
  MoreOptions,
  OptionAuto,
  OptionSelect,
  OptionSlider,
  OptionText,
  OutputPanel,
  Panel,
  ReferencePanel,
  Studio,
  Takes,
  TextPanel,
  useClaim,
} from "../kit";
import { LengthNote, LongFormPanel, SamplingPanel } from "../shared/expressive";
import type { Run } from "../useRun";
import type { FamilyUi } from "../types";

/** duration_frames counts codec frames, 12.5 of them a second. */
const FRAMES_PER_SECOND = 12.5;

const DurationBudget = ({ run }: { run: Run }) => {
  useClaim("duration_frames");
  if (!run.option("duration_frames")) return null;
  const frames = Number(run.values.duration_frames ?? 0);
  const seconds = frames > 0 ? frames / FRAMES_PER_SECOND : 0;
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center justify-between">
        <Label>Target length</Label>
        <span className="text-sm text-muted-foreground">
          {seconds > 0 ? `${seconds.toFixed(1)} s (${frames} frames)` : "automatic"}
        </span>
      </div>
      <Slider
        aria-label="Target length in seconds"
        min={0}
        max={60}
        step={0.4}
        value={[seconds]}
        onValueChange={([s]) =>
          run.setValue("duration_frames", s > 0 ? String(Math.round(s * FRAMES_PER_SECOND)) : undefined)
        }
      />
      <span className="text-xs text-muted-foreground">
        A duration budget the model follows. Long text is cut into pieces, so use it for short passages.
      </span>
    </div>
  );
};

const EXAMPLES = [
  {
    label: "Narration",
    text: "The harbour was quiet that morning. Only the gulls seemed to know that the ship was already on its way.",
  },
  { label: "Announcement", text: "Good evening, everyone. The doors close in ten minutes, so please take your seats." },
  { label: "中文", text: "今天的天气很好，我们决定沿着河边慢慢走回家。" },
];

const Script = ({ run, rows }: { run: Run; rows: number }) => (
  <>
    <TextPanel run={run} description="English or Chinese." rows={rows} examples={EXAMPLES} />
    <LengthNote run={run} />
  </>
);

const Controls = ({ run }: { run: Run }) => (
  <>
    <Panel title="Delivery">
      <OptionSelect
        run={run}
        name="language"
        label="Language"
        choices={[
          { value: "English", label: "English" },
          { value: "Chinese", label: "Chinese" },
        ]}
      />
      <DurationBudget run={run} />
    </Panel>
    <SamplingPanel run={run}>
      <OptionSlider run={run} name="text_temperature" label="Text temperature" min={0.05} max={2.5} />
    </SamplingPanel>
    <LongFormPanel run={run}>
      <OptionAuto run={run} name="min_frames" label="Minimum frames per piece" hint="0 is automatic." />
      <OptionAuto run={run} name="max_frames" label="Maximum frames per piece" hint="0 is automatic." />
    </LongFormPanel>
    <MoreOptions run={run} />
  </>
);

const Output = ({ run }: { run: Run }) => (
  <>
    <GenerateBar run={run} />
    <OutputPanel run={run} />
  </>
);

const Clone = ({ run }: { run: Run }) => (
  <Studio
    left={
      <>
        <ReferencePanel
          run={run}
          title="Voice to clone"
          hint="A short recording of the speaker, no transcript needed. This is what the model is built for. The clip is not saved."
        />
        <Script run={run} rows={7} />
      </>
    }
    right={
      <>
        <Output run={run} />
        <Controls run={run} />
      </>
    }
    below={<Takes run={run} />}
  />
);

const Described = ({ run }: { run: Run }) => (
  <Studio
    left={
      <>
        <Script run={run} rows={7} />
        <Panel title="Voice description" description="Followed only loosely on this model. Clone a clip when the voice matters.">
          <OptionText
            run={run}
            name="instruct"
            label="Description"
            rows={2}
            placeholder="A calm woman speaking slowly"
            suggestions={[
              { label: "Calm", value: "A calm, gentle voice speaking slowly." },
              { label: "Cheerful", value: "A cheerful, energetic voice." },
              { label: "Deep", value: "A man with a very deep, low-pitched voice." },
            ]}
          />
          {run.reference && (
            <div className="flex items-center justify-between gap-2 text-sm text-amber-600">
              <span>The clip from the Clone tab ({run.reference.name}) is still sent.</span>
              <Button variant="outline" size="sm" onClick={() => run.setReference(null)}>
                Remove clip
              </Button>
            </div>
          )}
        </Panel>
      </>
    }
    right={
      <>
        <Output run={run} />
        <Controls run={run} />
      </>
    }
    below={<Takes run={run} />}
  />
);

const ui: FamilyUi = {
  title: "MOSS-TTS v1.5",
  tagline: "An 8B model that clones a voice from a short recording, in English and Chinese, with a length you can set.",
  group: "expressive",
  sample: "This sentence should be spoken in the voice from the reference recording.",
  views: [
    { id: "clone", label: "Clone a voice", View: Clone },
    {
      id: "describe",
      label: "Without a clip",
      hint: "Plain speech: the model picks the voice, and a description only nudges it.",
      View: Described,
    },
  ],
};

export default ui;
