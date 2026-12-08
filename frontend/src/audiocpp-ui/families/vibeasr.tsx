// VibeVoice-ASR-BitNet: speech to text on the CPU. It can be asked for JSON rows with times and speakers, which come
// back inside the text, so this page reads them out of it.
import React from "react";
import { OptionAuto, OptionSelect, OptionText, Panel, TimedList } from "../kit";
import { About, TranscribeStudio } from "../shared/stt";
import type { TranscriptSpan } from "../../functions/audiocppTranscribe";
import type { Run } from "../useRun";
import type { FamilyUi } from "../types";

/** The Start/End/Speaker/Content rows of a JSON answer, or none when the text is not that (or was cut off). */
const rows = (text: string): TranscriptSpan[] => {
  const from = text.indexOf("[");
  const to = text.lastIndexOf("]");
  if (from < 0 || to <= from) return [];
  try {
    const list: unknown = JSON.parse(text.slice(from, to + 1));
    if (!Array.isArray(list)) return [];
    return list.flatMap((r) => {
      const content = r?.Content;
      if (typeof content !== "string") return [];
      const speaker = r.Speaker === undefined || r.Speaker === null ? "" : String(r.Speaker);
      return [
        {
          start: Number(r.Start) || 0,
          end: Number(r.End) || 0,
          text: content,
          speaker: speaker && /^\d+$/.test(speaker) ? `Speaker ${speaker}` : speaker || undefined,
        },
      ];
    });
  } catch {
    return [];
  }
};

const Transcribe = ({ run }: { run: Run }) => {
  const spans = rows(run.takes[0]?.transcript?.text ?? "");
  return (
    <TranscribeStudio
      run={run}
      note="Plain text, or JSON with speakers and times when you ask for it below."
      settings={
        <Panel title="Transcript" description="The language is not picked: the model works it out.">
          <OptionSelect
            run={run}
            name="output_format"
            label="Answer as"
            choices={[
              { value: "text", label: "Plain text" },
              { value: "json", label: "JSON with speakers and times" },
            ]}
          />
          <OptionText
            run={run}
            name="context"
            label="Names and jargon"
            rows={2}
            placeholder="e.g. Kubernetes, Dr. Ozola, TTS WebUI"
            hint="Words the recording is likely to contain."
          />
          <OptionAuto
            run={run}
            name="max_tokens"
            label="Longest answer (tokens)"
            hint="Default 1024. Raise it if a transcript stops early, more so with JSON."
          />
        </Panel>
      }
      extra={
        <>
          {spans.length > 0 && (
            <Panel title="Speakers and times" description="Read from the JSON the model answered with.">
              <TimedList spans={spans} />
            </Panel>
          )}
          <About
            points={[
              "Listed languages: English, Chinese, French, Italian, Korean, Portuguese and Vietnamese.",
              "Built to run on the CPU. 1.6 GB, hosted by its publisher rather than by audio.cpp.",
              "No word times; the srt and vtt downloads do not appear, even with JSON.",
              "Upstream status: community. It failed to load in testing: audio.cpp cannot read the published files.",
            ]}
          />
        </>
      }
    />
  );
};

const ui: FamilyUi = {
  title: "VibeVoice ASR BitNet",
  tagline: "CPU transcription with optional speakers and times, in seven languages. 1.6 GB.",
  group: "stt",
  views: [{ id: "transcribe", label: "Transcribe", View: Transcribe }],
};

export default ui;
