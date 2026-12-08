// F5-TTS, offered as the Habibi finetune: Arabic voice cloning by dialect. The text boxes are its own (dir="auto"),
// because Arabic reads right to left, and Generate waits for the reference clip the model cannot do without.
import React from "react";
import { Textarea } from "../../components/ui/textarea";
import { Label } from "../../components/ui/label";
import {
  AudioDrop,
  Chips,
  GenerateBar,
  MoreOptions,
  OptionSlider,
  OptionToggle,
  OutputPanel,
  Panel,
  Presets,
  SeedField,
  Studio,
  Takes,
  useClaim,
} from "../kit";
import { OptionPanel } from "../shared/clone";
import type { Run } from "../useRun";
import type { FamilyUi } from "../types";

/** The dialect tokens of the Habibi checkpoint. */
const DIALECTS: [string, string][] = [
  ["UNK", "Unspecified"],
  ["MSA", "Modern Standard Arabic"],
  ["SAU", "Saudi Arabia"],
  ["UAE", "United Arab Emirates"],
  ["OMN", "Oman"],
  ["IRQ", "Iraq"],
  ["LEV", "Levant"],
  ["EGY", "Egypt"],
  ["SDN", "Sudan"],
  ["LBY", "Libya"],
  ["TUN", "Tunisia"],
  ["ALG", "Algeria"],
  ["MAR", "Morocco"],
];

const EXAMPLES: { label: string; dialect: string; text: string }[] = [
  { label: "Standard", dialect: "MSA", text: "صباح الخير، نرحب بكم في نشرة أخبار اليوم." },
  { label: "Egyptian", dialect: "EGY", text: "إزيك؟ عامل إيه النهارده؟ أنا مبسوط إني شفتك." },
  { label: "Levantine", dialect: "LEV", text: "كيفك اليوم؟ شو رأيك نشرب فنجان قهوة سوا؟" },
  { label: "Saudi", dialect: "SAU", text: "وش أخبارك؟ إن شاء الله أمورك كلها طيبة." },
];

const SAMPLE = "مرحبًا بكم، هذا اختبار قصير لاستنساخ الصوت باللغة العربية.";

const setDialect = (run: Run, code: string) => run.setValue("dialect", code === "UNK" ? undefined : code);

const ArabicText = ({ run }: { run: Run }) => (
  <Panel
    title="Text"
    description="Arabic text to speak in the reference voice."
    actions={<span className="text-xs text-muted-foreground">{run.text.length} chars</span>}
  >
    <Textarea
      dir="auto"
      rows={7}
      aria-label="Text"
      className="text-lg leading-relaxed"
      placeholder="اكتب النص هنا..."
      value={run.text}
      onChange={(e) => run.setText(e.target.value)}
    />
    <div className="flex flex-col gap-1">
      <span className="text-xs text-muted-foreground">Examples (they pick the dialect too)</span>
      <Chips
        items={EXAMPLES.map((e) => ({ label: e.label, value: e.text, title: e.text }))}
        active={run.text}
        onPick={(text) => {
          run.setText(text);
          const example = EXAMPLES.find((e) => e.text === text);
          if (example && run.option("dialect")) setDialect(run, example.dialect);
        }}
      />
    </div>
  </Panel>
);

const Reference = ({ run }: { run: Run }) =>
  run.takesReference ? (
    <Panel
      title="Reference voice"
      description="Needed: 5 to 10 seconds of clean speech. A long clip is cut at about 11 s on a GPU and 5 s on the CPU. The clip is not saved."
    >
      <AudioDrop file={run.reference} onFile={run.setReference} label="Drop a reference clip or click to choose" />
      {run.model.reference_text && (
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="f5-ref-text">What the clip says (required)</Label>
          <Textarea
            id="f5-ref-text"
            dir="auto"
            rows={3}
            value={run.refText}
            onChange={(e) => run.setRefText(e.target.value)}
          />
          <span className="text-xs text-muted-foreground">
            Write exactly what is heard, or words from the transcript leak into the result.
          </span>
        </div>
      )}
    </Panel>
  ) : null;

const Dialect = ({ run }: { run: Run }) => {
  useClaim("dialect");
  return (
    <OptionPanel run={run} names={["dialect"]} title="Dialect" description="Pick the one the text is written in.">
      <Chips
        items={DIALECTS.map(([value, label]) => ({ value, label, title: value }))}
        active={String(run.values.dialect ?? "UNK")}
        onPick={(code) => setDialect(run, code)}
      />
    </OptionPanel>
  );
};

const Clone = ({ run }: { run: Run }) => {
  // The shared run only asks for the transcript once there is a clip; this model needs the clip itself too.
  const gated: Run =
    run.takesReference && !run.reference ? { ...run, blockers: [...run.blockers, "choose a reference voice"] } : run;
  return (
    <Studio
      left={
        <>
          <ArabicText run={run} />
          <Reference run={run} />
        </>
      }
      right={
        <>
          <Dialect run={run} />
          <OptionPanel run={run} names={["speed", "strip_diacritics", "seed"]} title="Delivery">
            <OptionSlider
              run={run}
              name="speed"
              label="Speed"
              min={0.5}
              max={2}
              hint="Very short chunks (under 10 characters) are always spoken slowly."
            />
            <OptionToggle
              run={run}
              name="strip_diacritics"
              label="Strip diacritics"
              hint="The model was trained on text without harakat."
            />
            <SeedField run={run} />
          </OptionPanel>
          <OptionPanel
            run={run}
            names={["num_inference_steps", "guidance_scale", "sway_sampling_coef"]}
            title="Quality"
          >
            <Presets
              run={run}
              presets={[
                { label: "Draft", title: "16 steps", values: { num_inference_steps: "16" } },
                { label: "Standard", title: "32 steps", values: { num_inference_steps: undefined } },
                { label: "Fine", title: "48 steps", values: { num_inference_steps: "48" } },
              ]}
            />
            <OptionSlider run={run} name="num_inference_steps" label="Steps" min={4} max={64} step={1} />
            <OptionSlider run={run} name="guidance_scale" label="Guidance" min={0} max={10} step={0.1} />
            <OptionSlider run={run} name="sway_sampling_coef" label="Sway sampling" min={-5} max={5} step={0.1} />
          </OptionPanel>
          <MoreOptions run={run} />
          <GenerateBar run={gated} label="Clone voice" />
          <OutputPanel run={run} />
        </>
      }
      below={<Takes run={run} />}
    />
  );
};

const ui: FamilyUi = {
  title: "F5-TTS Habibi",
  tagline:
    "Arabic voice cloning by dialect, with the Habibi finetune of F5-TTS. Needs a reference clip and its transcript. Non-commercial license.",
  group: "clone",
  sample: SAMPLE,
  views: [{ id: "clone", label: "Clone", View: Clone }],
};

export default ui;
