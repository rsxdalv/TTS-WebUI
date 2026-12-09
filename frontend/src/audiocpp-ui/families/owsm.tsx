// OWSM: a small open Whisper-style model for 151 languages, with translation. Languages are ISO 639-3 codes ("eng").
import React from "react";
import { Chips, OptionAuto, OptionSelect, Panel } from "../kit";
import { About, Chunking, Timestamps, TranscribeStudio } from "../shared/stt";
import type { Run } from "../useRun";
import type { FamilyUi } from "../types";

const names = new Intl.DisplayNames(["en"], { type: "language" });
const nameOf = (code: string) => {
  try {
    return names.of(code) ?? code;
  } catch {
    return code;
  }
};

const quick = ["auto", "eng", "deu", "fra", "spa", "jpn", "zho"];

const Transcribe = ({ run }: { run: Run }) => {
  const choices = (run.model.languages ?? [])
    .filter((c) => c && c !== "auto")
    .map((c) => ({ value: c, label: `${nameOf(c)} (${c})` }))
    .sort((a, b) => a.label.localeCompare(b.label));
  const spoken = typeof run.values.language === "string" ? run.values.language : "eng";
  return (
    <TranscribeStudio
      run={run}
      note="Text, with timed pieces when word times are on. No speakers."
      settings={
        <>
          <Panel title="Language" description="English unless you pick another or let the model detect it.">
            {run.option("language") && (
              <Chips
                items={quick.map((c) => ({ label: c === "auto" ? "Detect" : nameOf(c), value: c }))}
                active={spoken}
                onPick={(c) => run.setValue("language", c)}
              />
            )}
            <OptionSelect
              run={run}
              name="language"
              label="Spoken language"
              choices={[{ value: "auto", label: "Detect (auto)" }, ...choices]}
            />
            <OptionSelect
              run={run}
              name="target_language"
              label="Translate into"
              choices={choices}
              hint="Leave on default to write what was said, in its own language."
            />
          </Panel>
          <Panel title="Output">
            <Timestamps run={run} hint="Adds the Timed tab and the srt and vtt downloads." />
            <OptionAuto run={run} name="condition_on_previous_text" label="Carry context between windows" />
            <OptionAuto run={run} name="num_beams" label="Beams" hint="More beams search harder and run slower." />
          </Panel>
          <Chunking run={run} />
        </>
      }
      extra={
        <About
          points={[
            "151 languages in a small model (about 0.3 GB); expect much weaker results in the less common ones.",
            "Works in 30 second windows.",
            "Translation quality and the languages it can translate into are not documented well; check the result.",
            "Smoke-tested only: one short English clip on a Linux CPU.",
          ]}
        />
      }
    />
  );
};

const ui: FamilyUi = {
  title: "OWSM",
  tagline: "Small open model for 151 languages, with translation. 0.3 GB.",
  group: "stt",
  views: [{ id: "transcribe", label: "Transcribe", View: Transcribe }],
};

export default ui;
