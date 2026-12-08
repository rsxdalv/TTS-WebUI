// Chatterbox Turbo: English only, one built-in voice (a reference clip is rejected), with inline emotion tags. The
// docs name [laugh] and [sigh] of its 19 tags, so only those two have buttons.
import React from "react";
import { OptionSlider, Presets } from "../kit";
import { CloneStudio, LongTextPanel, OptionPanel, SamplingPanel } from "../shared/clone";
import type { Run } from "../useRun";
import type { FamilyUi } from "../types";

const Speak = ({ run }: { run: Run }) => (
  <CloneStudio
    run={run}
    text={{
      description: "English only, in the model's one built-in voice. The tag buttons insert a sound at the cursor.",
      tags: ["[laugh]", "[sigh]"],
      examples: [
        {
          label: "Good news",
          text: "I finally fixed the bug [laugh] and it was a single missing comma the whole time.",
        },
        {
          label: "Long day",
          text: "[sigh] Another meeting about the meeting. Fine, put it on the calendar.",
        },
        {
          label: "Support call",
          text: "Thanks for calling. I have your order right here, and it should reach you by Thursday.",
        },
      ],
    }}
    controls={
      <>
        <OptionPanel run={run} names={["temperature"]} title="Delivery" description="How much the reading varies.">
          <Presets
            run={run}
            presets={[
              { label: "Steady", values: { temperature: "0.5" } },
              { label: "Default", values: { temperature: undefined } },
              { label: "Lively", values: { temperature: "1.1" } },
            ]}
          />
        </OptionPanel>
        <SamplingPanel run={run} ranges={{ top_k: { max: 2000 } }} />
        <OptionPanel run={run} names={["max_tokens"]} title="Length">
          <OptionSlider
            run={run}
            name="max_tokens"
            label="Max speech tokens"
            hint="A cap on how long one chunk can get."
            min={50}
            max={2000}
            step={10}
          />
        </OptionPanel>
        <LongTextPanel run={run} />
      </>
    }
  />
);

const ui: FamilyUi = {
  title: "Chatterbox Turbo",
  tagline: "A fast, distilled Chatterbox for English speech with laughs and sighs, in one built-in voice.",
  group: "clone",
  sample: "Well, that was faster than I expected [laugh]. Let's try one more line before we call it a day.",
  views: [{ id: "speak", label: "Speak", View: Speak }],
};

export default ui;
