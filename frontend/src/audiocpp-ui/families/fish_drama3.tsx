// Fish Audio Drama 3: tagged scenes for up to 16 speakers, with event tags such as [laughs] and [sighs].
import React from "react";
import {
  GenerateBar,
  MoreOptions,
  OptionSelect,
  OptionSlider,
  OptionToggle,
  OutputPanel,
  Panel,
  ReferencePanel,
  selectClass,
  Studio,
  Takes,
  TextPanel,
  useClaim,
} from "../kit";
import { DialogueEditor, FISH_TAGS, LengthNote, SamplingPanel } from "../shared/expressive";
import { useStored, type Run } from "../useRun";
import type { FamilyUi } from "../types";
import { Label } from "../../components/ui/label";

/** The event tags upstream's page names. */
const EVENTS = [" [laughs]", " [sighs]"];

const MAX_SPEAKERS = 16;

const SCENES = [
  {
    label: "Two voices",
    text: "<|speaker:0|> You kept the letter all this time?\n<|speaker:1|> [sighs] I could never bring myself to throw it away.",
  },
  {
    label: "Good news",
    text: "<|speaker:0|> We got it. We actually got it!\n<|speaker:1|> [laughs] I told you they would say yes.\n<|speaker:0|> Say that again, slowly.",
  },
  {
    label: "Three at the table",
    text: "<|speaker:0|> Who moved the map?\n<|speaker:1|> Not me. I only borrowed the compass.\n<|speaker:2|> [laughs] Look under your plate.",
  },
];

/** Options the page cannot offer: they want files on the server, or return no speech. */
const NOT_ON_PAGE = ["references", "multi_reference_cond", "encode_reference_only"];

const CloneCard = ({ run }: { run: Run }) => (
  <>
    <ReferencePanel
      run={run}
      hint="Optional: one clip of 6 to 30 seconds, with what it says. Without it the model invents the voices. The clip is not saved."
    />
    {run.reference && !run.refText.trim() && (
      <p className="text-xs text-amber-600">Write what the clip says: upstream clones from the clip and its words.</p>
    )}
  </>
);

const Settings = ({ run }: { run: Run }) => (
  <>
    <SamplingPanel run={run} temperature={{ min: 0, max: 2 }} topK={{ min: 1, max: 4097, hint: "4097 means no cap." }} />
    <Panel title="Long text" description="A long script is made in chunks; each one hears the first and the previous.">
      <OptionSlider run={run} name="text_chunk_size" label="Chunk size (characters)" min={32} max={512} step={8} />
      <OptionSelect
        run={run}
        name="text_chunk_mode"
        label="Where to cut"
        choices={[
          { value: "tag_aware", label: "Keep tags with their text" },
          { value: "default", label: "Default" },
          { value: "japanese", label: "Japanese" },
          { value: "endline", label: "One chunk per line" },
        ]}
      />
      <OptionSlider
        run={run}
        name="max_tokens"
        label="Length ceiling per chunk (frames)"
        hint="About 21.5 frames a second."
        min={1}
        max={4096}
        step={1}
      />
      <OptionToggle run={run} name="skip_empty_chunks" label="Skip chunks that come out silent" />
    </Panel>
  </>
);

const Result = ({ run }: { run: Run }) => (
  <>
    <MoreOptions run={run} />
    <GenerateBar run={run} />
    <OutputPanel run={run} />
  </>
);

const Scene = ({ run }: { run: Run }) => {
  useClaim(...NOT_ON_PAGE);
  const [cast, setCast] = useStored("audiocpp-ui:fish_drama3:cast", 2);
  return (
    <Studio
      left={
        <>
          <Panel>
            <div className="flex items-center gap-3">
              <Label htmlFor="drama3-cast" className="shrink-0">
                Speakers in the scene
              </Label>
              <select
                id="drama3-cast"
                className={`${selectClass} w-24`}
                value={cast}
                onChange={(e) => setCast(Number(e.target.value))}
              >
                {Array.from({ length: MAX_SPEAKERS - 1 }, (_, i) => i + 2).map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </div>
          </Panel>
          <DialogueEditor
            run={run}
            format={FISH_TAGS}
            speakers={cast}
            title="Scene"
            description="One row per turn. The event buttons add to the turn you are in."
            tags={EVENTS}
            examples={SCENES}
          />
          <LengthNote run={run} />
          <CloneCard run={run} />
        </>
      }
      right={
        <>
          <Result run={run} />
          <Settings run={run} />
        </>
      }
      below={<Takes run={run} />}
    />
  );
};

const Speak = ({ run }: { run: Run }) => {
  useClaim(...NOT_ON_PAGE);
  return (
    <Studio
      left={
        <>
          <TextPanel run={run} description="Narration or one voice. Events go where you want them to happen." rows={8} tags={EVENTS} />
          <LengthNote run={run} />
          <CloneCard run={run} />
        </>
      }
      right={
        <>
          <Result run={run} />
          <Settings run={run} />
        </>
      }
      below={<Takes run={run} />}
    />
  );
};

const ui: FamilyUi = {
  title: "Fish Audio Drama 3",
  tagline:
    "Acted scenes for several speakers, with laughs and sighs in the script. Experimental and very large; some emotional prompts run long or drop lines.",
  group: "expressive",
  sample: SCENES[0].text,
  views: [
    { id: "scene", label: "Scene", hint: "The model picks each speaker's voice unless you give a reference clip.", View: Scene },
    { id: "speak", label: "Single voice", View: Speak },
  ],
};

export default ui;
