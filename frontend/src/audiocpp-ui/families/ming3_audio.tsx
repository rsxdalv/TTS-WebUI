// Ming 3.0 Audio Tiny: its Talker speaks (a named voice or a cloned one) and its Thinker transcribes (the
// Transcribe view). Audio understanding by question and speech-to-speech are not offered.
import React from "react";
import { Input } from "../../components/ui/input";
import {
  Chips,
  GenerateBar,
  LanguagePicker,
  MoreOptions,
  OptionSelect,
  OptionSlider,
  OptionText,
  OptionToggle,
  OutputPanel,
  Panel,
  ReferencePanel,
  Studio,
  Takes,
  TextPanel,
  useClaim,
} from "../kit";
import { LengthNote, SamplingPanel } from "../shared/expressive";
import { About, TranscribeStudio } from "../shared/stt";
import type { Run } from "../useRun";
import type { FamilyUi } from "../types";

// ---- the voices ----

/** The emotions that follow a character's name in voice ids like "灵信远_生气". */
const EMOTIONS: Record<string, string> = {
  中性: "Neutral",
  高兴: "Happy",
  悲伤: "Sad",
  生气: "Angry",
  恐惧: "Fear",
  厌恶: "Disgust",
  惊讶: "Surprise",
};

const split = (id: string) => {
  const at = id.lastIndexOf("_");
  const emotion = at > 0 ? id.slice(at + 1) : "";
  return EMOTIONS[emotion] ? { character: id.slice(0, at), emotion } : null;
};

type Kind = "english" | "emotive" | "chinese" | "roles";

const KINDS: { value: Kind; label: string }[] = [
  { value: "english", label: "English" },
  { value: "emotive", label: "Characters with emotions" },
  { value: "chinese", label: "Chinese voices" },
  { value: "roles", label: "Shows and cartoons" },
];

const kindOf = (id: string): Kind =>
  /^(US|UK)_/.test(id) ? "english" : split(id) ? "emotive" : id.includes("_") ? "roles" : "chinese";

const englishName = (id: string) => {
  const [accent, name] = id.split("_");
  return `${name} (${accent})`;
};

/** Pick a kind, search, pick a voice; for a character with emotions, then pick the emotion. */
const VoiceBrowser = ({ run }: { run: Run }) => {
  useClaim("voice_id");
  const ids = run.option("voice_id")?.values ?? [];
  const picked = typeof run.values.voice_id === "string" ? run.values.voice_id : "";
  const [kind, setKind] = React.useState<Kind>(picked ? kindOf(picked) : "english");
  const [filter, setFilter] = React.useState("");
  if (ids.length === 0) return null;

  const q = filter.trim().toLowerCase();
  const characters = new Map<string, string[]>();
  for (const id of ids) {
    const s = split(id);
    if (s) characters.set(s.character, [...(characters.get(s.character) ?? []), s.emotion]);
  }
  const current = picked ? split(picked) : null;

  // A search looks through every voice, not only the open kind.
  const names =
    kind === "emotive" && !q
      ? [...characters.keys()].map((c) => ({ value: c, label: c }))
      : [
          ...(q || kind === "emotive" ? [...characters.keys()].map((c) => ({ value: c, label: c })) : []),
          ...ids
            .filter((id) => !split(id) && (q || kindOf(id) === kind))
            .map((id) => ({ value: id, label: kindOf(id) === "english" ? englishName(id) : id })),
        ];
  const shown = q ? names.filter((n) => `${n.value} ${n.label}`.toLowerCase().includes(q)) : names;

  const choose = (name: string) => {
    const emotions = characters.get(name);
    if (!emotions) return run.setValue("voice_id", name);
    const keep = current && emotions.includes(current.emotion) ? current.emotion : undefined;
    run.setValue("voice_id", `${name}_${keep ?? (emotions.includes("中性") ? "中性" : emotions[0])}`);
  };

  return (
    <Panel
      title="Voice"
      description={picked ? `Speaking as ${picked}.` : "Nothing picked: the model chooses its default voice."}
      actions={
        picked ? (
          <button type="button" className="text-xs underline" onClick={() => run.setValue("voice_id", undefined)}>
            Clear
          </button>
        ) : undefined
      }
    >
      <Chips
        items={KINDS}
        active={q ? undefined : kind}
        onPick={(k) => {
          setKind(k as Kind);
          setFilter("");
        }}
      />
      <Input
        aria-label="Search voices"
        placeholder={`Search all ${ids.length} voices`}
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
      />
      <div className="max-h-56 overflow-y-auto">
        {shown.length > 0 ? (
          <Chips items={shown} active={current?.character ?? picked} onPick={choose} />
        ) : (
          <span className="text-sm text-muted-foreground">No voice matches.</span>
        )}
      </div>
      {current && characters.has(current.character) && (
        <div className="flex flex-col gap-1.5 border-t pt-3">
          <span className="text-xs font-medium text-muted-foreground">How {current.character} feels</span>
          <Chips
            items={characters.get(current.character)!.map((e) => ({ value: e, label: `${EMOTIONS[e]} ${e}` }))}
            active={current.emotion}
            onPick={(e) => run.setValue("voice_id", `${current.character}_${e}`)}
          />
        </div>
      )}
    </Panel>
  );
};

// ---- cards ----

