/**
 * Seed-VC: one package with several conversion routes, one view per use. A view sets the `route` request option and
 * draws only the controls upstream documents for that route; values are kept per family, so a view drops the ones
 * the others left behind.
 */
import React from "react";
import { Label } from "../../components/ui/label";
import { Switch } from "../../components/ui/switch";
import { Chips, MoreOptions, OptionSlider, OptionToggle, Panel, Presets, SeedField, useClaim } from "../kit";
import { ConverterStudio } from "../shared/convert";
import type { Run } from "../useRun";
import type { FamilyUi } from "../types";

/** Every option that only some routes use. */
const ROUTE_OPTIONS = [
  "duration_scale",
  "inference_guidance_scale",
  "intelligibility_guidance_scale",
  "similarity_guidance_scale",
  "voice_anonymization",
  "f0_condition",
  "auto_f0_adjust",
  "semitone_shift",
];
/** Their default depends on the route, so a change of view starts them afresh. */
const PITCH = ["f0_condition", "auto_f0_adjust", "semitone_shift"];

/** Keeps `route` on one of the view's routes and drops the settings of other routes. */
const useRoute = (run: Run, routes: string[], uses: string[]) => {
  useClaim("route", ...ROUTE_OPTIONS.filter((n) => !uses.includes(n)));
  const route = run.values.route;
  const here = typeof route === "string" && routes.includes(route);
  React.useEffect(() => {
    for (const name of ROUTE_OPTIONS) {
      const stale = !uses.includes(name) || (!here && PITCH.includes(name));
      if (stale && run.values[name] !== undefined) run.setValue(name, undefined);
    }
    if (!here) run.setValue("route", routes[0]);
  }, [route]);
  return here ? (route as string) : routes[0];
};

const Quality = ({ run }: { run: Run }) => (
  <>
    <Presets
      run={run}
      presets={[
        { label: "Quick", title: "10 diffusion steps", values: { num_inference_steps: "10" } },
        { label: "Default", title: "30 diffusion steps", values: { num_inference_steps: undefined } },
        { label: "Fine", title: "50 diffusion steps", values: { num_inference_steps: "50" } },
      ]}
    />
    <OptionSlider run={run} name="num_inference_steps" label="Diffusion steps" min={1} max={100} step={1} />
  </>
);

const V2_USES = ["intelligibility_guidance_scale", "similarity_guidance_scale", "voice_anonymization"];

const Speech = ({ run }: { run: Run }) => {
  useRoute(run, ["v2_vc"], V2_USES);
  return (
    <ConverterStudio
      run={run}
      sourceHint="The words you want to keep, in anyone's voice."
      options={
        <>
          <Panel title="Balance" description="How closely to keep the words, and how closely to match the target voice.">
            <OptionSlider run={run} name="intelligibility_guidance_scale" label="Intelligibility guidance" min={0} max={2} />
            <OptionSlider run={run} name="similarity_guidance_scale" label="Similarity guidance" min={0} max={2} />
            <OptionToggle
              run={run}
              name="voice_anonymization"
              label="Anonymize"
              hint="Uses a randomized voice instead of the target's. A target clip still has to be chosen."
            />
          </Panel>
          <Panel title="Sampling">
            <Quality run={run} />
            <SeedField run={run} />
          </Panel>
          <MoreOptions run={run} />
        </>
      }
    />
  );
};

/** `f0_condition` has no default in the spec (it depends on the route); for singing it is on. */
const PitchTracking = ({ run }: { run: Run }) => {
  useClaim("f0_condition");
  if (!run.option("f0_condition")) return null;
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center justify-between gap-2">
        <Label htmlFor="seed-vc-f0">Follow the melody (F0)</Label>
        <Switch
          id="seed-vc-f0"
          checked={run.values.f0_condition !== false}
          onCheckedChange={(c) => run.setValue("f0_condition", c ? undefined : false)}
        />
      </div>
      <span className="text-xs text-muted-foreground">The two pitch controls below need it.</span>
    </div>
  );
};

const SVC_USES = ["duration_scale", "inference_guidance_scale", ...PITCH];

const Singing = ({ run }: { run: Run }) => {
  useRoute(run, ["v1_svc"], SVC_USES);
  return (
    <ConverterStudio
      run={run}
      sourceTitle="Source singing"
      sourceHint="A sung line without backing music (split a full song with a separation model first)."
      targetHint="A clip of the singer you want to hear: up to 30 seconds, one voice, no backing music. It is not saved."
      action="Convert singing"
      options={
        <>
          <div className="rounded-md border border-amber-300 p-3 text-sm text-amber-700">
            Not checked: upstream runs singing conversion (<code>v1_svc</code>) as the task <code>svc</code>, while this
            app runs Seed-VC as <code>vc</code> and only asks for the route. The server may refuse it or take another
            route, so listen before you rely on it.
          </div>
          <Panel title="Pitch">
            <PitchTracking run={run} />
            <OptionToggle run={run} name="auto_f0_adjust" label="Move pitch toward the target singer" />
            <OptionSlider run={run} name="semitone_shift" label="Transpose (semitones)" min={-12} max={12} step={1} />
          </Panel>
          <Panel title="Sampling">
            <Quality run={run} />
            <OptionSlider run={run} name="inference_guidance_scale" label="Guidance" min={0} max={2} />
            <OptionSlider run={run} name="duration_scale" label="Duration" min={0.5} max={2} />
            <SeedField run={run} />
          </Panel>
          <MoreOptions run={run} />
        </>
      }
    />
  );
};

const V1_ROUTES = [
  { value: "v1_whisper_bigvgan_vc", label: "Whisper + BigVGAN" },
  { value: "v1_xlsr_hift_vc", label: "XLSR + HiFT" },
];
const V1_USES = ["duration_scale", "inference_guidance_scale"];

const Classic = ({ run }: { run: Run }) => {
  const route = useRoute(
    run,
    V1_ROUTES.map((r) => r.value),
    V1_USES
  );
  return (
    <ConverterStudio
      run={run}
      sourceHint="The words you want to keep, in anyone's voice."
      options={
        <>
          <Panel title="Pipeline" description="Which content features and vocoder the V1 conversion uses.">
            <Chips items={V1_ROUTES} active={route} onPick={(v) => run.setValue("route", v)} />
          </Panel>
          <Panel title="Sampling">
            <Quality run={run} />
            <OptionSlider run={run} name="inference_guidance_scale" label="Guidance" min={0} max={2} hint="0 or less turns guidance off." />
            <OptionSlider run={run} name="duration_scale" label="Duration" min={0.5} max={2} hint="Stretches or compresses the result." />
            <SeedField run={run} />
          </Panel>
          <MoreOptions run={run} />
        </>
      }
    />
  );
};

const ui: FamilyUi = {
  title: "Seed-VC",
  tagline: "Say or sing a recording in another voice, copied from a short clip of it. No training.",
  group: "convert",
  views: [
    { id: "speech", label: "Speech", hint: "The V2 voice conversion route, upstream's default for speech.", View: Speech },
    { id: "singing", label: "Singing", hint: "The V1 singing route, with pitch controls.", View: Singing },
    { id: "v1", label: "Speech (V1)", hint: "The two earlier speech routes, which can also change the pace.", View: Classic },
  ],
};

export default ui;
