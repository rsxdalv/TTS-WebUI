// DramaBox reads a scene: narration that says who speaks and what they do, with the spoken words in double quotes.
import React from "react";
import { PlusIcon, Trash2Icon } from "lucide-react";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { Label } from "../../components/ui/label";
import { Textarea } from "../../components/ui/textarea";
import {
  Chips,
  GenerateBar,
  MoreOptions,
  OptionSlider,
  OptionText,
  OutputPanel,
  Panel,
  Presets,
  ReferencePanel,
  SeedField,
  Studio,
  Takes,
  TextPanel,
} from "../kit";
import { speechSeconds } from "../shared/expressive";
import { useStored, type Run } from "../useRun";
import type { FamilyUi } from "../types";

type Beat = { action: string; line: string };
type Scene = { character: string; delivery: string; beats: Beat[] };

const punctuated = (s: string) => (/[,.:;!?…—-]$/.test(s) ? s : `${s},`);

/** The scene as the one prompt DramaBox takes. */
const compose = (s: Scene): string =>
  s.beats
    .map((b, i) => {
      const opening = i === 0 ? [s.character.trim(), s.delivery.trim()].filter(Boolean).join(" ") : "";
      const action = [opening, b.action.trim()].filter(Boolean).join(". ");
      const said = b.line.trim() ? `"${b.line.trim()}"` : "";
      return [action && (said ? punctuated(action) : action), said].filter(Boolean).join(" ");
    })
    .filter(Boolean)
    .join(" ");

const SCENES: { label: string; scene: Scene }[] = [
  {
    label: "Warm greeting",
    scene: {
      character: "A woman",
      delivery: "speaks warmly",
      beats: [
        { action: "", line: "Oh, you made it! Come in, come in." },
        { action: "She laughs softly", line: "I was starting to think the rain had swallowed you." },
      ],
    },
  },
  {
    label: "Night detective",
    scene: {
      character: "A tired detective",
      delivery: "speaks under his breath",
      beats: [
        { action: "", line: "Nobody locks a door that was never opened." },
        { action: "He pauses briefly.", line: "Unless they wanted us to try it." },
      ],
    },
  },
  {
    label: "Cold fury",
    scene: {
      character: "A queen",
      delivery: "speaks with restrained fury",
      beats: [
        { action: "", line: "You were given one task." },
        { action: "She exhales slowly.", line: "Tell me why I should give you another." },
      ],
    },
  },
];

const DELIVERIES = [
  "speaks warmly",
  "speaks under their breath",
  "whispers nervously",
  "shouts with excitement",
  "speaks slowly and calmly",
  "speaks with restrained fury",
];

const ACTIONS = [
  "They pause briefly.",
  "They laugh softly",
  "They exhale slowly.",
  "They clear their throat.",
  "Their voice drops to a whisper",
];

