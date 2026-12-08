// VoxCPM2 has no instruction option: upstream (OpenBMB/VoxCPM README) puts a voice description or a style in
// parentheses at the start of the text. The tabs keep the person's text and the parentheses apart and join them in
// run.text, which every tab rewrites, so no tab sends another tab's prefix.
import React from "react";
import { Textarea } from "../../components/ui/textarea";
import { Label } from "../../components/ui/label";
import {
  Chips,
  GenerateBar,
  MoreOptions,
  OptionSlider,
  OutputPanel,
  Panel,
  Presets,
  ReferencePanel,
  SeedField,
  Studio,
  Takes,
  TextPanel,
} from "../kit";
import { Note, useDraft, useNoReference, useViewValues, VoiceDesigner } from "../shared/design";
import type { Run, Take } from "../useRun";
import type { FamilyUi } from "../types";

const SAMPLE = "Hello, welcome to VoxCPM2. This voice did not exist a moment ago.";

const clean = (s: string) => s.replace(/[()（）]/g, " ").replace(/\s+/g, " ").trim();

const compose = (prefix: string, body: string) => {
  if (!body.trim()) return "";
  return clean(prefix) ? `(${clean(prefix)})${body}` : body;
};

const split = (text: string) => {
  const m = /^\(([^()]*)\)/.exec(text);
  return m ? { prefix: m[1], body: text.slice(m[0].length) } : { prefix: "", body: text };
};

/**
 * The run as the shared parts see it on one tab: its text box holds only the person's words, Reset and "use
 * parameters" restore the two halves, and the tab can add reasons not to generate yet.
 */
const useComposed = (run: Run, prefix: string, setPrefix?: (v: string) => void, missing: string[] = []) => {
  const [body, setBody] = useDraft(run, "body", SAMPLE);
  const text = compose(prefix, body);
  React.useEffect(() => {
    if (run.text !== text) run.setText(text);
  });
  const shown: Run = {
    ...run,
    text: body,
    setText: setBody,
    blockers: [...run.blockers, ...missing],
    reset: () => {
      setBody(SAMPLE);
      setPrefix?.("");
      run.reset();
    },
    reuse: (t: Take) => {
      const parts = split(t.text);
      setBody(parts.body);
      setPrefix?.(parts.prefix);
      run.reuse(t);
    },
  };
  return shown;
};

const Quality = ({ run }: { run: Run }) => (
  <Panel title="Quality">
    <Presets
      run={run}
      presets={[
        { label: "Draft", values: { num_inference_steps: "6" } },
        { label: "Standard", values: { num_inference_steps: undefined } },
        { label: "Fine", values: { num_inference_steps: "24" } },
      ]}
    />
    <OptionSlider run={run} name="num_inference_steps" label="Flow steps" min={1} max={50} step={1} />
    <OptionSlider run={run} name="guidance_scale" label="Guidance" min={0} max={5} step={0.1} />
    <SeedField run={run} />
  </Panel>
);

const Result = ({ run }: { run: Run }) => (
  <>
    <Quality run={run} />
    <MoreOptions run={run} />
    <GenerateBar run={run} />
    <OutputPanel run={run} />
  </>
);

const Sent = ({ run, body }: { run: Run; body: string }) =>
  run.text && run.text !== body ? (
    <p className="wrap-break-word text-xs text-muted-foreground">Sent to the model: {run.text}</p>
  ) : null;

const Design = ({ run }: { run: Run }) => {
  const [voice, setVoice] = useDraft(run, "design", "A young woman, gentle and sweet voice");
  const shown = useComposed(run, voice, setVoice);
  useNoReference(run);
  useViewValues(run, { ultimate_clone: undefined, prompt_text: undefined });
  return (
    <Studio
      left={
        <>
          <VoiceDesigner
            value={voice}
            onChange={setVoice}
            description="Leave it empty to let the model pick a voice. Results vary between runs, so try a few seeds."
            presets={[
              { label: "Gentle young woman", value: "A young woman, gentle and sweet voice" },
              { label: "Deep narrator", value: "An older man, deep and steady voice, slow documentary narration" },
              { label: "Cheerful host", value: "A young man, bright and energetic podcast host" },
              { label: "Calm teacher", value: "A middle-aged woman, calm, clear and patient" },
            ]}
          />
          <TextPanel run={shown} description="What the designed voice says." />
          <Sent run={run} body={shown.text} />
        </>
      }
      right={<Result run={shown} />}
      below={<Takes run={shown} />}
    />
  );
};

const STYLES = ["slightly faster, cheerful tone", "slow and calm", "serious and firm", "soft and warm", "excited"];

const Clone = ({ run }: { run: Run }) => {
  const [style, setStyle] = useDraft(run, "style");
  const shown = useComposed(run, style, setStyle, run.reference ? [] : ["choose a reference voice"]);
  useViewValues(run, { ultimate_clone: undefined, prompt_text: undefined });
  return (
    <Studio
      left={
        <>
          <ReferencePanel run={run} hint="A short clip of clean speech. The clip is not saved." />
          <TextPanel run={shown} description="What the cloned voice says." />
          <Panel title="Style (optional)" description="Steers pace and emotion; the voice stays the clip's.">
            <Chips items={STYLES.map((s) => ({ label: s, value: s }))} onPick={setStyle} active={style} />
            <Textarea
              rows={2}
              aria-label="Style"
              placeholder="slightly faster, cheerful tone"
              value={style}
              onChange={(e) => setStyle(e.target.value)}
            />
          </Panel>
          <Sent run={run} body={shown.text} />
        </>
      }
      right={<Result run={shown} />}
      below={<Takes run={shown} />}
    />
  );
};

const Ultimate = ({ run }: { run: Run }) => {
  const [transcript, setTranscript] = useDraft(run, "transcript");
  const missing = [
    ...(run.reference ? [] : ["choose a reference voice"]),
    ...(transcript.trim() ? [] : ["write what the reference clip says"]),
  ];
  const shown = useComposed(run, "", undefined, missing);
  useViewValues(run, { ultimate_clone: true, prompt_text: transcript.trim() || undefined });
  return (
    <Studio
      left={
        <>
          <ReferencePanel run={run} hint="The clip is continued by the model. The clip is not saved." />
          <Panel title="Transcript of the clip" description="Required: the exact words spoken in the clip.">
            <Label htmlFor="voxcpm2-transcript" className="sr-only">
              Transcript of the clip
            </Label>
            <Textarea
              id="voxcpm2-transcript"
              rows={3}
              value={transcript}
              onChange={(e) => setTranscript(e.target.value)}
            />
          </Panel>
          <TextPanel run={shown} description="What comes next, in the same voice." />
          {run.option("ultimate_clone") ? null : <Note>This variant has no ultimate clone option.</Note>}
        </>
      }
      right={<Result run={shown} />}
      below={<Takes run={shown} />}
    />
  );
};

const ui: FamilyUi = {
  title: "VoxCPM2",
  tagline: "48 kHz speech in 30 languages: design a voice from a description, or clone one from a short clip.",
  group: "design",
  sample: SAMPLE,
  views: [
    { id: "design", label: "Design", hint: "Invent a voice by describing it.", View: Design },
    { id: "clone", label: "Clone", hint: "Copy a voice from a clip, and optionally steer its style.", View: Clone },
    {
      id: "ultimate",
      label: "Ultimate clone",
      hint: "Closer copy: the model continues the clip, so it needs the clip's exact words.",
      View: Ultimate,
    },
  ],
};

export default ui;
