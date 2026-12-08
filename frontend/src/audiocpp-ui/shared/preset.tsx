// Parts shared by the studios of the models with built-in voices.
import React from "react";
import { Link } from "react-router-dom";
import { OptionSelect, OptionSlider, Panel, useClaim } from "../kit";
import type { Run } from "../useRun";

/** Keeps options that mean nothing for this page (another task's, say) out of MoreOptions. */
export const Hide = ({ names }: { names: string[] }) => {
  useClaim(...names);
  return null;
};

const CHUNK_MODES: Record<string, string> = {
  default: "Sentences",
  tag_aware: "Keep tags whole",
  japanese: "Japanese punctuation",
  endline: "One chunk per line",
  word_budget: "Word budget",
};

/** How long text is split: text_chunk_mode and text_chunk_size. Nothing for a model with neither. */
export const LongText = ({ run, maxChunk = 1000 }: { run: Run; maxChunk?: number }) => {
  const mode = run.option("text_chunk_mode");
  const size = run.option("text_chunk_size");
  if (!mode && !size) return null;
  const choices = mode?.values?.map((v) => ({ value: v, label: CHUNK_MODES[v] ?? v }));
  return (
    <Panel title="Long text" description="Long input is split into chunks and the audio is joined.">
      {choices && choices.length > 1 ? (
        <OptionSelect run={run} name="text_chunk_mode" label="Split by" choices={choices} />
      ) : (
        <Hide names={["text_chunk_mode"]} />
      )}
      <OptionSlider run={run} name="text_chunk_size" label="Characters per chunk" min={50} max={maxChunk} step={10} />
    </Panel>
  );
};

/** For a model that has exactly one voice, so the page says so instead of showing an empty picker. */
export const OneVoice = ({ name, children }: { name: string; children?: React.ReactNode }) => (
  <Panel title="Voice" description="This model has one fixed voice.">
    <div className="flex items-center gap-2">
      <span className="rounded-full border border-primary bg-primary px-2.5 py-1 text-xs text-primary-foreground">
        {name}
      </span>
      {children && <span className="text-xs text-muted-foreground">{children}</span>}
    </div>
  </Panel>
);

/** A short note: how to write the text for this model, or what the page cannot offer. */
export const Note = ({ children }: { children: React.ReactNode }) => (
  <p className="rounded-md border bg-muted/40 p-3 text-xs text-muted-foreground">{children}</p>
);

/**
 * For the models that turn text into phonemes with eSpeak-ng. The app only fetches eSpeak-ng with the Kokoro 82M
 * model, and the server finds it for every model once that one is installed.
 */
export const EspeakNote = ({ run }: { run: Run }) =>
  run.status.models.some((m) => m.family === "kokoro_tts" && m.installed) ? null : (
    <p className="rounded-md border border-amber-300 p-3 text-xs text-amber-700">
      This model needs eSpeak-ng to read text. The app downloads it together with{" "}
      <Link className="underline" to="/audiocpp-ui/kokoro_tts">
        Kokoro 82M
      </Link>
      ; without it, generation is likely to fail (not checked).
    </p>
  );

/** "british_english_female" -> { base: "British English", gender: "♀" }. Ids with no gender keep an empty one. */
export const splitVoice = (id: string) => {
  const m = /^(.*?)_?(female|male)$/i.exec(id);
  const raw = m ? m[1] : id;
  const base = raw.replace(/_+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()).trim();
  const gender = !m ? "" : m[2].toLowerCase() === "female" ? "♀" : "♂";
  return { base, gender };
};
