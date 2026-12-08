import React from "react";
import { OptionSlider, OptionToggle, Presets, SeedField, useClaim } from "../kit";
import { CloneStudio, LongTextPanel, OptionPanel } from "../shared/clone";
import type { Run } from "../useRun";
import type { FamilyUi } from "../types";

const Clone = ({ run }: { run: Run }) => {
  // Voice-conversion steps: this page only speaks, so the option would do nothing here.
  useClaim("num_inference_steps");
  return (
    <CloneStudio
      run={run}
      text={{ description: "What the cloned voice should say. There is no language setting." }}
      referenceHint="6 to 30 seconds of clean speech in the voice you want. Chatterbox works by cloning, so add a clip. The clip is not saved."
      controls={
        <>
          <OptionPanel
            run={run}
            names={["exaggeration", "guidance_scale", "temperature"]}
            title="Voice character"
            description="audio.cpp fixes these (and the sampling settings) when it prepares a voice. If a run is refused after you change one, restart the app to restart the audio.cpp server."
          >
            <Presets
              run={run}
              presets={[
                { label: "Default", values: { exaggeration: undefined, guidance_scale: undefined } },
                { label: "Calm", values: { exaggeration: "0.3", guidance_scale: "0.5" } },
                { label: "Expressive", values: { exaggeration: "0.7", guidance_scale: "0.3" } },
                { label: "Dramatic", values: { exaggeration: "1.2", guidance_scale: "0.3" } },
              ]}
            />
            <OptionSlider run={run} name="exaggeration" label="Exaggeration" min={0} max={2} />
            <OptionSlider run={run} name="guidance_scale" label="CFG weight / pace" min={0} max={1} />
            <OptionSlider run={run} name="temperature" label="Temperature" min={0.05} max={5} />
          </OptionPanel>
          <OptionPanel run={run} names={["top_p", "min_p", "repetition_penalty", "do_sample", "seed"]} title="Sampling">
            <OptionSlider run={run} name="top_p" label="Top P" min={0} max={1} step={0.01} />
            <OptionSlider run={run} name="min_p" label="Min P" min={0} max={0.5} step={0.01} />
            <OptionSlider run={run} name="repetition_penalty" label="Repetition penalty" min={1} max={2} />
            <OptionToggle run={run} name="do_sample" label="Sample (off: greedy)" />
            <SeedField run={run} />
          </OptionPanel>
          <LongTextPanel run={run} />
        </>
      }
    />
  );
};

const ui: FamilyUi = {
  title: "Chatterbox",
  tagline: "Expressive voice cloning from a short clip, with a dial for how much emotion goes into the delivery.",
  group: "clone",
  sample: "Chatterbox is an expressive text-to-speech model with reference audio support for voice cloning.",
  views: [{ id: "clone", label: "Clone", View: Clone }],
};

export default ui;
