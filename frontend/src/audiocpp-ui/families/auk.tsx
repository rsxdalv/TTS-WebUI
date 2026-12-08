/**
 * AuK reads one instruction, not plain text. With the `instruct` option audio.cpp wraps the words itself
 * ("Generate speech based on the following description: ..."); without it the text must be the whole instruction.
 * The words are therefore this studio's own field, and each tab builds what is sent from them.
 */
import React from "react";
import { Slider } from "../../components/ui/slider";
import { Textarea } from "../../components/ui/textarea";
import {
  Chips,
  GenerateBar,
  MoreOptions,
  OptionSlider,
  OutputPanel,
  Panel,
  ReferencePanel,
  SeedField,
  Studio,
  Takes,
} from "../kit";
import { Note, useDraft, useNoReference, useViewValues, VoiceDesigner } from "../shared/design";
import type { Run } from "../useRun";
import type { FamilyUi } from "../types";

const SAMPLE = "The next train leaves in ten minutes.";

/** The cookbook's zero-shot template (github.com/Tencent-Hunyuan/AuK, docs/COOKBOOK.md). */
const sameVoice = (words: string) => `Say the following with the same voice: "${words}"`;

/** AuK has to be told how long the clip is. About 150 words, or 4 CJK characters, a second. */
const estimateSeconds = (words: string) => {
  const cjk = words.match(/[぀-ヿ㐀-鿿가-힯]/g)?.length ?? 0;
  const latin = words.replace(/[぀-ヿ㐀-鿿가-힯]/g, " ").match(/[\p{L}\p{N}'’]+/gu)?.length ?? 0;
  return Math.max(1.5, Math.round((cjk / 4 + latin / 2.5 + 0.5) * 2) / 2);
};

/** Keeps what is sent in step with the tab's own fields. */
const useSentText = (run: Run, text: string) => {
  React.useEffect(() => {
    if (run.text !== text) run.setText(text);
  });
};

const Words = ({ words, setWords }: { words: string; setWords: (v: string) => void }) => (
  <Panel title="Words to speak" description="Only what should be said. The language follows the words.">
    <Textarea rows={5} aria-label="Words to speak" value={words} onChange={(e) => setWords(e.target.value)} />
  </Panel>
);

/** The output length: the estimate until the user moves the slider. */
const Length = ({
  value,
  auto,
  onChange,
}: {
  value: string;
  auto: string;
  onChange: (v: string) => void;
}) => (
  <div className="flex flex-col gap-1">
    <div className="flex items-center justify-between text-sm">
      <span className="font-medium">Length</span>
      <span className="text-muted-foreground">{value ? `${value} s` : auto}</span>
    </div>
    <Slider
      aria-label="Length in seconds"
      min={1}
      max={30}
      step={0.5}
      value={[Number(value) || Number.parseFloat(auto.replace(/[^\d.]/g, "")) || 5]}
      onValueChange={([v]) => onChange(String(v))}
    />
    {value && (
      <button type="button" className="self-start text-xs underline" onClick={() => onChange("")}>
        Back to automatic
      </button>
    )}
  </div>
);

const Sampling = ({ run, children }: { run: Run; children: React.ReactNode }) => (
  <Panel title="Generation">
    {children}
    <OptionSlider run={run} name="num_inference_steps" label="Steps" min={4} max={64} step={1} />
    <OptionSlider run={run} name="guidance_scale" label="Guidance" min={0} max={5} step={0.1} />
    <SeedField run={run} />
  </Panel>
);

const EditingNote = () => (
  <Note>
    AuK can also edit audio (noise, pitch, speed, emotion, separation), but audio.cpp offers that only through its
    command line, so there is no editing form here.
  </Note>
);

const Design = ({ run }: { run: Run }) => {
  const [words, setWords] = useDraft(run, "words", SAMPLE);
  const [voice, setVoice] = useDraft(run, "voice", "A warm male voice speaking clear English.");
  const [length, setLength] = useDraft(run, "length");
  const estimate = estimateSeconds(words);
  useNoReference(run);
  useSentText(run, words);
  useViewValues(run, { instruct: voice.trim() || undefined, duration_sec: length || String(estimate) });
  return (
    <Studio
      left={
        <>
          <Words words={words} setWords={setWords} />
          <VoiceDesigner
            value={voice}
            onChange={setVoice}
            presets={[
              { label: "Clear man", value: "A warm male voice speaking clear English." },
              { label: "Calm narrator", value: "A calm middle-aged woman narrating slowly and clearly." },
              { label: "Bright host", value: "A cheerful young woman speaking quickly, like a radio host." },
              { label: "温柔女声", value: "一位二十多岁的女性，声音柔和亲密，语速稍缓，音色甜美自然。" },
            ]}
          />
        </>
      }
      right={
        <>
          <Sampling run={run}>
            <Length value={length} auto={`automatic, about ${estimate} s`} onChange={setLength} />
          </Sampling>
          <MoreOptions run={run} />
          {run.busy || voice.trim() ? (
            <GenerateBar run={run} />
          ) : (
            <Note>Describe the voice first. Without a description AuK would read the words as an instruction.</Note>
          )}
          <OutputPanel run={run} />
          <EditingNote />
        </>
      }
      below={<Takes run={run} />}
    />
  );
};

const Clone = ({ run }: { run: Run }) => {
  const [words, setWords] = useDraft(run, "words", SAMPLE);
  const [mode, setMode] = useDraft(run, "mode", "words");
  const [full, setFull] = useDraft(run, "instruction", sameVoice(SAMPLE));
  const [length, setLength] = useDraft(run, "length");
  const own = mode === "full";
  const sent = own ? full : words.trim() ? sameVoice(words.trim()) : "";
  const estimate = estimateSeconds(words);
  useSentText(run, sent);
  // Left to itself AuK makes the clip as long as the reference, so a length is always sent.
  useViewValues(run, { instruct: undefined, duration_sec: length || String(estimate) });
  return (
    <Studio
      left={
        <>
          <ReferencePanel run={run} hint="A short, clean clip of the voice to copy. It is not saved." />
          <Chips
            items={[
              { label: "Just the words", value: "words" },
              { label: "Write the whole instruction", value: "full" },
            ]}
            active={mode}
            onPick={(m) => {
              if (m === "full" && words.trim()) setFull(sameVoice(words.trim()));
              setMode(m);
            }}
          />
          {own ? (
            <Panel title="Instruction" description="Sent to AuK as written: say what to do and quote the words.">
              <Textarea rows={5} aria-label="Instruction" value={full} onChange={(e) => setFull(e.target.value)} />
            </Panel>
          ) : (
            <>
              <Words words={words} setWords={setWords} />
              {sent && (
                <div className="rounded-md bg-muted p-3 text-xs text-muted-foreground">AuK receives: {sent}</div>
              )}
            </>
          )}
        </>
      }
      right={
        <>
          <Sampling run={run}>
            <Length value={length} auto={`automatic, about ${estimate} s`} onChange={setLength} />
          </Sampling>
          <MoreOptions run={run} />
          {run.busy || run.reference ? <GenerateBar run={run} /> : <Note>Choose a reference clip to clone from.</Note>}
          <OutputPanel run={run} />
          <EditingNote />
        </>
      }
      below={<Takes run={run} />}
    />
  );
};

const ui: FamilyUi = {
  title: "AuK",
  tagline: "Tencent's instruction-driven speech: describe a voice, or have a clip's voice say your words.",
  group: "design",
  sample: SAMPLE,
  views: [
    { id: "design", label: "Design a voice", View: Design },
    { id: "clone", label: "Clone a voice", View: Clone },
  ],
};

export default ui;
