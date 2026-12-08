// Maya1: no preset voices and no reference clip. The voice is what the description says (the required `instruct`).
import React from "react";
import {
  GenerateBar,
  MoreOptions,
  OptionSlider,
  OutputPanel,
  Panel,
  Presets,
  SeedField,
  Studio,
  Takes,
  TextPanel,
  useClaim,
} from "../kit";
import { VoiceDesigner, type Trait } from "../shared/design";
import type { Run } from "../useRun";
import type { FamilyUi } from "../types";

const DEFAULT_VOICE = "Warm female voice in her 30s with an American accent and conversational pacing.";

const choices = (...pairs: [string, string][]) => pairs.map(([label, value]) => ({ label, value }));

const TRAITS: Trait[] = [
  { label: "Speaker", choices: choices(["female", "female voice"], ["male", "male voice"]) },
  {
    label: "Age",
    choices: choices(["20s", "in their 20s"], ["30s", "in their 30s"], ["40s", "in their 40s"], ["older", "older adult"]),
  },
  {
    label: "Accent",
    choices: choices(
      ["American", "American accent"],
      ["British", "British accent"],
      ["Australian", "Australian accent"],
      ["Indian", "Indian accent"]
    ),
  },
  { label: "Timbre", choices: choices(["warm", "warm timbre"], ["deep", "deep timbre"], ["bright", "bright timbre"], ["raspy", "raspy timbre"]) },
  {
    label: "Delivery",
    choices: choices(
      ["conversational", "conversational pacing"],
      ["calm", "slow, calm delivery"],
      ["energetic", "fast, energetic delivery"]
    ),
  },
];

const compose = (picked: string[]) =>
  picked.length === 0 ? "" : `${picked.join(", ").replace(/^./, (c) => c.toUpperCase())}.`;

const VOICES = [
  { label: "Conversational host", value: DEFAULT_VOICE },
  { label: "Narrator", value: "Deep male voice in his 40s with a British accent, slow and measured storytelling delivery." },
  { label: "Support agent", value: "Friendly female voice in her 20s with an American accent, clear and patient." },
  { label: "Announcer", value: "Bright, energetic male voice in his 30s with an American accent and fast pacing." },
];

const Speak = ({ run }: { run: Run }) => {
  useClaim("instruct");
  const voice = typeof run.values.instruct === "string" ? run.values.instruct : "";
  const setVoice = (v: string) => run.setValue("instruct", v || undefined);
  // A new visitor starts with a voice that works: the model refuses to run without one.
  React.useEffect(() => {
    if (run.values.instruct === undefined) run.setValue("instruct", DEFAULT_VOICE);
    // once per visit
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <Studio
      left={
        <>
          <VoiceDesigner
            value={voice}
            onChange={setVoice}
            description="Required. Describe who is speaking: age, accent, timbre and delivery."
            placeholder={DEFAULT_VOICE}
            traits={TRAITS}
            compose={compose}
            presets={VOICES}
          />
          <TextPanel
            run={run}
            description="English. Put an emotion tag where it should happen."
            tags={["<laugh>", "<whisper>", "<sigh>", "<gasp>"]}
            examples={[
              { label: "Welcome back", text: "Welcome back. <laugh> Today is going to be interesting." },
              { label: "A secret", text: "Come closer. <whisper> I think I know where they hid it." },
              { label: "Long day", text: "<sigh> It has been a long day, but we finally got it working." },
              { label: "Surprise", text: "<gasp> You actually remembered! I did not see that coming." },
            ]}
          />
        </>
      }
      right={
        <>
          <Panel title="Delivery" description="Lower temperature keeps it steady, higher makes it livelier.">
            <Presets
              run={run}
              presets={[
                { label: "Steady", values: { temperature: "0.2" } },
                { label: "Default", values: { temperature: undefined } },
                { label: "Lively", values: { temperature: "0.7" } },
              ]}
            />
            <OptionSlider run={run} name="temperature" min={0.05} max={1.5} />
            <OptionSlider run={run} name="top_p" label="Top p" min={0.05} max={1} />
            <OptionSlider run={run} name="repetition_penalty" min={1} max={2} />
            <SeedField run={run} />
          </Panel>
          <MoreOptions run={run} />
          <GenerateBar run={run} />
          <OutputPanel run={run} />
        </>
      }
      below={<Takes run={run} />}
    />
  );
};

const ui: FamilyUi = {
  title: "Maya1",
  tagline: "Expressive English speech in a voice you describe in plain words, with inline laughs, whispers and sighs.",
  group: "design",
  sample: "Welcome back. <laugh> Today is going to be interesting.",
  views: [{ id: "design", label: "Design a voice", View: Speak }],
};

export default ui;
