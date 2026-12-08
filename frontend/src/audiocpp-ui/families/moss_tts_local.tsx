// MOSS-TTS-Local: 31 languages (also mixed in one text), zero-shot cloning without a transcript, long form.
import React from "react";
import {
  GenerateBar,
  MoreOptions,
  OptionSelect,
  OptionSlider,
  OptionToggle,
  OutputPanel,
  Panel,
  Presets,
  ReferencePanel,
  Studio,
  Takes,
  TextPanel,
} from "../kit";
import { useNoReference } from "../shared/design";
import { LengthNote, SamplingPanel } from "../shared/expressive";
import type { Run } from "../useRun";
import type { FamilyUi } from "../types";

const LANGUAGES = [
  { label: "English", text: "The ferry leaves at a quarter past nine, so there is still time for one more coffee." },
  { label: "中文", text: "今天天气很好，我们下午一起去公园散步吧。" },
  { label: "日本語", text: "駅の近くに新しいパン屋ができました。朝七時から開いています。" },
  { label: "Deutsch", text: "Der Zug nach Hamburg hat heute leider zehn Minuten Verspätung." },
  { label: "Español", text: "Si mañana hace sol, iremos a comer a la orilla del río." },
  { label: "Français", text: "La bibliothèque ferme à dix-huit heures, mais le café reste ouvert." },
];

const MIXED = [
  { label: "English + 中文", text: "Let's meet at the station, 然后我们一起坐地铁去机场。" },
  { label: "English + Español", text: "The meeting is done, así que podemos irnos a comer." },
  { label: "English + 日本語", text: "The demo went well, 本当にありがとうございました。" },
];

const STORY =
  "The lighthouse keeper had a habit of counting the boats as they came home. On most evenings the number matched the one he had written down at dawn, and he would close the book, put the kettle on and listen to the radio.\n\n" +
  "One evening in late autumn the count came up one short. He checked the page twice, walked out to the railing and waited. The wind had dropped, the water lay flat, and far out, beyond the last buoy, a single small light was making its slow way back.";

const Sampling = ({ run }: { run: Run }) => (
  <SamplingPanel
    run={run}
    temperature={{ max: 3 }}
    topK={{ max: 100 }}
    repetition={{ hint: "1 leaves repeats alone." }}
  >
    <Presets
      run={run}
      presets={[
        { label: "Steadier", values: { temperature: "1.2", top_p: "0.7" } },
        { label: "Model default", values: { temperature: undefined, top_p: undefined } },
        { label: "Livelier", values: { temperature: "2", top_p: "0.9" } },
      ]}
    />
    <OptionToggle run={run} name="do_sample" label="Sample" hint="Off picks the most likely sound every time." />
  </SamplingPanel>
);

const LongText = ({ run }: { run: Run }) => (
  <Panel title="Long text" description="How a long text is cut into pieces, and where generation stops.">
    <OptionSlider run={run} name="text_chunk_size" label="Chunk size (characters)" min={50} max={4096} step={10} />
    <OptionSelect
      run={run}
      name="text_chunk_mode"
      label="Where to cut"
      choices={[
        { value: "default", label: "Default" },
        { value: "tag_aware", label: "Keep tags with their text" },
        { value: "japanese", label: "Japanese" },
        { value: "endline", label: "One chunk per line" },
      ]}
    />
    <OptionSlider run={run} name="max_tokens" label="Max audio frames" min={64} max={8192} step={64} />
  </Panel>
);

const Speak = ({ run }: { run: Run }) => {
  // This tab speaks without a clip: one chosen on another tab is put aside, not sent from here.
  useNoReference(run);
  return (
    <Studio
      left={
        <>
          <TextPanel
            run={run}
            description="31 languages; the model works out which one from the text."
            rows={7}
            examples={LANGUAGES}
          />
          <Panel title="Mix languages" description="One text may switch language part way through.">
            <div className="flex flex-wrap gap-2">
              {MIXED.map((m) => (
                <button
                  key={m.label}
                  type="button"
                  title={m.text}
                  className="rounded-full border px-2.5 py-1 text-xs hover:bg-accent"
                  onClick={() => run.setText(m.text)}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </Panel>
        </>
      }
      right={
        <>
          <Sampling run={run} />
          <MoreOptions run={run} />
          <GenerateBar run={run} />
          <OutputPanel run={run} />
        </>
      }
      below={<Takes run={run} />}
    />
  );
};

const Clone = ({ run }: { run: Run }) => (
  <Studio
    left={
      <>
        <ReferencePanel
          run={run}
          title="Voice to clone"
          hint="A few seconds of clean speech is enough to start with; no transcript is needed. Without a clip the model speaks in a voice of its own. The clip is not saved."
        />
        <TextPanel run={run} title="What the cloned voice says" rows={6} examples={LANGUAGES} />
      </>
    }
    right={
      <>
        <Sampling run={run} />
        <MoreOptions run={run} />
        <GenerateBar run={run} label={run.reference ? "Speak in this voice" : "Generate"} />
        <OutputPanel run={run} />
      </>
    }
    below={<Takes run={run} />}
  />
);

const LongForm = ({ run }: { run: Run }) => (
  <Studio
    left={
      <>
        <TextPanel run={run} title="Script" rows={16} examples={[{ label: "A short story", text: STORY }]} />
        <LengthNote run={run} />
        <ReferencePanel
          run={run}
          title="Narrator (optional)"
          hint="Add a clip to keep one chosen voice across the whole text. No transcript is needed."
        />
      </>
    }
    right={
      <>
        <LongText run={run} />
        <Sampling run={run} />
        <MoreOptions run={run} />
        <GenerateBar run={run} label="Narrate" />
        <OutputPanel run={run} label="Narration" />
      </>
    }
    below={<Takes run={run} />}
  />
);

const ui: FamilyUi = {
  title: "MOSS-TTS-Local",
  tagline: "High-fidelity speech in 31 languages, even mixed in one sentence, with voice cloning and long-form reading.",
  group: "expressive",
  sample: "Hello! I can read a single line or a whole chapter, 也可以在一句话里切换语言。",
  views: [
    { id: "speak", label: "Speak", View: Speak },
    { id: "clone", label: "Clone a voice", hint: "Say any text in the voice of a short recording.", View: Clone },
    { id: "long", label: "Long form", hint: "Chapters and articles, cut into pieces and read in one take.", View: LongForm },
  ],
};

export default ui;
