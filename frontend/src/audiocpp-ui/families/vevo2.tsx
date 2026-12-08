// Vevo2: speech and singing in the voice of a reference clip. Only the routes that start from text are offered; the
// others need source or melody audio, which the speech route cannot carry.
import React from "react";
import {
  GenerateBar,
  MoreOptions,
  OptionSlider,
  OptionText,
  OutputPanel,
  Panel,
  ReferencePanel,
  SeedField,
  Studio,
  Takes,
  TextPanel,
} from "../kit";
import { Hide, NotHere } from "../shared/music";
import type { Run } from "../useRun";
import type { FamilyUi } from "../types";

const SPEAK = ["zero_shot_tts"];
const SING = ["text_to_singing", "svs"];

const SING_LABELS: Record<string, { label: string; hint: string }> = {
  text_to_singing: { label: "Text to singing", hint: "Sings the lyrics you write in the voice of the clip." },
  svs: { label: "Singing voice synthesis", hint: "The upstream svs route, from the lyrics alone here." },
};

/** Options of routes that need audio this app cannot send, and the ones the page sets itself. */
const UNUSED = [
  "route",
  "target_text",
  "use_prosody_code",
  "use_pitch_shift",
  "source_shift_steps",
  "prosody_shift_steps",
  "style_shift_steps",
  "duration_sec",
  "audio_chunk_mode",
  "audio_chunk_duration_sec",
  "cross_fade_duration_sec",
];

/** Keeps the shared `route` option on one of this view's routes while the view is open. */
const useRoute = (run: Run, allowed: string[]) => {
  const has = !!run.option("route");
  const current = String(run.values.route ?? "");
  const route = allowed.includes(current) ? current : allowed[0];
  const { setValue } = run;
  React.useEffect(() => {
    if (has && current !== route) setValue("route", route);
  }, [has, current, route, setValue]);
  return { route, ready: !has || current === route };
};

const Generate = ({ run, ready, label }: { run: Run; ready: boolean; label: string }) => (
  <GenerateBar
    run={{
      ...run,
      blockers: [
        ...run.blockers,
        ...(run.reference ? [] : ["choose a reference voice"]),
        ...(ready ? [] : ["the route is being set"]),
      ],
    }}
    label={label}
  />
);

const Voice = ({ run, title, hint }: { run: Run; title: string; hint: string }) => (
  <>
    <ReferencePanel run={run} title={title} hint={hint} />
    <Panel title="About the clip">
      <OptionText
        run={run}
        name="style_ref_text"
        label="What the clip says"
        rows={2}
        placeholder="The exact words spoken in the reference clip"
        hint="Optional. It must match the audio: a wrong transcript can leak words of the clip into the result."
      />
      <OptionSlider
        run={run}
        name="reference_duration_sec"
        label="Use only the first seconds"
        min={0}
        max={30}
        step={1}
        hint="Trims the clip before it is used. Unset uses the whole clip."
      />
    </Panel>
  </>
);

const Settings = ({ run }: { run: Run }) => (
  <Panel title="Generation">
    <OptionSlider run={run} name="num_inference_steps" label="Flow steps" min={4} max={100} step={1} />
    <OptionSlider
      run={run}
      name="max_tokens"
      label="Maximum tokens"
      min={100}
      max={2000}
      step={50}
      hint="Raise it if the end is cut off."
    />
    <OptionSlider run={run} name="temperature" label="Temperature" min={0.05} max={2} />
    <OptionSlider run={run} name="top_p" label="Top p" min={0} max={1} />
    <SeedField run={run} />
  </Panel>
);

const Right = ({ run, ready, label, output }: { run: Run; ready: boolean; label: string; output: string }) => (
  <>
    <Settings run={run} />
    <MoreOptions run={run} />
    <Generate run={run} ready={ready} label={label} />
    <OutputPanel run={run} label={output} />
    <NotHere
      items={[
        "Voice conversion and singing conversion (they need the source audio).",
        "Editing the words of a recording (needs the source audio).",
        "Humming or instrument to singing, and following a melody clip (need the melody audio).",
        "A separate style reference clip.",
      ]}
    />
  </>
);

const Speak = ({ run }: { run: Run }) => {
  const { ready } = useRoute(run, SPEAK);
  return (
    <>
      <Hide names={UNUSED} />
      <div className="rounded-md border border-amber-300 p-3 text-sm text-amber-700">
        Known upstream behaviour: zero-shot speech may repeat or echo part of the reference clip instead of saying only
        your text. A short clean clip with an exact transcript is the best guard.
      </div>
      <Studio
        left={
          <>
            <TextPanel
              run={run}
              description="What to say, in English or Chinese."
              rows={7}
              examples={[
                { label: "English", text: "This is a VeVo2 voice, speaking a new sentence in the style of your clip." },
                { label: "Chinese", text: "今天天气很好，我们一起去公园散步吧。" },
              ]}
            />
            <Voice run={run} title="Voice to speak in" hint="Required. A few seconds of clean speech." />
          </>
        }
        right={<Right run={run} ready={ready} label="Speak" output="Speech" />}
        below={<Takes run={run} />}
      />
    </>
  );
};

const Sing = ({ run }: { run: Run }) => {
  const { route, ready } = useRoute(run, SING);
  return (
    <>
      <Hide names={UNUSED} />
      <Studio
        left={
          <>
            <TextPanel
              run={run}
              title="Lyrics"
              description="What to sing, in English or Chinese. This page cannot send a melody, so the model picks the tune."
              rows={7}
              placeholder="Write the lyrics..."
              examples={[
                { label: "Light", text: "We follow the light, we follow the light home." },
                { label: "River", text: "The river remembers our names, and carries them down to the sea." },
              ]}
            />
            <Panel title="Singing route" description={SING_LABELS[route].hint}>
              <div className="flex flex-wrap gap-2">
                {SING.map((r) => (
                  <button
                    key={r}
                    type="button"
                    aria-pressed={r === route}
                    onClick={() => run.setValue("route", r)}
                    className={`rounded-full border px-3 py-1 text-sm transition-colors ${
                      r === route ? "border-primary bg-primary text-primary-foreground" : "hover:bg-accent"
                    }`}
                  >
                    {SING_LABELS[r].label}
                  </button>
                ))}
              </div>
            </Panel>
            <Voice run={run} title="Singer's voice" hint="Required. A clean clip of the voice to sing with." />
          </>
        }
        right={<Right run={run} ready={ready} label="Sing" output="Singing" />}
        below={<Takes run={run} />}
      />
    </>
  );
};

const ui: FamilyUi = {
  title: "Vevo2",
  tagline:
    "Speech and singing in the voice of a short reference clip, in English and Chinese. Non-commercial licence.",
  group: "music",
  sample: "This is a VeVo2 voice, speaking a new sentence in the style of your clip.",
  views: [
    { id: "speak", label: "Speak", hint: "Say your text in the voice of the clip.", View: Speak },
    { id: "sing", label: "Sing", hint: "Sing your lyrics in the voice of the clip.", View: Sing },
  ],
};

export default ui;
