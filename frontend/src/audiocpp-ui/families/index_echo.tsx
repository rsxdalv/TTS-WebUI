// Index-Echo-S2TT: Chinese speech in, translated subtitle text out. The cues come inside the model's plain text.
import React from "react";
import { OptionSelect, OptionText, Panel } from "../kit";
import { About, Chunking, TranscribeStudio } from "../shared/stt";
import type { Run } from "../useRun";
import type { FamilyUi } from "../types";

const Translate = ({ run }: { run: Run }) => (
  <TranscribeStudio
    run={run}
    inputTitle="Chinese speech to translate"
    note="You get timed bilingual subtitle cues as plain text. There is no Timed tab and no srt or vtt download."
    settings={
      <>
        <Panel title="Translation">
          <OptionSelect
            run={run}
            name="target_language"
            label="Translate into"
            choices={[
              { value: "en", label: "English" },
              { value: "es", label: "Spanish" },
              { value: "ja", label: "Japanese" },
            ]}
          />
          <OptionText
            run={run}
            name="glossary"
            label="Glossary"
            rows={3}
            hint="Names and terms with the translation you want. audio.cpp's model page defines the format."
          />
        </Panel>
        <Chunking run={run} />
      </>
    }
    extra={
      <About
        points={[
          "It translates; it is not a plain transcriber. The spoken language should be Chinese.",
          "Output languages: English (default), Spanish and Japanese.",
          "Long recordings are worked through in pieces of about a minute.",
          "The cues are part of the text: copy or download txt, and make subtitle files from it yourself.",
          "About 4.9 GB. Upstream status: experimental. Tested only with an English clip: translation from Chinese is untested.",
        ]}
      />
    }
  />
);

const ui: FamilyUi = {
  title: "Index-Echo (speech translation)",
  tagline: "Chinese speech into English, Spanish or Japanese subtitle text. 4.9 GB, experimental.",
  group: "stt",
  views: [{ id: "translate", label: "Translate", View: Translate }],
};

export default ui;
