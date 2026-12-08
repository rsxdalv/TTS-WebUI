// SAMSONE: a small English audio-language model. It follows an instruction about a clip of at most 30 seconds.
import React from "react";
import { OptionText, Panel } from "../kit";
import { About, TranscribeStudio } from "../shared/stt";
import type { Run } from "../useRun";
import type { FamilyUi } from "../types";

const TRANSCRIBE = "Transcribe the speech.";

const Transcribe = ({ run }: { run: Run }) => (
  <TranscribeStudio
    run={run}
    inputTitle="Short English clip"
    inputHint="A file or a microphone recording of English speech, trimmed to what matters. It is not saved."
    note="Plain text only: no word times and no speakers."
    settings={
      <Panel
        title="Instruction"
        description="The model does what this says. Left empty, the app asks it to transcribe."
      >
        <OptionText
          run={run}
          name="instruct"
          label="What to do with the clip"
          rows={2}
          placeholder={TRANSCRIBE}
          suggestions={[
            { label: "Transcribe", value: TRANSCRIBE },
            { label: "Describe the sound", value: "Describe the audio." },
          ]}
        />
      </Panel>
    }
    extra={
      <About
        points={[
          "English only, 30 seconds at most: cut a longer recording into pieces.",
          "A general instruction-following model, so its answer may add words or describe instead of transcribing. Check it against the audio.",
          "The best wording of the instruction is not documented.",
          "Licence for commercial use is unclear upstream. It has not been run in this app yet.",
        ]}
      />
    }
  />
);

const ui: FamilyUi = {
  title: "SAMSONE",
  tagline: "Small English model that transcribes or describes a clip of up to 30 seconds. 0.2 GB.",
  group: "stt",
  views: [{ id: "transcribe", label: "Transcribe", View: Transcribe }],
};

export default ui;
