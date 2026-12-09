// Nemotron 3.5 ASR: speech to text in 40 locales, with word times.
import React from "react";
import { OptionSelect, OptionToggle, Panel, useClaim } from "../kit";
import { About, TranscribeStudio } from "../shared/stt";
import type { Run } from "../useRun";
import type { FamilyUi } from "../types";

const localeName = (code: string) => {
  try {
    return new Intl.DisplayNames(["en"], { type: "language" }).of(code) ?? code;
  } catch {
    return code;
  }
};

const Transcribe = ({ run }: { run: Run }) => {
  // Not drawn: speaker labels need a speaker-probability file the app cannot supply, a streaming run is refused by
  // an offline session, and word times come back whether or not they are asked for.
  useClaim(
    "speaker_mode",
    "speaker_mask",
    "speaker_segment_gap_sec",
    "speaker_segment_max_sec",
    "streaming",
    "return_timestamps"
  );
  const languages = [
    { value: "auto", label: "Detect (auto)" },
    ...(run.model.languages ?? []).map((c) => ({ value: c, label: `${localeName(c)} (${c})` })),
  ];
  return (
    <TranscribeStudio
      run={run}
      note="Word times come with every run."
      settings={
        <>
          <Panel title="Language" description="Pick the spoken language and region, or let the model detect it.">
            <OptionSelect run={run} name="language" label="Spoken language" choices={languages} />
            <OptionToggle run={run} name="keep_language_tags" label="Keep language tags in the text" />
          </Panel>
          <Panel title="Context">
            <OptionSelect
              run={run}
              name="lookahead_tokens"
              label="Look ahead"
              choices={[
                { value: "0", label: "None" },
                { value: "3", label: "240 ms" },
                { value: "6", label: "480 ms" },
                { value: "13", label: "1040 ms" },
              ]}
              hint="How much of what follows the model hears before it writes a word. The published model uses 240 ms."
            />
          </Panel>
        </>
      }
      extra={
        <About
          points={[
            "40 languages and regional variants. 0.9 GB.",
            "No speaker labels here: they need output from a separate diarization model.",
            "Whole recordings only; no live transcription.",
            "Smoke-tested only: one short English clip on a Linux CPU.",
          ]}
        />
      }
    />
  );
};

const ui: FamilyUi = {
  title: "Nemotron 3.5 ASR",
  tagline: "Transcription in 40 languages and regional variants, with word times. 0.9 GB.",
  group: "stt",
  views: [{ id: "transcribe", label: "Transcribe", View: Transcribe }],
};

export default ui;
