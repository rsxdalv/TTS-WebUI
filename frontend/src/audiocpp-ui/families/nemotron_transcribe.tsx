// Nemotron 3.5 Transcribe 30B-A4B: a large audio-language model that transcribes (with word times and speakers),
// translates, answers questions about a recording, or names its language. The task is its template_name option.
import React from "react";
import { OptionText, OptionToggle, Panel, Presets, useClaim } from "../kit";
import { About, TranscribeStudio } from "../shared/stt";
import type { Run } from "../useRun";
import type { FamilyUi } from "../types";

// Word times and speakers work only with the transcription template, so the other tasks switch them off.
const noExtras = { return_timestamps: undefined, diarization: undefined };

const TASKS = [
  { label: "Transcribe", values: { template_name: undefined, instruct: undefined } },
  { label: "Translate", values: { template_name: "translation", instruct: undefined, ...noExtras } },
  { label: "Ask about it", values: { template_name: "audio_qa", ...noExtras } },
  { label: "Identify language", values: { template_name: "language_id", instruct: undefined, ...noExtras } },
];

// The model takes the target as an English name, not a code.
const TARGETS = ["English", "German", "French", "Spanish", "Italian", "Portuguese", "Japanese", "Chinese", "Korean"];

const Transcribe = ({ run }: { run: Run }) => {
  useClaim("template_name", "instruct", "language", "target_language", "return_timestamps", "diarization");
  const task = String(run.values.template_name ?? "default");
  return (
    <TranscribeStudio
      run={run}
      settings={
        <Panel title="Task" description="What to do with the recording.">
          <Presets run={run} presets={TASKS} />
          {task === "default" && (
            <>
              <OptionText run={run} name="language" label="Spoken language" placeholder="auto" hint="A hint: a code such as de, or a name." />
              <OptionToggle run={run} name="return_timestamps" label="Word times" hint="Adds the timed tabs and the srt and vtt downloads." />
              <OptionToggle run={run} name="diarization" label="Who is speaking" hint="Tags each part with its speaker." />
            </>
          )}
          {task === "translation" && (
            <OptionText
              run={run}
              name="target_language"
              label="Translate into"
              placeholder="English"
              suggestions={TARGETS.map((t) => ({ label: t, value: t }))}
            />
          )}
          {task === "audio_qa" && (
            <OptionText
              run={run}
              name="instruct"
              label="Your question (needed)"
              rows={2}
              suggestions={[
                { label: "Summarise", value: "Summarise what is said in a few sentences." },
                { label: "Action items", value: "List the action items mentioned." },
                { label: "Tone", value: "What is the tone of the speakers?" },
              ]}
            />
          )}
        </Panel>
      }
      note="The answer to a translation or a question appears here too."
      extra={
        <About
          points={[
            "A 21 GB download that needs that much free memory or more; expect it to be slow without a large GPU.",
            "The files are hosted by a third party on Hugging Face (Jmica), not in audio.cpp's own repository.",
            "Upstream status: experimental. It has not been run in this app.",
          ]}
        />
      }
    />
  );
};

const ui: FamilyUi = {
  title: "Nemotron 3.5 Transcribe",
  tagline: "Large model: transcribes with speakers and word times, translates, or answers questions about audio. 21 GB.",
  group: "stt",
  views: [{ id: "transcribe", label: "Transcribe", View: Transcribe }],
};

export default ui;
