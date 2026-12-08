// SenseVoice-Small: speech to text in many languages, with optional tags for the language, emotion and sound events.
import React from "react";
import { OptionAuto, OptionSelect, OptionToggle, Panel } from "../kit";
import { About, Timestamps, TranscribeStudio } from "../shared/stt";
import type { Run } from "../useRun";
import type { FamilyUi } from "../types";

const languageName = (code: string) => {
  try {
    return new Intl.DisplayNames(["en"], { type: "language" }).of(code) ?? code;
  } catch {
    return code;
  }
};

const Transcribe = ({ run }: { run: Run }) => {
  // "auto" is the default entry of the list, and "nospeech" is a model token, not a language to pick.
  const languages = (run.model.languages ?? []).filter((c) => c !== "auto" && c !== "nospeech");
  return (
    <TranscribeStudio
      run={run}
      settings={
        <>
          <Panel title="Language" description="Left alone, the model works it out from the audio.">
            <OptionSelect
              run={run}
              name="language"
              label="Spoken language"
              choices={languages.map((c) => ({ value: c, label: `${languageName(c)} (${c})` }))}
            />
          </Panel>
          <Panel title="Output">
            <OptionToggle run={run} name="enable_itn" label="Written form" hint="Digits and punctuation instead of spelled-out words." />
            <OptionToggle
              run={run}
              name="keep_tags"
              label="Keep tags"
              hint="Leaves the language, emotion and sound-event marks (<|...|>) in the text."
            />
            <Timestamps run={run} hint="Word times to about 60 ms; single characters for Chinese, Japanese and Thai." />
          </Panel>
          <details className="rounded-lg border bg-card p-4 text-sm">
            <summary className="cursor-pointer font-medium">Long recordings</summary>
            <div className="mt-3 grid gap-4 sm:grid-cols-2">
              <OptionSelect
                run={run}
                name="audio_chunk_mode"
                label="Cut into pieces"
                choices={[
                  { value: "fixed", label: "Equal pieces" },
                  { value: "none", label: "Do not cut" },
                ]}
                hint="The default cuts into equal pieces. Cutting at pauses needs a file this app does not install."
              />
              <OptionAuto run={run} name="audio_chunk_duration_sec" label="Seconds per piece" />
            </div>
          </details>
        </>
      }
      extra={
        <About
          points={[
            "Small and quick; strongest on Chinese, Cantonese, English, Japanese and Korean.",
            "Equal pieces can split a word where two pieces meet.",
            "Licence: FunASR Model Open Source License v1.1; read it before you rely on it.",
            "Upstream status: community. Smoke-tested only: one short English clip on a Linux CPU.",
          ]}
        />
      }
    />
  );
};

const ui: FamilyUi = {
  title: "SenseVoice-Small",
  tagline: "Quick multilingual transcription that can also mark emotion and sound events. 0.2 GB.",
  group: "stt",
  views: [{ id: "transcribe", label: "Transcribe", View: Transcribe }],
};

export default ui;
