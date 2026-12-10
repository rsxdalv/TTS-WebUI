// Magenta RealTime 3: plays along with a recording. The input is a track (optional), a style (words or an example clip,
// optional) and the part to play; the output is an instrumental accompaniment in 48 kHz stereo. With no track it makes
// music from the style alone ("masked" generation, which needs a length).
//
// What audio.cpp's model spec, its docs/models/magenta_realtime_3.md and the upstream model card say, on 2026-12-10:
//  - the track sets the length of the result, so `duration_sec` is for a run with no track only (the model refuses both);
//  - an example clip as the style wins over the words, and `use_mapper` applies to words only;
//  - it is trained on mostly instrumental music: no lyrics or speech.
// What this page does not do: the live, streaming use the model is made for (input chunk by chunk, output as it comes). The
// whole track goes in and the whole accompaniment comes back.
import React from "react";
import { errorText } from "../../functions/goData";
import { inputAudio, type InputAudio } from "../../functions/audioInput";
import {
  AudioDrop,
  GenerateBar,
  MoreOptions,
  OptionSelect,
  OptionSlider,
  OptionToggle,
  OutputPanel,
  Panel,
  SeedField,
  Studio,
  Takes,
  TextPanel,
} from "../kit";
import { DurationField, Hide, NotHere, PromptBoard, StyleTags } from "../shared/music";
import type { Run } from "../useRun";
import type { FamilyUi } from "../types";

const SAMPLE = "warm electric bass";

const ROLES = [
  { value: "bass", label: "Bass" },
  { value: "drums", label: "Drums" },
  { value: "other", label: "Chords and other instruments" },
  { value: "bass+drums", label: "Bass and drums" },
  { value: "bass+other", label: "Bass and other instruments" },
  { value: "drums+other", label: "Drums and other instruments" },
  { value: "bass+drums+other", label: "A full band" },
  { value: "masked", label: "Let the model decide" },
];

const TAGS = [
  { label: "Instruments", items: ["warm electric bass", "upright bass", "brushed drums", "acoustic guitar", "soft piano", "flute", "synth pads"] },
  { label: "Genre", items: ["disco funk", "jazz", "bossa nova", "lo-fi hip hop", "house", "ambient", "folk"] },
  { label: "Mood", items: ["mellow", "driving", "dreamy", "warm", "energetic"] },
];

const IDEAS = [
  {
    label: "Play along",
    items: [
      { label: "Funk bass line", prompt: "disco funk, slapped electric bass" },
      { label: "Brushed jazz drums", prompt: "jazz, brushed drums, light cymbals" },
      { label: "Soft pads", prompt: "ambient, warm synth pads" },
    ],
  },
  {
    label: "No track: music from the style",
    items: [
      { label: "Acoustic groove", prompt: "acoustic groove, brushed drums, upright bass", seconds: 20 },
      { label: "Electronic house", prompt: "electronic house, four on the floor, bright synths", seconds: 20 },
    ],
  },
];

/** The track to play along with, and what was made of it for the request (decoded, cut). */
const TrackPanel = ({ run }: { run: Run }) => {
  const [note, setNote] = React.useState("");
  const file = run.input;
  React.useEffect(() => {
    let live = true;
    setNote("");
    if (file)
      inputAudio(file)
        .then((a: InputAudio) => {
          if (!live) return;
          const length = a.seconds < 60 ? `${a.seconds.toFixed(1)} s` : `${Math.floor(a.seconds / 60)}:${String(Math.floor(a.seconds % 60)).padStart(2, "0")}`;
          setNote(
            `${length} of ${a.channels === 1 ? "mono" : "stereo"} audio at ${a.rate} Hz` +
              `${a.cut ? ", cut to fit a request (about 3 minutes)" : ""}${a.passthrough ? "" : ", decoded by the browser"}. The result is as long as this.`
          );
        })
        .catch((e) => live && setNote(errorText(e)));
    return () => {
      live = false;
    };
  }, [file]);
  return (
    <Panel
      title="Track to play along with"
      description="Optional. A recording, such as a rhythm part, a loop or a rough demo. Leave it empty to make music from the style alone."
    >
      <AudioDrop file={file} onFile={run.setInput} label="Drop a track or click to choose" />
      {note && <span className="text-xs text-muted-foreground">{note}</span>}
    </Panel>
  );
};

