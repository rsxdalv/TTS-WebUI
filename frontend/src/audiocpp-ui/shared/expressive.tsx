/**
 * Parts the expressive, dialogue and long-form studios share: a speaker-by-speaker script editor for the models that
 * read tagged scripts, and the sampling and long-text cards most of them have.
 */
import React from "react";
import { PlusIcon, Trash2Icon } from "lucide-react";
import { Button } from "../../components/ui/button";
import { Textarea } from "../../components/ui/textarea";
import { cn } from "../../lib/utils";
import { Chips, OptionSelect, OptionSlider, Panel, SeedField } from "../kit";
import type { Run } from "../useRun";

// ---- tagged scripts ----

/** How a model marks who speaks. Use only the format its docs describe. */
export type ScriptFormat = {
  tag: (speaker: number) => string;
  /** Global; group 1 is the speaker number. */
  pattern: RegExp;
  /** The number of the first speaker. */
  first: number;
};

/** "[S1] Hello [S2] Hi" (MOSS-TTSD, Echo-TTS). */
export const S_TAGS: ScriptFormat = { tag: (n) => `[S${n}]`, pattern: /\[S(\d+)\]/g, first: 1 };
/** "Speaker 1: Hello" on its own line (VibeVoice). */
export const SPEAKER_LINES: ScriptFormat = { tag: (n) => `Speaker ${n}:`, pattern: /^Speaker (\d+):/gm, first: 1 };
/** "<|speaker:0|>Hello" (Fish Audio). */
export const FISH_TAGS: ScriptFormat = { tag: (n) => `<|speaker:${n}|>`, pattern: /<\|speaker:(\d+)\|>/g, first: 0 };

export type ScriptLine = { speaker: number; text: string };

export const parseScript = (script: string, f: ScriptFormat): ScriptLine[] => {
  const marks = [...script.matchAll(f.pattern)];
  if (marks.length === 0) return [{ speaker: f.first, text: script }];
  const lines: ScriptLine[] = [];
  const lead = script.slice(0, marks[0].index).trim();
  if (lead) lines.push({ speaker: f.first, text: lead });
  marks.forEach((m, i) => {
    const part = script.slice(m.index! + m[0].length, marks[i + 1]?.index ?? script.length);
    lines.push({ speaker: Number(m[1]), text: part.replace(/^ /, "").replace(/\n$/, "") });
  });
  return lines;
};

export const writeScript = (lines: ScriptLine[], f: ScriptFormat): string =>
  lines.map((l) => `${f.tag(l.speaker)} ${l.text}`).join("\n");

const TONES = [
  "border-l-sky-500",
  "border-l-amber-500",
  "border-l-emerald-500",
  "border-l-fuchsia-500",
  "border-l-rose-500",
  "border-l-indigo-500",
];

/**
 * The script as one row per turn. run.text stays the single source: what is sent is the tagged script, which
 * "As text" shows and edits directly.
 */
