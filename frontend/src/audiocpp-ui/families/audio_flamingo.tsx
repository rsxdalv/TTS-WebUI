// Audio Flamingo: an audio-language model. It is told what to do with a recording: write down the words, or answer
// a question about it.
import React from "react";
import { OptionSelect, OptionText, Panel } from "../kit";
import { About, TranscribeStudio } from "../shared/stt";
import type { Run } from "../useRun";
import type { FamilyUi } from "../types";

const instructions = [
  { label: "Transcribe", value: "Transcribe the input speech." },
  { label: "Summarize", value: "Summarize what is said in this recording." },
  { label: "Describe the sounds", value: "Describe the sounds you hear." },
  { label: "Who is speaking?", value: "How many people speak, and how do they sound?" },
  { label: "Music", value: "Describe this music: genre, instruments and mood." },
];

const Listen = ({ run }: { run: Run }) => (
  <TranscribeStudio
    run={run}
    inputTitle="Recording"
    inputHint="Speech, sounds or music, at least 1 second. It is sent as 16 kHz mono and not saved."
    note="Plain text only: no word times. The answer to your instruction appears here."
    settings={
      <Panel title="What to do with it" description="Left empty, the model transcribes the speech.">
        <OptionText
          run={run}
          name="instruct"
          label="Instruction or question"
          rows={3}
          suggestions={instructions}
          hint="Ask in English."
        />
        <OptionSelect
          run={run}
          name="template_name"
          label="Prompt layout"
          hint="temporal_grounding is for asking when something happens."
        />
      </Panel>
    }
    extra={
      <About
        points={[
          "English only. It can answer questions about a recording as well as transcribe it.",
          "Answers to questions are generated text and can be wrong or made up.",
          "Not for commercial use (the model's licence).",
          "A large download (about 5 GB). Smoke-tested only: one short English clip on a Linux CPU.",
        ]}
      />
    }
  />
);

const ui: FamilyUi = {
  title: "Audio Flamingo",
  tagline: "Transcribes speech, or answers questions about speech, sounds and music. 5.1 GB, non-commercial.",
  group: "stt",
  views: [{ id: "listen", label: "Listen", View: Listen }],
};

export default ui;
