import React from "react";
import {
  GenerateBar,
  MoreOptions,
  OptionSlider,
  OptionText,
  OutputPanel,
  Panel,
  Presets,
  SeedField,
  Studio,
  Takes,
  TextPanel,
} from "../kit";
import { DurationField, PromptBoard, useDefault } from "../shared/music";
import type { Run } from "../useRun";
import type { FamilyUi } from "../types";

const IDEAS = [
  {
    label: "Nature",
    items: [
      { label: "Rain on a roof", prompt: "Steady rain pattering on a wooden roof, with distant thunder.", seconds: 10 },
      { label: "Forest morning", prompt: "Birds singing in a quiet forest at dawn, leaves rustling in a light wind.", seconds: 15 },
      { label: "Ocean shore", prompt: "Slow ocean waves breaking on a pebble beach and drawing back.", seconds: 15 },
      { label: "Campfire", prompt: "A campfire crackling and popping at night, with crickets nearby.", seconds: 10 },
    ],
  },
  {
    label: "City",
    items: [
      { label: "Busy street", prompt: "A busy city street with passing cars, footsteps and distant voices.", seconds: 15 },
      { label: "Cafe", prompt: "The murmur of a crowded cafe, cups clinking and an espresso machine hissing.", seconds: 15 },
      { label: "Train arriving", prompt: "A train pulling into a station, brakes squealing, doors sliding open.", seconds: 12 },
      { label: "Siren passing", prompt: "An ambulance siren approaching, passing close and fading into the distance.", seconds: 8 },
    ],
  },
  {
    label: "Foley",
    items: [
      { label: "Gravel steps", prompt: "Footsteps on gravel, close perspective, crisp stone texture.", seconds: 6 },
      { label: "Creaking door", prompt: "An old wooden door creaking slowly open, then shutting with a thud.", seconds: 5 },
      { label: "Breaking glass", prompt: "A drinking glass falling and shattering on a tiled floor.", seconds: 3 },
      { label: "Typing", prompt: "Fast typing on a mechanical keyboard with an occasional mouse click.", seconds: 8 },
    ],
  },
  {
    label: "Machines",
    items: [
      { label: "Car start", prompt: "A car engine cranking, starting and settling into an idle.", seconds: 8 },
      { label: "Workshop saw", prompt: "A circular saw spinning up and cutting through a plank of wood.", seconds: 8 },
      { label: "Spaceship hum", prompt: "The low humming drone of a spaceship interior with soft electronic beeps.", seconds: 20 },
      { label: "Clock", prompt: "A mechanical wall clock ticking steadily in a silent room.", seconds: 10 },
    ],
  },
  {
    label: "Animals",
    items: [
      { label: "Dog barking", prompt: "A large dog barking several times in a back yard.", seconds: 5 },
      { label: "Cat purring", prompt: "A cat purring close to the microphone.", seconds: 8 },
      { label: "Horse trotting", prompt: "A horse trotting on a cobblestone road, snorting once.", seconds: 8 },
    ],
  },
  {
    label: "中文",
    items: [
      { label: "雨声", prompt: "细雨打在窗户上，远处传来低沉的雷声。", seconds: 10 },
      { label: "鸟鸣", prompt: "清晨树林里的鸟叫声，微风吹动树叶。", seconds: 10 },
      { label: "敲门", prompt: "有人轻轻敲了三下木门。", seconds: 3 },
    ],
  },
];

const Board = ({ run }: { run: Run }) => {
  useDefault(run, "duration_sec", "10");
  return (
    <Studio
      left={
        <>
          <TextPanel
            run={run}
            title="Describe the sound"
            description="One sound or scene, in English or Chinese: what makes it, where, and how it changes."
            rows={4}
          />
          <PromptBoard run={run} title="Sound board" description="A pick fills the description and the length." categories={IDEAS} />
        </>
      }
      right={
        <>
          <Panel title="Length and quality">
            <DurationField
              run={run}
              min={1}
              max={30}
              picks={[0.5, 3, 5, 10, 20, 30]}
              hint="0.1 to 30 s. A shorter clip saves only part of the work: the model always denoises a 30 s window."
            />
            <Presets
              run={run}
              presets={[
                { label: "Draft", title: "25 steps", values: { num_steps: "25" } },
                { label: "Balanced", title: "50 steps", values: { num_steps: "50" } },
                { label: "Full (model default)", title: "100 steps", values: { num_steps: undefined } },
              ]}
            />
            <OptionSlider
              run={run}
              name="num_steps"
              label="Steps"
              min={1}
              max={150}
              step={1}
              hint="Fewer steps are faster. Try a draft first, then the same seed at full."
            />
          </Panel>
          <Panel title="Direction">
            <OptionSlider
              run={run}
              name="guidance_scale"
              label="Guidance"
              min={1}
              max={10}
              step={0.5}
              hint="How closely to follow the description. At 1 the 'avoid' text is not used."
            />
            <OptionText
              run={run}
              name="negative_prompt"
              label="Avoid"
              placeholder="Sounds you do not want"
              suggestions={[
                { label: "Music", value: "music" },
                { label: "Voices", value: "speech, voices" },
                { label: "Noise", value: "low quality, hiss, distortion" },
              ]}
            />
            <SeedField run={run} />
            <span className="text-xs text-muted-foreground">
              The model's default seed is fixed (0): pick another for a different take of the same description.
            </span>
          </Panel>
          <MoreOptions run={run} title="Advanced" />
          <GenerateBar run={run} label="Make sound" />
          <OutputPanel run={run} label="Sound effect" />
        </>
      }
      below={<Takes run={run} />}
    />
  );
};

const ui: FamilyUi = {
  title: "MOSS-SoundEffect v2",
  tagline: "Sound effects and ambiences from an English or Chinese description, up to 30 seconds of 48 kHz mono.",
  group: "music",
  sample: "Steady rain pattering on a wooden roof, with distant thunder.",
  views: [{ id: "board", label: "Sound board", View: Board }],
};

export default ui;
