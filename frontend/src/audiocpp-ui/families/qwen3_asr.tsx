// Qwen3-ASR 1.7B: speech to text in about 30 languages. Plain text only here: word times need a second model.
import React from "react";
import { LanguagePicker, Panel, useClaim } from "../kit";
import { About, Chunking, TranscribeStudio } from "../shared/stt";
import type { Run } from "../useRun";
import type { FamilyUi } from "../types";

const Transcribe = ({ run }: { run: Run }) => {
  // These only change word times, which this app cannot ask for.
  useClaim("clamp_timestamps_to_audio", "trim_chunk_overlap", "preserve_punctuation");
  return (
    <TranscribeStudio
      run={run}
      note="Text only: this model gives no times here, so there are no subtitles."
      settings={
        <>
          <Panel title="Language" description="Leave it on default to let the model detect it.">
            <LanguagePicker run={run} />
          </Panel>
          <Chunking run={run} />
        </>
      }
      extra={
        <About
          points={[
            "About 30 languages, including Chinese, Cantonese, English, Japanese, Korean, Arabic and the large European ones.",
            "Word times need the separate Qwen3 forced aligner, which the app does not install.",
            "Cutting by voice detection (vad) needs a file the app does not ship; keep the other choices.",
            "It has not been run in this app yet.",
          ]}
        />
      }
    />
  );
};

const ui: FamilyUi = {
  title: "Qwen3-ASR",
  tagline: "Transcription in about 30 languages, with the language detected or chosen. 2.3 GB.",
  group: "stt",
  views: [{ id: "transcribe", label: "Transcribe", View: Transcribe }],
};

export default ui;
