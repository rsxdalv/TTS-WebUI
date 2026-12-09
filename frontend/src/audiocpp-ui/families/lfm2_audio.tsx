// Liquid AI's LFM2.5-Audio: speaks and transcribes. It also answers speech with speech, which this app does not run.
import React from "react";
import {
  GenerateBar,
  MoreOptions,
  OptionAuto,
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
import { Hide, LongText, Note, splitVoice } from "../shared/preset";
import { About, Chunking, TranscribeStudio } from "../shared/stt";
import type { Run } from "../useRun";
import type { FamilyUi } from "../types";

/** The options of its transcription and speech-to-speech tasks, streaming, and the language the checkpoint fixes. */
const NOT_SPEECH = [
  "language",
  "audio_chunk_mode",
  "audio_chunk_duration_sec",
  "text_temperature",
  "text_top_k",
  "return_codes",
  "stream_frames_per_event",
];

const ACCENT: Record<string, string> = { us: "American", uk: "British" };

const describe = (id: string) => {
  const { gender } = splitVoice(id);
  const accent = ACCENT[id.split("_")[0]];
  if (!accent || !gender) return {};
  return { label: `${gender === "♀" ? "Female" : "Male"} ${gender}`, group: `${accent} English` };
};

const Speak = ({ run }: { run: Run }) => (
  <Studio
    left={
      <>
        <TextPanel
          run={run}
          description="English text to read aloud."
          rows={8}
          examples={[
            { label: "Announcement", text: "Good morning, everyone. The meeting has moved to half past ten, in the room on the second floor." },
            { label: "Story", text: "The lighthouse keeper climbed the stairs slowly, counting each step, while the storm rattled the windows below." },
            { label: "Assistant", text: "Sure, I can help with that. Your package left the warehouse yesterday and should arrive on Thursday." },
          ]}
        />
        <VoicePicker run={run} describe={describe} description="Four built-in English voices. There is no voice cloning." />
      </>
    }
    right={
      <>
        <Panel title="Delivery" description="How freely the audio is sampled.">
          <Presets
            run={run}
            presets={[
              { label: "Default", values: { temperature: undefined, top_k: undefined } },
              { label: "Lively", title: "Temperature 1.0", values: { temperature: "1", top_k: undefined } },
              { label: "Greedy", title: "Always the most likely sound", values: { temperature: "0", top_k: "1" } },
            ]}
          />
          <OptionSlider run={run} name="temperature" label="Temperature" min={0} max={1.5} hint="0.8 when left alone. 0 picks the most likely sound." />
          <OptionSlider run={run} name="top_k" label="Top K" min={0} max={256} hint="64 when left alone. 0 keeps every candidate." />
          <OptionSlider
            run={run}
            name="max_tokens"
            label="Longest chunk (audio frames)"
            min={64}
            max={1024}
            step={32}
            hint="One frame is 80 ms; 512 when left alone, about 40 seconds."
          />
          <SeedField run={run} />
        </Panel>
        <LongText run={run} maxChunk={600} />
        <Note>
          Each chunk of long text is its own take, so pitch and pace can shift at the joins. More characters per chunk means
          fewer joins; very long chunks can add or drop words.
        </Note>
        <Hide names={NOT_SPEECH} />
        <MoreOptions run={run} />
        <GenerateBar run={run} />
        <OutputPanel run={run} />
      </>
    }
    below={<Takes run={run} />}
  />
);

const Transcribe = ({ run }: { run: Run }) => (
  <TranscribeStudio
    run={run}
    more={false}
    note="Text only: no word times and no speaker labels."
    settings={
      <>
        <Panel title="Output" description="The checkpoint fixes the language: this one transcribes English.">
          <OptionAuto
            run={run}
            name="max_tokens"
            label="Longest transcript per piece (tokens)"
            hint="512 when left alone."
          />
        </Panel>
        <Chunking run={run} />
      </>
    }
    extra={
      <About
        points={[
          "The same install as the Speak tab: nothing more to download.",
          "A recording longer than 30 seconds is cut into pieces, each transcribed on its own.",
          "Smoke-tested only: one short English clip on a Linux CPU.",
        ]}
      />
    }
  />
);

const ui: FamilyUi = {
  title: "LFM2.5-Audio",
  tagline: "Liquid AI's compact speech model, with American and British English voices.",
  group: "preset",
  sample: "Hello! This is LFM two point five, speaking from your own computer.",
  views: [
    { id: "speak", label: "Speak", View: Speak },
    { id: "transcribe", label: "Transcribe", kind: "transcribe", View: Transcribe },
  ],
};

export default ui;
