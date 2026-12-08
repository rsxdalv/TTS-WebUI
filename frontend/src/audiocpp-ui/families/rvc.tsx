// RVC: voice conversion to one of the voices in the package. It takes no reference clip.
import React from "react";
import { Link } from "react-router-dom";
import { Label } from "../../components/ui/label";
import { Switch } from "../../components/ui/switch";
import { MoreOptions, OptionSlider, Panel, Presets, useClaim, VoicePicker } from "../kit";
import { ConverterStudio } from "../shared/convert";
import type { Run } from "../useRun";
import type { FamilyUi } from "../types";

const Voices = ({ run }: { run: Run }) => (
  <>
    <VoicePicker
      run={run}
      title="Target voice"
      description="The voices that come with the package. RVC takes no reference clip."
    />
    <Panel title="Your own voices">
      <p className="text-sm text-muted-foreground">
        Your own <code>.pth</code> voices and <code>.index</code> files cannot be used from this page. audio.cpp reads
        them as paths on the computer that runs the server, and this app does not accept such paths from a request.
      </p>
    </Panel>
  </>
);

/** The pitch filter is on or off: values over 2 enable it (the default, 3), values up to 2 disable it. */
const Smoothing = ({ run }: { run: Run }) => {
  useClaim("pitch_filter_radius");
  if (!run.option("pitch_filter_radius")) return null;
  const v = run.values.pitch_filter_radius;
  return (
    <div className="flex items-center justify-between gap-2">
      <Label htmlFor="rvc-smooth">Smooth the pitch curve</Label>
      <Switch
        id="rvc-smooth"
        checked={v === undefined || Number(v) > 2}
        onCheckedChange={(on) => run.setValue("pitch_filter_radius", on ? undefined : "0")}
      />
    </div>
  );
};

const Character = ({ run }: { run: Run }) => (
  <Panel title="Voice character">
    <OptionSlider
      run={run}
      name="retrieval_blend"
      label="Retrieval blend"
      min={0}
      max={1}
      hint="How much of the voice's feature index is mixed in. 0 turns retrieval off."
    />
    <OptionSlider
      run={run}
      name="unvoiced_protection"
      label="Consonant protection"
      min={0}
      max={1}
      step={0.01}
      hint="Protection strength for unvoiced consonants."
    />
    <OptionSlider
      run={run}
      name="rms_mix_rate"
      label="Loudness envelope mix"
      min={0}
      max={1}
      hint="Mix rate of the loudness envelope, applied after conversion."
    />
    <Presets
      run={run}
      presets={[
        {
          label: "Defaults",
          values: { retrieval_blend: undefined, unvoiced_protection: undefined, rms_mix_rate: undefined },
        },
        { label: "Half retrieval", values: { retrieval_blend: "0.5" } },
      ]}
    />
  </Panel>
);

const Rest = ({ run }: { run: Run }) => {
  // The one pitch extractor there is (rmvpe): nothing to choose.
  useClaim("pitch_extractor");
  return <MoreOptions run={run} title="Advanced and long audio" />;
};

const Speech = ({ run }: { run: Run }) => (
  <ConverterStudio
    run={run}
    sourceTitle="Source speech"
    sourceHint="The recording to say again in the chosen voice."
    target={<Voices run={run} />}
    options={
      <>
        <Panel title="Pitch" description="Raise or lower the voice before it is synthesized.">
          <Presets
            run={run}
            presets={[
              { label: "Down an octave", values: { semitone_shift: "-12" } },
              { label: "Lower", values: { semitone_shift: "-5" } },
              { label: "Unchanged", values: { semitone_shift: undefined } },
              { label: "Higher", values: { semitone_shift: "5" } },
              { label: "Up an octave", values: { semitone_shift: "12" } },
            ]}
          />
          <OptionSlider run={run} name="semitone_shift" label="Pitch shift (semitones)" min={-24} max={24} />
          <Smoothing run={run} />
        </Panel>
        <Character run={run} />
        <Rest run={run} />
      </>
    }
  />
);

const Vocals = ({ run }: { run: Run }) => (
  <ConverterStudio
    run={run}
    action="Convert vocals"
    sourceTitle="Source vocals"
    sourceHint="A vocal track without music."
    target={<Voices run={run} />}
    extra={
      <p className="text-sm text-muted-foreground">
        Have a full song? Split the vocals out first with{" "}
        <Link className="underline" to="/audiocpp-ui/htdemucs">
          HTDemucs
        </Link>{" "}
        or{" "}
        <Link className="underline" to="/audiocpp-ui/mel_band_roformer">
          Mel-Band RoFormer
        </Link>
        .
      </p>
    }
    options={
      <>
        <Panel title="Key" description="Shifts of a whole octave (12 semitones) keep a song in key.">
          <Presets
            run={run}
            presets={[
              { label: "Octave down", values: { semitone_shift: "-12" } },
              { label: "Original key", values: { semitone_shift: undefined } },
              { label: "Octave up", values: { semitone_shift: "12" } },
            ]}
          />
          <OptionSlider run={run} name="semitone_shift" label="Pitch shift (semitones)" min={-12} max={12} />
          <Smoothing run={run} />
        </Panel>
        <Character run={run} />
        <Rest run={run} />
      </>
    }
  />
);

const ui: FamilyUi = {
  title: "RVC",
  tagline: "Retrieval-based voice conversion: your recording, said by one of the voices that come with the package.",
  group: "convert",
  views: [
    { id: "speech", label: "Speech", View: Speech },
    {
      id: "vocals",
      label: "Vocals",
      hint: "The same model with pitch set up for a vocal track. audio.cpp's docs do not describe singing, and this app has not checked it.",
      View: Vocals,
    },
  ],
};

export default ui;