const SceneBuilder = ({ run }: { run: Run }) => {
  const [scene, setScene] = useStored<Scene>("audiocpp-ui:dramabox:scene", SCENES[0].scene);
  const [focus, setFocus] = React.useState(0);
  const apply = (next: Scene) => {
    setScene(next);
    run.setText(compose(next));
  };
  const beat = (i: number, p: Partial<Beat>) =>
    apply({ ...scene, beats: scene.beats.map((b, j) => (j === i ? { ...b, ...p } : b)) });
  const composed = compose(scene);
  return (
    <Panel title="Scene" description="Say who is speaking, then the beats: what they do and what they say.">
      <Chips
        items={SCENES.map((s) => ({ label: s.label, value: s.label }))}
        active={SCENES.find((s) => compose(s.scene) === composed)?.label}
        onPick={(label) => apply(SCENES.find((s) => s.label === label)!.scene)}
      />
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1">
          <Label htmlFor="drama-character">Character</Label>
          <Input
            id="drama-character"
            placeholder="An old sailor"
            value={scene.character}
            onChange={(e) => apply({ ...scene, character: e.target.value })}
          />
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor="drama-delivery">Delivery</Label>
          <Input
            id="drama-delivery"
            placeholder="speaks warmly"
            value={scene.delivery}
            onChange={(e) => apply({ ...scene, delivery: e.target.value })}
          />
        </div>
      </div>
      <Chips
        items={DELIVERIES.map((d) => ({ label: d, value: d }))}
        active={scene.delivery}
        onPick={(delivery) => apply({ ...scene, delivery })}
      />
      <div className="flex flex-col gap-2">
        {scene.beats.map((b, i) => (
          <div key={i} className="flex flex-col gap-2 rounded-md border p-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Beat {i + 1}</span>
              <button
                type="button"
                aria-label={`Remove beat ${i + 1}`}
                onClick={() => apply({ ...scene, beats: scene.beats.filter((_, j) => j !== i) })}
              >
                <Trash2Icon className="h-4 w-4 text-muted-foreground" />
              </button>
            </div>
            <Input
              aria-label={`Action of beat ${i + 1}`}
              placeholder={i === 0 ? "Action before the first line (optional)" : "What happens, e.g. She laughs softly"}
              value={b.action}
              onFocus={() => setFocus(i)}
              onChange={(e) => beat(i, { action: e.target.value })}
            />
            <Textarea
              aria-label={`Spoken line of beat ${i + 1}`}
              rows={2}
              placeholder="The spoken words (quotes are added for you)"
              value={b.line}
              onFocus={() => setFocus(i)}
              onChange={(e) => beat(i, { line: e.target.value.replace(/"/g, "'") })}
            />
          </div>
        ))}
      </div>
      <Chips
        items={ACTIONS.map((a) => ({ label: a, value: a }))}
        onPick={(action) => {
          const i = Math.min(focus, scene.beats.length - 1);
          if (i >= 0) beat(i, { action });
        }}
      />
      <Button
        variant="outline"
        size="sm"
        className="self-start"
        onClick={() => apply({ ...scene, beats: [...scene.beats, { action: "", line: "" }] })}
      >
        <PlusIcon className="mr-1 h-3.5 w-3.5" /> Add beat
      </Button>
      <div className="flex flex-col gap-1 rounded-md bg-muted p-3 text-sm">
        <span className="text-xs font-medium text-muted-foreground">The prompt</span>
        <span className="wrap-break-word">{run.text || "(empty)"}</span>
      </div>
      {run.text !== composed && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-amber-600">
          <span>The prompt was edited as text. Changing the scene replaces it.</span>
          <Button variant="outline" size="sm" onClick={() => run.setText(composed)}>
            Use the scene
          </Button>
        </div>
      )}
    </Panel>
  );
};

/** Only the quoted words are spoken, so only they count towards the length. */
const SpokenLength = ({ run }: { run: Run }) => {
  const said = (run.text.match(/"[^"]*"/g) ?? []).join(" ").replace(/"/g, "");
  return (
    <span className="text-xs text-muted-foreground">
      About {Math.round(speechSeconds(said))} s of spoken lines (a rough guess; pauses and acting add to it).
    </span>
  );
};

const Controls = ({ run }: { run: Run }) => (
  <>
    <Panel title="Performance">
      <Presets
        run={run}
        presets={[
          { label: "Model defaults", values: { guidance_scale: undefined, spatio_temporal_guidance_scale: undefined } },
          {
            label: "Guidance only",
            title: "Stronger text guidance, spatio-temporal guidance off",
            values: { guidance_scale: "3", spatio_temporal_guidance_scale: "0" },
          },
        ]}
      />
      <OptionSlider run={run} name="guidance_scale" label="Guidance" min={0} max={6} step={0.1} />
      <OptionSlider
        run={run}
        name="spatio_temporal_guidance_scale"
        label="Spatio-temporal guidance"
        min={0}
        max={4}
        step={0.1}
      />
      <OptionSlider run={run} name="num_inference_steps" label="Steps" min={1} max={60} />
      <OptionText
        run={run}
        name="negative_prompt"
        label="Avoid"
        rows={2}
        placeholder="What should not be heard"
        hint="Used when guidance is above 1."
      />
      <SeedField run={run} />
    </Panel>
    <Panel title="Timing" description="Length is estimated from the prompt unless you set it.">
      <OptionSlider run={run} name="duration_sec" label="Duration (s, 0 = automatic)" min={0} max={120} step={1} />
      <OptionSlider run={run} name="duration_scale" label="Pace (multiplies the estimate)" min={0.5} max={2} />
      <OptionSlider
        run={run}
        name="audio_chunk_threshold_sec"
        label="Split when longer than (s)"
        min={0}
        max={120}
        step={1}
      />
      <OptionSlider run={run} name="audio_chunk_duration_sec" label="Chunk length (s)" min={0} max={60} step={1} />
      <OptionSlider run={run} name="cross_fade_duration_sec" label="Cross-fade (s)" min={0} max={1} step={0.01} />
    </Panel>
    <MoreOptions run={run} />
    <GenerateBar run={run} label="Perform" />
    <OutputPanel run={run} label="Performance" />
  </>
);

const Voice = ({ run }: { run: Run }) => (
  <>
    <ReferencePanel
      run={run}
      title="Actor's voice"
      hint="Optional: a clip of clean speech to cast this voice. Without one the voice follows the description. The clip is not saved."
    />
    {run.takesReference && run.option("reference_duration_sec") && (
      <Panel title="Voice clip">
        <OptionSlider run={run} name="reference_duration_sec" label="Seconds of the clip used" min={0} max={30} step={1} />
      </Panel>
    )}
  </>
);

const SceneView = ({ run }: { run: Run }) => (
  <Studio
    left={
      <>
        <SceneBuilder run={run} />
        <SpokenLength run={run} />
        <Voice run={run} />
      </>
    }
    right={<Controls run={run} />}
    below={<Takes run={run} />}
  />
);

const PromptView = ({ run }: { run: Run }) => (
  <Studio
    left={
      <>
        <TextPanel
          run={run}
          title="Scene prompt"
          description='Narrate the speaker and their actions; put the spoken words in "double quotes".'
          rows={10}
          examples={SCENES.map((s) => ({ label: s.label, text: compose(s.scene) }))}
        />
        <SpokenLength run={run} />
        <Voice run={run} />
      </>
    }
    right={<Controls run={run} />}
    below={<Takes run={run} />}
  />
);

const ui: FamilyUi = {
  title: "DramaBox",
  tagline: "Acted speech from a written scene: describe the character and what they do, and quote what they say.",
  group: "expressive",
  sample: compose(SCENES[0].scene),
  views: [
    { id: "scene", label: "Scene builder", View: SceneView },
    { id: "prompt", label: "Free prompt", View: PromptView },
  ],
};

export default ui;
