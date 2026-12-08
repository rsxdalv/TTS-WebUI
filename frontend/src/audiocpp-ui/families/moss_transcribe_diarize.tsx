// MOSS-Transcribe-Diarize: speech to text that says who spoke when.
import React from "react";
import { OptionAuto, OptionText, Panel } from "../kit";
import { About, TranscribeStudio } from "../shared/stt";
import type { Run } from "../useRun";
import type { FamilyUi } from "../types";

const Transcribe = ({ run }: { run: Run }) => (
  <TranscribeStudio
    run={run}
    inputTitle="Conversation"
    inputHint="A meeting, interview or call: a file or a microphone recording. It is sent as 16 kHz mono and not saved."
    note="Each turn gets a speaker label (S01, S02 ...) and a time. Open the Timed tab for the turn-by-turn view."
    settings={
      <>
        <Panel title="Who said what" description="Speakers are told apart by the model; there is no speaker count to set.">
          <OptionAuto
            run={run}
            name="max_tokens"
            label="Longest answer (tokens)"
            hint="A run that reaches this limit fails instead of giving a partial transcript. Raise it for long recordings."
          />
        </Panel>
        <details className="rounded-lg border bg-card p-4 text-sm">
          <summary className="cursor-pointer font-medium">Instruction</summary>
          <div className="mt-3">
            <OptionText
              run={run}
              name="instruct"
              label="Instruction to the model"
              rows={3}
              placeholder="Leave empty for the built-in one"
              hint="Replaces the built-in instruction. A different one may lose the speaker labels or times."
            />
          </div>
        </details>
      </>
    }
    extra={
      <About
        points={[
          "Speaker labels are per recording: S01 in one file is not the same person as S01 in another, and no names are known.",
          "The language is detected; upstream lists more than 50.",
          "Subtitle downloads (srt, vtt) carry the speaker labels.",
          "It has not been run in this app yet, so accuracy, speed and memory use are unknown.",
        ]}
      />
    }
  />
);

const ui: FamilyUi = {
  title: "MOSS Transcribe Diarize",
  tagline: "Transcribes conversations and labels who said what, in 50+ languages. 1.7 GB.",
  group: "stt",
  views: [{ id: "transcribe", label: "Transcribe", View: Transcribe }],
};

export default ui;
