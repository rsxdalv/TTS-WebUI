// Kroko Community ASR: a small transducer model. The package the app installs is the English one.
import React from "react";
import { OptionAuto, OptionSelect, OptionToggle, Panel, useClaim } from "../kit";
import { About, Hotwords, TranscribeStudio } from "../shared/stt";
import type { Run } from "../useRun";
import type { FamilyUi } from "../types";

const Transcribe = ({ run }: { run: Run }) => {
  // The language must be the package's own, which "auto" already picks: no control for it.
  useClaim("language", "rule1_min_trailing_silence_sec", "rule2_min_trailing_silence_sec", "rule3_min_utterance_length_sec");
  const beam = run.values.decoding_method === "modified_beam_search";
  const hotwords = typeof run.values.hotwords === "string" && run.values.hotwords.trim() !== "";
  const endpoint = run.values.enable_endpoint === true;
  const { setValue } = run;
  // The server refuses names and terms with greedy search.
  React.useEffect(() => {
    if (hotwords && !beam) setValue("decoding_method", "modified_beam_search");
  }, [hotwords, beam, setValue]);
  return (
    <TranscribeStudio
      run={run}
      inputTitle="English audio to transcribe"
      note="Word times come with the transcript. Nothing else to switch on."
      settings={
        <>
          <Panel title="Names and terms" description="Separate them with a slash. Using them switches to beam search.">
            <Hotwords run={run} hint="For example: Kroko / audio.cpp / Dr. Ozola" />
          </Panel>
          <Panel title="Decoding">
            <OptionSelect
              run={run}
              name="decoding_method"
              label="Method"
              choices={[
                { value: "greedy_search", label: "Greedy (fast, the tested default)" },
                { value: "modified_beam_search", label: "Beam search (slower, needed for names and terms)" },
              ]}
            />
            {beam && <OptionAuto run={run} name="num_beams" label="Beams" />}
          </Panel>
          <Panel title="Split at pauses">
            <OptionToggle run={run} name="enable_endpoint" label="Make a segment at each pause" />
            {endpoint && (
              <div className="grid gap-4 sm:grid-cols-3">
                <OptionAuto run={run} name="rule2_min_trailing_silence_sec" label="Pause after speech (s)" />
                <OptionAuto run={run} name="rule1_min_trailing_silence_sec" label="Pause with no speech (s)" />
                <OptionAuto run={run} name="rule3_min_utterance_length_sec" label="Longest segment (s)" />
              </div>
            )}
          </Panel>
        </>
      }
      extra={
        <About
          points={[
            "English only here: Kroko has one model file per language, and this is the English one (159 MB).",
            "Licence CC-BY-SA.",
            "Upstream status: community. Smoke-tested only: one short English clip on a Linux CPU.",
          ]}
        />
      }
    />
  );
};

const ui: FamilyUi = {
  title: "Kroko ASR",
  tagline: "Small English transcription with word times, names to favour and splitting at pauses. 159 MB.",
  group: "stt",
  views: [{ id: "transcribe", label: "Transcribe", View: Transcribe }],
};

export default ui;
