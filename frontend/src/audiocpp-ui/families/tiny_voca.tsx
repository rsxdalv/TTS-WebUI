// tiny-voca: two voices, pitch controls, and CMUdict pronunciations written into the text as {HH AH0 L OW1}.
import React from "react";
import {
  Chips,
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
  VoicePicker,
} from "../kit";
import { Button } from "../../components/ui/button";
import { Hide, LongText, Note } from "../shared/preset";
import type { Run } from "../useRun";
import type { FamilyUi } from "../types";

const describe = (id: string) => ({ label: id === "F2" ? "F2 ♀ female" : id === "M2" ? "M2 ♂ male" : id });

const Voices = ({ run }: { run: Run }) => <VoicePicker run={run} describe={describe} />;

const Speak = ({ run }: { run: Run }) => (
  <Studio
    left={
      <>
        <TextPanel
          run={run}
          description="English only. Numbers, dates, money and units are read out by rule."
          rows={7}
          examples={[
            { label: "Numbers", text: "The meeting moved to March 3rd at 4:45 pm, and the room costs $120 for 2 hours." },
            { label: "Question", text: "Did you really walk all the way home in that weather?" },
            { label: "Pronunciation", text: "He said {HH AH0 L OW1} to everyone in the room." },
          ]}
        />
        <Voices run={run} />
        <Note>The model speaks one sentence at a time; text with no closing mark gets a full stop.</Note>
      </>
    }
    right={
      <>
        <Panel title="Speed and pitch">
          <Presets
            run={run}
            presets={[
              { label: "Natural", values: { speed: undefined, semitone_shift: undefined, pitch_range: undefined } },
              { label: "Deeper", values: { speed: undefined, semitone_shift: "-3", pitch_range: undefined } },
              { label: "Higher", values: { speed: undefined, semitone_shift: "3", pitch_range: undefined } },
              { label: "Lively", values: { speed: undefined, semitone_shift: undefined, pitch_range: "1.5" } },
              { label: "Flat", values: { speed: undefined, semitone_shift: undefined, pitch_range: "0.3" } },
            ]}
          />
          <OptionSlider run={run} name="speed" label="Speed" min={0.25} max={4} />
          <OptionSlider run={run} name="semitone_shift" label="Pitch (semitones)" min={-12} max={12} step={1} />
          <OptionSlider
            run={run}
            name="pitch_shift"
            label="Fine pitch"
            hint="Added to the semitones: 0.058 is one semitone."
            min={-1.4}
            max={1.4}
            step={0.01}
          />
          <OptionSlider
            run={run}
            name="pitch_range"
            label="Pitch movement"
            hint="1 is as predicted; higher is livelier, 0 is monotone."
            min={0}
            max={3}
          />
          <SeedField run={run} />
        </Panel>
        <LongText run={run} />
        <Hide names={["language"]} />
        <MoreOptions run={run} />
        <GenerateBar run={run} />
        <OutputPanel run={run} />
      </>
    }
    below={<Takes run={run} />}
  />
);

/** The CMUdict (ARPAbet) phonemes. A vowel carries a stress digit; a consonant has none. */
const VOWELS: [string, string][] = [
  ["AA", "odd"],
  ["AE", "at"],
  ["AH", "hut"],
  ["AO", "ought"],
  ["AW", "cow"],
  ["AY", "hide"],
  ["EH", "ed"],
  ["ER", "hurt"],
  ["EY", "ate"],
  ["IH", "it"],
  ["IY", "eat"],
  ["OW", "oat"],
  ["OY", "toy"],
  ["UH", "hood"],
  ["UW", "two"],
];

const CONSONANTS: [string, string][] = [
  ["B", "be"],
  ["CH", "cheese"],
  ["D", "dee"],
  ["DH", "thee"],
  ["F", "fee"],
  ["G", "green"],
  ["HH", "he"],
  ["JH", "gee"],
  ["K", "key"],
  ["L", "lee"],
  ["M", "me"],
  ["N", "knee"],
  ["NG", "ping"],
  ["P", "pee"],
  ["R", "read"],
  ["S", "sea"],
  ["SH", "she"],
  ["T", "tea"],
  ["TH", "theta"],
  ["V", "vee"],
  ["W", "we"],
  ["Y", "yield"],
  ["Z", "zee"],
  ["ZH", "seizure"],
];

const PhonemeBuilder = ({ run }: { run: Run }) => {
  const [sounds, setSounds] = React.useState<string[]>([]);
  const [stress, setStress] = React.useState("1");
  const word = `{${sounds.join(" ")}}`;
  const insert = () => {
    const before = run.text.replace(/\s+$/, "");
    run.setText(before ? `${before} ${word}` : word);
    setSounds([]);
  };
  return (
    <Panel title="Spell a pronunciation" description="Click sounds to build a word, then add it to the end of the text.">
      <div className="flex flex-col gap-1.5">
        <span className="text-xs font-medium text-muted-foreground">Vowel stress</span>
        <Chips
          items={[
            { label: "Primary (1)", value: "1" },
            { label: "Secondary (2)", value: "2" },
            { label: "None (0)", value: "0" },
          ]}
          active={stress}
          onPick={setStress}
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <span className="text-xs font-medium text-muted-foreground">Vowels</span>
        <Chips
          items={VOWELS.map(([p, like]) => ({ label: p, value: p, title: `as in "${like}"` }))}
          onPick={(p) => setSounds((s) => [...s, p + stress])}
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <span className="text-xs font-medium text-muted-foreground">Consonants</span>
        <Chips
          items={CONSONANTS.map(([p, like]) => ({ label: p, value: p, title: `as in "${like}"` }))}
          onPick={(p) => setSounds((s) => [...s, p])}
        />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <code className="min-w-0 flex-1 break-all rounded-md border bg-muted/40 px-3 py-2 text-sm">{word}</code>
        <Button variant="ghost" size="sm" disabled={sounds.length === 0} onClick={() => setSounds((s) => s.slice(0, -1))}>
          Undo
        </Button>
        <Button variant="secondary" size="sm" disabled={sounds.length === 0} onClick={insert}>
          Add to text
        </Button>
      </div>
    </Panel>
  );
};

const Pronounce = ({ run }: { run: Run }) => (
  <Studio
    left={
      <>
        <TextPanel run={run} rows={5} tags={["{HH AH0 L OW1}", "{T AH0 M EY1 T OW2}", "{T AH0 M AA1 T OW2}"]} />
        <PhonemeBuilder run={run} />
      </>
    }
    right={
      <>
        <Voices run={run} />
        <GenerateBar run={run} />
        <OutputPanel run={run} />
      </>
    }
    below={<Takes run={run} />}
  />
);

const ui: FamilyUi = {
  title: "tiny-voca",
  tagline: "A 4.5M-parameter English voice pair with pitch control and spelled-out pronunciations.",
  group: "preset",
  sample: "Hello there. This is a very small model, and it can still read numbers like 42 without help.",
  views: [
    { id: "speak", label: "Speak", View: Speak },
    {
      id: "pronounce",
      label: "Pronunciation",
      hint: "Force how a word sounds with CMUdict notation in curly braces.",
      View: Pronounce,
    },
  ],
};

export default ui;
