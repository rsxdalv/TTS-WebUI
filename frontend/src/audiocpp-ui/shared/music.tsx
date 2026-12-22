/** Parts the music and sound studios share. */
import React from "react";
import { Input } from "../../components/ui/input";
import { Label } from "../../components/ui/label";
import { Slider } from "../../components/ui/slider";
import { Chips, Panel, useClaim } from "../kit";
import type { Run } from "../useRun";

/**
 * Sets an option the page prefers over the model's own default (a 120 second default is no use for a sound effect).
 * It applies whenever the option is unset, so it comes back after a reset.
 */
export const useDefault = (run: Run, name: string, value: string | boolean) => {
  const has = !!run.option(name);
  const current = run.values[name];
  const { setValue } = run;
  React.useEffect(() => {
    if (has && current === undefined) setValue(name, value);
  }, [has, current, name, value, setValue]);
};

/** Keeps options this app cannot use (they need audio it cannot send, or a second output) out of "More options". */
export const Hide = ({ names }: { names: string[] }) => {
  useClaim(...names);
  return null;
};

export const clock = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(Math.round(seconds % 60)).padStart(2, "0")}`;

/** The length of the clip: quick picks, a slider and a number. `auto` offers "let the model choose" with that value. */
export const DurationField = ({
  run,
  name = "duration_sec",
  label = "Length",
  min = 1,
  max,
  picks,
  auto,
  hint,
}: {
  run: Run;
  name?: string;
  label?: string;
  min?: number;
  max: number;
  picks: number[];
  auto?: string;
  hint?: string;
}) => {
  useClaim(name);
  if (!run.option(name)) return null;
  const raw = typeof run.values[name] === "string" ? (run.values[name] as string) : "";
  const isAuto = auto !== undefined && (raw === "" || raw === auto);
  const seconds = Number(raw);
  const set = (v: string) => run.setValue(name, v === "" ? undefined : v);
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <Label htmlFor={`studio-${name}`}>{label}</Label>
        <div className="flex items-center gap-2">
          <span className="text-xs text-muted-foreground">{isAuto ? "model chooses" : raw ? clock(seconds) : ""}</span>
          <Input
            id={`studio-${name}`}
            type="number"
            className="h-8 w-24 text-right"
            min={min}
            step="any"
            placeholder={auto !== undefined ? "auto" : ""}
            value={isAuto ? "" : raw}
            onChange={(e) => set(e.target.value)}
          />
        </div>
      </div>
      <Chips
        items={[
          ...(auto !== undefined ? [{ label: "Auto", value: auto }] : []),
          ...picks.map((p) => ({ label: p < 60 ? `${p} s` : clock(p), value: String(p) })),
        ]}
        active={isAuto ? auto : raw}
        onPick={set}
      />
      <Slider
        aria-label={label}
        min={min}
        max={max}
        step={1}
        value={[isAuto || !raw ? min : Math.min(max, seconds)]}
        onValueChange={([v]) => set(String(v))}
      />
      {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
    </div>
  );
};

const terms = (text: string) =>
  text
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean);

/**
 * Style words as toggles that add themselves to, or take themselves out of, a comma-separated prompt: the request's
 * text, or the option named by `option` for a model whose text is something else (YuE2: lyrics).
 */
export const StyleTags = ({
  run,
  groups,
  title = "Build the prompt",
  description = "Click words to add or remove them.",
  option,
}: {
  run: Run;
  groups: { label: string; items: string[] }[];
  title?: string;
  description?: string;
  option?: string;
}) => {
  const set = option === undefined ? undefined : run.values[option];
  const have = terms(option === undefined ? run.text : typeof set === "string" ? set : "");
  const has = (t: string) => have.some((h) => h.toLowerCase() === t.toLowerCase());
  const toggle = (t: string) => {
    const next = (has(t) ? have.filter((h) => h.toLowerCase() !== t.toLowerCase()) : [...have, t]).join(", ");
    if (option === undefined) run.setText(next);
    else run.setValue(option, next === "" ? undefined : next);
  };
  return (
    <Panel title={title} description={description}>
      {groups.map((g) => (
        <div key={g.label} className="flex flex-col gap-1">
          <span className="text-xs font-medium text-muted-foreground">{g.label}</span>
          <div className="flex flex-wrap gap-1.5">
            {g.items.map((t) => (
              <button
                key={t}
                type="button"
                aria-pressed={has(t)}
                onClick={() => toggle(t)}
                className={`rounded-full border px-2.5 py-1 text-xs transition-colors ${
                  has(t) ? "border-primary bg-primary text-primary-foreground" : "hover:bg-accent"
                }`}
              >
                {t}
              </button>
            ))}
          </div>
        </div>
      ))}
    </Panel>
  );
};

/** A board of ready prompts by category; a pick fills the prompt, and the length when it names one. */
export const PromptBoard = ({
  run,
  categories,
  title = "Ideas",
  description,
  durationOption = "duration_sec",
}: {
  run: Run;
  categories: { label: string; items: { label: string; prompt: string; seconds?: number }[] }[];
  title?: string;
  description?: string;
  durationOption?: string;
}) => (
  <Panel title={title} description={description}>
    <div className="grid gap-3 sm:grid-cols-2">
      {categories.map((c) => (
        <div key={c.label} className="flex flex-col gap-1">
          <span className="text-xs font-medium text-muted-foreground">{c.label}</span>
          {c.items.map((i) => (
            <button
              key={i.label}
              type="button"
              title={i.prompt}
              onClick={() => {
                run.setText(i.prompt);
                if (i.seconds !== undefined && run.option(durationOption)) run.setValue(durationOption, String(i.seconds));
              }}
              className={`rounded-md border px-3 py-2 text-left text-sm transition-colors hover:bg-accent ${
                run.text === i.prompt ? "border-primary bg-accent" : ""
              }`}
            >
              {i.label}
              {i.seconds !== undefined && <span className="ml-1 text-xs text-muted-foreground">{i.seconds} s</span>}
            </button>
          ))}
        </div>
      ))}
    </div>
  </Panel>
);

/** What the model can do upstream and this app cannot send yet, said plainly. */
export const NotHere = ({ items }: { items: string[] }) => (
  <details className="rounded-lg border bg-card p-4 text-sm">
    <summary className="cursor-pointer font-medium">What this page cannot do yet</summary>
    <ul className="mt-2 list-disc pl-5 text-muted-foreground">
      {items.map((i) => (
        <li key={i}>{i}</li>
      ))}
    </ul>
  </details>
);