/** An example of the sound wanted, instead of words. */
const StyleClipPanel = ({ run }: { run: Run }) => (
  <Panel
    title="Style example"
    description="Optional. A short clip of music that sounds like what you want (the first 30 seconds are used). It takes the place of the words above. It is not saved."
  >
    <AudioDrop file={run.reference} onFile={run.setReference} label="Drop a style clip or click to choose" />
  </Panel>
);

const Accompany = ({ run }: { run: Run }) => {
  const hasTrack = !!run.input;
  const hasStyleClip = !!run.reference;
  return (
    <Studio
      left={
        <>
          <TrackPanel run={run} />
          <TextPanel
            run={run}
            title="Style in words"
            description={
              hasStyleClip
                ? "A style example is set, so these words are not used."
                : "Optional. Instruments, genre or mood, in English, for example “flute” or “disco funk”."
            }
            placeholder="Describe the sound of the accompaniment..."
            rows={3}
          />
          <StyleClipPanel run={run} />
          <StyleTags run={run} groups={TAGS} />
          <PromptBoard run={run} title="Ideas" categories={IDEAS} />
        </>
      }
      right={
        <>
          <Panel title="What to play" description="Which part of the band the model adds to your track.">
            <OptionSelect run={run} name="target_role" label="Part" choices={ROLES} />
            <OptionSlider
              run={run}
              name="role_guidance_scale"
              label="How strictly to keep to that part"
              min={-1}
              max={4}
              step={0.2}
            />
          </Panel>
          {hasTrack ? (
            <Hide names={["duration_sec"]} />
          ) : (
            <Panel title="Length" description="With no track the model has nothing to follow, so say how long the music should be.">
              <DurationField run={run} max={60} picks={[5, 10, 20, 30, 60]} />
            </Panel>
          )}
          <Panel title="Guidance and sampling">
            <OptionSlider run={run} name="guidance_scale" label="Style guidance" min={-1} max={4} step={0.2} />
            <OptionSlider
              run={run}
              name="audio_guidance_scale"
              label="Follow the track"
              hint={hasTrack ? "Higher stays closer to the track." : "Only used with a track."}
              min={0}
              max={2}
              step={0.1}
            />
            <OptionSlider run={run} name="temperature" label="Temperature" min={0} max={2} step={0.05} hint="0 always takes the likeliest choice." />
            <OptionSlider run={run} name="top_k" label="Top-k" min={0} max={1024} step={1} />
            <OptionToggle run={run} name="use_mapper" label="Map words to the audio space" hint="Only for a style in words." />
            <OptionSlider run={run} name="style_rvq_levels" label="Style detail" min={0} max={12} step={1} hint="How many levels of the style are kept. 12 keeps all." />
            <SeedField run={run} />
          </Panel>
          <MoreOptions run={run} />
          <NotHere
            items={[
              "Live use. The model is made to listen to a stream and answer as it plays; here the whole track is sent and the whole accompaniment comes back.",
              "Lyrics or speech: it was trained on mostly instrumental music.",
              "The result is 48 kHz stereo, whatever the track was.",
              "Speed: on a computer's processor it runs far slower than real time (about 18 times the track's length with 2 threads, using about 3.5 GB of RAM, measured on one machine); a GPU build of audio.cpp should be faster, which was not measured.",
            ]}
          />
          <GenerateBar run={run} label={hasTrack ? "Play along" : "Make music"} />
          <OutputPanel run={run} label="Accompaniment" />
        </>
      }
      below={<Takes run={run} />}
    />
  );
};

const ui: FamilyUi = {
  title: "Magenta RealTime 3",
  tagline:
    "Plays along with a recording: give it a track, a style and the part to play, and it adds an instrumental accompaniment. With no track it makes music from the style. From Google Magenta.",
  group: "music",
  sample: SAMPLE,
  views: [{ id: "accompany", label: "Accompany", View: Accompany }],
};

export default ui;
