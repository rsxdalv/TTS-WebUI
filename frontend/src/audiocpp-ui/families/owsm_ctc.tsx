// OWSM-CTC: the 1B CTC sibling of OWSM for 151 languages, with translation. Languages are ISO 639-3 codes ("eng").
// No word times: the model has no such option.
import React from "react";
import { Chips, OptionSelect, Panel } from "../kit";
import { About, Chunking, TranscribeStudio } from "../shared/stt";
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
      note="Plain text only: no word times, subtitles or speakers."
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
          <Chunking run={run} />
        </>
      }
      extra={
        <About
          points={[
            "151 languages in a 1 billion parameter model (about 3.9 GB download); expect weaker results in the less common ones.",
            "Gives text without times. For subtitles, use OWSM or another model with word times.",
            "Translation quality and the languages it can translate into are not documented well; check the result.",
            "Smoke-tested only: one short English clip on a Linux CPU.",
          ]}
        />
      }
    />
  );
};

const ui: FamilyUi = {
  title: "OWSM-CTC",
  tagline: "The larger CTC take on OWSM: 151 languages, with translation. 3.9 GB.",
  group: "stt",
  views: [{ id: "transcribe", label: "Transcribe", View: Transcribe }],
};

export default ui;
