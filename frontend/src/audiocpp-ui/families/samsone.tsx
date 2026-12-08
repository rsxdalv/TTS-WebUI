// SAMSONE: a small English audio-language model. It answers about a clip of at most 30 seconds; it is not a transcriber.
import React from "react";
import { OptionText, Panel } from "../kit";
import { About, TranscribeStudio } from "../shared/stt";
import type { Run } from "../useRun";
import type { FamilyUi } from "../types";

const WORDS = "What words are spoken?";

const Transcribe = ({ run }: { run: Run }) => (
  <TranscribeStudio
    run={run}
    inputTitle="Short English clip"
    inputHint="A file or a microphone recording of English speech, trimmed to what matters. It is not saved."
    note="It tends to describe the clip instead of writing out the words."
    settings={
      <Panel
        title="Instruction"
        description="What to ask about the clip. Left empty, the app asks it to transcribe, which it may not do."
      >
        <OptionText
          run={run}
          name="instruct"
          label="What to do with the clip"
          rows={2}
          placeholder="Describe the audio."
          suggestions={[
            { label: "Describe the sound", value: "Describe the audio." },
            { label: "Ask for the words", value: WORDS },
          ]}
        />
      </Panel>
    }
    extra={
      <About
        points={[
          "English only, 30 seconds at most: cut a longer recording into pieces.",
          "An audio-describing model: in testing it described the clip however it was asked for the words. Use another model to transcribe.",
          "Licence for commercial use is unclear upstream.",
        ]}
      />
    }
  />
);

const ui: FamilyUi = {
  title: "SAMSONE",
  tagline: "Describes an English clip of up to 30 seconds. Not a reliable transcriber. 0.2 GB.",
  group: "stt",
  views: [{ id: "transcribe", label: "Transcribe", View: Transcribe }],
};

export default ui;
