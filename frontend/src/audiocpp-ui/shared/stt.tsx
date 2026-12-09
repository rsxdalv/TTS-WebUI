/**
 * What the speech-to-text studios share: the layout and the settings many families have. Every control draws nothing
 * when the model has no such option.
 */
import React from "react";
import {
  GenerateBar,
  MoreOptions,
  OptionAuto,
  OptionSelect,
  OptionText,
  OptionToggle,
  Panel,
  SpeechPanel,
  Studio,
  TranscriptPanel,
  TranscriptTakes,
} from "../kit";
import type { Run } from "../useRun";

export const TranscribeStudio = ({
  run,
  inputTitle,
  inputHint,
  settings,
  note,
  extra,
  more = true,
}: {
  run: Run;
  inputTitle?: string;
  inputHint?: string;
  /** The family's own panels, between the recording and the button. */
  settings?: React.ReactNode;
  /** What this model gives and does not give, in the empty transcript box. */
  note?: string;
  /** Panels under the transcript: what the model is for, what to expect. */
  extra?: React.ReactNode;
  /** false for a speech model's transcribe view, whose other options are about speaking. */
  more?: boolean;
}) => (
  <Studio
    left={
      <>
        <SpeechPanel run={run} title={inputTitle} hint={inputHint} />
        {settings}
        {more && <MoreOptions run={run} />}
        <GenerateBar run={run} label="Transcribe" />
      </>
    }
    right={
      <>
        <TranscriptPanel run={run} note={note} />
        {extra}
      </>
    }
    below={<TranscriptTakes run={run} />}
  />
);

/** A few plain lines about the model, for the right column. */
export const About = ({ title = "About this model", points }: { title?: string; points: React.ReactNode[] }) => (
  <Panel title={title}>
    <ul className="flex list-disc flex-col gap-1 pl-4 text-sm text-muted-foreground">
      {points.map((p, i) => (
        <li key={i}>{p}</li>
      ))}
    </ul>
  </Panel>
);

/** The word-times switch, for the models that have it. */
export const Timestamps = ({ run, hint = "Adds the Timed and Words tabs and the srt and vtt downloads." }: { run: Run; hint?: string }) => (
  <OptionToggle run={run} name="return_timestamps" label="Word times" hint={hint} />
);

/** How a long recording is cut into pieces. */
export const Chunking = ({ run }: { run: Run }) => {
  if (!run.option("audio_chunk_mode") && !run.option("audio_chunk_duration_sec")) return null;
  return (
    <details className="rounded-lg border bg-card p-4 text-sm">
      <summary className="cursor-pointer font-medium">Long recordings</summary>
      <div className="mt-3 grid gap-4 sm:grid-cols-2">
        <OptionSelect run={run} name="audio_chunk_mode" label="Cut into pieces" />
        <OptionAuto run={run} name="audio_chunk_duration_sec" label="Seconds per piece" />
      </div>
    </details>
  );
};

/** Names and terms the model should expect. */
export const Hotwords = ({ run, hint }: { run: Run; hint?: string }) => (
  <>
    <OptionText run={run} name="hotwords" label="Names and terms" hint={hint} />
    <OptionAuto run={run} name="hotwords_score" label="How strongly to favour them" />
  </>
);