const EXAMPLES = [
  { label: "English", text: "Please leave the lamp beside the window, and I will be home before it gets dark." },
  { label: "Chinese", text: "请把台灯留在窗边，我会在天黑之前回到家里。" },
  { label: "News", text: "Good evening. Here are the main stories we are following tonight." },
];

const Words = ({ run }: { run: Run }) => (
  <>
    <TextPanel run={run} description="English or Chinese." rows={6} examples={EXAMPLES} />
    <LengthNote run={run} />
  </>
);

/** The Thinker's options do nothing for speech from text, so they stay off the page. */
const Controls = ({ run }: { run: Run }) => {
  useClaim("system_prompt", "prompt", "enable_thinking", "max_tokens");
  const mode = run.option("text_chunk_mode");
  return (
    <>
      <SamplingPanel
        run={run}
        title="Delivery"
        temperature={{ min: 0, max: 2, hint: "0 still varies with the seed." }}
      >
        <LanguagePicker run={run} />
        <OptionSlider run={run} name="guidance_scale" label="Guidance" min={0} max={5} step={0.1} />
        <OptionSlider run={run} name="sigma" label="Noise (sigma)" min={0} max={1} />
      </SamplingPanel>
      <Panel
        title="Long text"
        description="The text is spoken in pieces. Long clones can drop words: try a smaller piece if they do."
      >
        <OptionSlider run={run} name="text_chunk_size" label="Piece size (characters)" min={20} max={400} step={10} />
        <OptionSelect
          run={run}
          name="text_chunk_mode"
          label="Where to cut"
          choices={mode?.values?.map((v) => ({ value: v, label: v.replace(/_/g, " ") }))}
        />
        <OptionSlider run={run} name="max_audio_tokens" label="Audio limit per piece" min={100} max={4000} step={50} />
        <OptionToggle run={run} name="raw_text" label="Do not split the text" />
        <OptionToggle run={run} name="trim_silence" label="Trim trailing silence" />
      </Panel>
    </>
  );
};

// ---- views ----

const Named = ({ run }: { run: Run }) => {
  const { reference, setReference } = run;
  // A clip chosen on the Clone tab would replace the named voice without saying so.
  React.useEffect(() => {
    if (reference) setReference(null);
  }, [reference, setReference]);
  return (
    <Studio
      left={
        <>
          <Words run={run} />
          <VoiceBrowser run={run} />
        </>
      }
      right={
        <>
          <GenerateBar run={run} />
          <OutputPanel run={run} />
          <Controls run={run} />
          <MoreOptions run={run} />
        </>
      }
      below={<Takes run={run} />}
    />
  );
};

/** A named voice plays no part here, but the option still needs its claim. */
const NoVoiceList = () => {
  useClaim("voice_id");
  return null;
};

const Clone = ({ run }: { run: Run }) => (
  <Studio
    left={
      <>
        <NoVoiceList />
        <ReferencePanel
          run={run}
          hint="Clean speech, best in the language you want spoken. With its words written out the model also continues its delivery. The clip is not saved."
        />
        <Words run={run} />
      </>
    }
    right={
      <>
        <GenerateBar
          run={run.reference ? run : { ...run, blockers: [...run.blockers, "choose a reference voice"] }}
          label="Clone and speak"
        />
        <OutputPanel run={run} />
        <Controls run={run} />
        <MoreOptions run={run} />
      </>
    }
    below={<Takes run={run} />}
  />
);

const Transcribe = ({ run }: { run: Run }) => (
  <TranscribeStudio
    run={run}
    more={false}
    note="Plain text and the detected language. No word times, subtitles or speaker names."
    settings={
      <>
        <Panel title="Output" description="Chinese or English, detected by the model.">
          <OptionSlider run={run} name="max_tokens" label="Longest answer (tokens)" min={64} max={4096} step={64} />
        </Panel>
        <details className="rounded-lg border bg-card p-4 text-sm">
          <summary className="cursor-pointer font-medium">Instructions to the model</summary>
          <div className="mt-3 flex flex-col gap-4">
            <OptionText
              run={run}
              name="prompt"
              label="Instruction"
              rows={2}
              hint="Empty uses the model's own transcription instruction. Anything else replaces it."
            />
            <OptionText run={run} name="system_prompt" label="System instruction" rows={2} />
            <OptionToggle run={run} name="enable_thinking" label="Detailed thinking" />
          </div>
        </details>
      </>
    }
    extra={
      <About
        points={[
          "A 19 GB download, shared with the speech views.",
          "A long recording may be cut off at the token limit, which is 256 unless you raise it.",
          "Upstream status: experimental. It has not been run in this app yet.",
        ]}
      />
    }
  />
);

const ui: FamilyUi = {
  title: "Ming 3.0 Audio",
  tagline: "English and Chinese speech with hundreds of named voices, many with emotions, or a voice cloned from a clip.",
  group: "expressive",
  sample: EXAMPLES[0].text,
  views: [
    {
      id: "voices",
      label: "Named voices",
      hint: "Speech from text. Transcription has its own tab; speech-to-speech is not offered.",
      View: Named,
    },
    { id: "clone", label: "Clone a voice", View: Clone },
    { id: "transcribe", label: "Transcribe", kind: "transcribe", View: Transcribe },
  ],
};

export default ui;