export const DialogueEditor = ({
  run,
  format,
  speakers = 2,
  title = "Dialogue",
  description,
  examples,
  tags,
}: {
  run: Run;
  format: ScriptFormat;
  /** How many speakers the model handles. */
  speakers?: number;
  title?: string;
  description?: string;
  /** Whole scripts, already in the model's format. */
  examples?: { label: string; text: string }[];
  /** Inline tags the model understands; they go to the end of the focused turn. */
  tags?: string[];
}) => {
  const [raw, setRaw] = React.useState(false);
  const [focus, setFocus] = React.useState(0);
  const lines = parseScript(run.text, format);
  const ids = Array.from({ length: speakers }, (_, i) => format.first + i);
  const write = (next: ScriptLine[]) => run.setText(next.length ? writeScript(next, format) : "");
  const change = (i: number, p: Partial<ScriptLine>) => write(lines.map((l, j) => (j === i ? { ...l, ...p } : l)));
  const nameOf = (n: number) => `Speaker ${n - format.first + 1}`;
  return (
    <Panel
      title={title}
      description={description}
      actions={
        <Button variant="ghost" size="sm" onClick={() => setRaw((r) => !r)}>
          {raw ? "As turns" : "As text"}
        </Button>
      }
    >
      {raw ? (
        <Textarea
          aria-label="Script"
          rows={12}
          className="font-mono text-sm"
          value={run.text}
          onChange={(e) => run.setText(e.target.value)}
        />
      ) : (
        <>
          <div className="flex max-h-[28rem] flex-col gap-2 overflow-y-auto">
            {lines.map((l, i) => (
              <div
                key={i}
                className={cn(
                  "flex flex-col gap-1 rounded-md border border-l-4 p-2",
                  TONES[(l.speaker - format.first) % TONES.length]
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <select
                    aria-label={`Speaker of turn ${i + 1}`}
                    className="rounded-md border border-input bg-background px-2 py-1 text-xs font-medium"
                    value={l.speaker}
                    onChange={(e) => change(i, { speaker: Number(e.target.value) })}
                  >
                    {[...new Set([...ids, l.speaker])].map((n) => (
                      <option key={n} value={n}>
                        {nameOf(n)}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    aria-label={`Remove turn ${i + 1}`}
                    onClick={() => write(lines.filter((_, j) => j !== i))}
                  >
                    <Trash2Icon className="h-4 w-4 text-muted-foreground" />
                  </button>
                </div>
                <Textarea
                  aria-label={`Turn ${i + 1}`}
                  rows={2}
                  placeholder="What they say"
                  value={l.text}
                  onFocus={() => setFocus(i)}
                  onChange={(e) => change(i, { text: e.target.value.replace(/\r?\n/g, " ") })}
                />
              </div>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            {ids.map((n) => (
              <Button key={n} variant="outline" size="sm" onClick={() => write([...lines, { speaker: n, text: "" }])}>
                <PlusIcon className="mr-1 h-3.5 w-3.5" />
                {nameOf(n)}
              </Button>
            ))}
          </div>
        </>
      )}
      {tags && tags.length > 0 && (
        <Chips
          items={tags.map((t) => ({ label: t, value: t }))}
          onPick={(t) => {
            if (raw) return run.setText(run.text + t);
            const i = Math.min(focus, lines.length - 1);
            if (i >= 0) change(i, { text: lines[i].text + t });
          }}
        />
      )}
      {examples && examples.length > 0 && (
        <div className="flex flex-col gap-1">
          <span className="text-xs text-muted-foreground">Examples</span>
          <Chips
            items={examples.map((e) => ({ label: e.label, value: e.text, title: e.text }))}
            onPick={run.setText}
            active={run.text}
          />
        </div>
      )}
    </Panel>
  );
};

// ---- length ----

/** A rough spoken length of a text: tags do not count; about 14 Latin letters or 4.5 CJK characters a second. */
export const speechSeconds = (text: string): number => {
  const said = text.replace(/\[[^\]]*\]|<\|[^>]*\|>|<[^>]*>|^Speaker \d+:/gm, "");
  const cjk = (said.match(/[぀-ヿ㐀-鿿가-힯]/g) ?? []).length;
  return cjk / 4.5 + (said.length - cjk) / 14;
};

const clock = (s: number) => (s < 60 ? `${Math.round(s)} s` : `${Math.floor(s / 60)} min ${Math.round(s % 60)} s`);

/** "About 25 s of speech", with a warning past a model's window. */
export const LengthNote = ({ run, maxSeconds, warning }: { run: Run; maxSeconds?: number; warning?: string }) => {
  const s = speechSeconds(run.text);
  const over = maxSeconds !== undefined && s > maxSeconds;
  return (
    <span className={cn("text-xs", over ? "text-amber-600" : "text-muted-foreground")}>
      About {clock(s)} of speech (a rough guess).
      {over && ` ${warning ?? `This model makes at most ${clock(maxSeconds)} at a time.`}`}
    </span>
  );
};

// ---- cards ----

type Range = { min?: number; max?: number; step?: number; label?: string; hint?: string };

/** Temperature, top-p, top-k, repetition penalty and seed: the ones the model has. */
export const SamplingPanel = ({
  run,
  title = "Sampling",
  temperature,
  topP,
  topK,
  repetition,
  children,
}: {
  run: Run;
  title?: string;
  temperature?: Range;
  topP?: Range;
  topK?: Range;
  repetition?: Range;
  children?: React.ReactNode;
}) => {
  const names = ["temperature", "top_p", "top_k", "repetition_penalty", "seed"];
  if (!children && !names.some((n) => run.option(n))) return null;
  return (
    <Panel title={title}>
      <OptionSlider run={run} name="temperature" label="Temperature" min={0.05} max={2.5} {...temperature} />
      <OptionSlider run={run} name="top_p" label="Top-p" min={0} max={1} {...topP} />
      <OptionSlider run={run} name="top_k" label="Top-k" min={1} max={200} step={1} {...topK} />
      <OptionSlider run={run} name="repetition_penalty" label="Repetition penalty" min={0.8} max={2} {...repetition} />
      {children}
      <SeedField run={run} />
    </Panel>
  );
};

const CHUNK_MODES: Record<string, string> = {
  default: "Default",
  word_budget: "By word budget",
  tag_aware: "Keep tags with their text",
  japanese: "Japanese",
  endline: "One chunk per line",
};

/** How a long text is cut into pieces, and the length ceiling: the ones the model has. */
export const LongFormPanel = ({
  run,
  title = "Long text",
  description = "How a long text is cut into pieces.",
  children,
}: {
  run: Run;
  title?: string;
  description?: string;
  children?: React.ReactNode;
}) => {
  const names = ["text_chunk_size", "text_chunk_mode", "max_tokens"];
  if (!children && !names.some((n) => run.option(n))) return null;
  const mode = run.option("text_chunk_mode");
  const modes = mode?.values?.length ? mode.values : Object.keys(CHUNK_MODES);
  return (
    <Panel title={title} description={description}>
      <OptionSlider run={run} name="text_chunk_size" label="Chunk size (characters)" min={50} max={2048} step={10} />
      <OptionSelect
        run={run}
        name="text_chunk_mode"
        label="Where to cut"
        choices={modes.map((m) => ({ value: m, label: CHUNK_MODES[m] ?? m }))}
      />
      <OptionSlider run={run} name="max_tokens" label="Max tokens" min={run.option("max_tokens")?.min ?? 0} max={8192} step={1} />
      {children}
    </Panel>
  );
};
