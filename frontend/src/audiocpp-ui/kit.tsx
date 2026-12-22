/**
 * The parts of an audio.cpp studio, in the look of the Kokoro and Chatterbox pages: cards in two columns. Every
 * control of a request option takes the option's name and draws nothing when the model has no such option, so one
 * studio serves all variants of its family. MoreOptions draws whatever no other control claimed.
 */
import React from "react";
import { CopyIcon, DicesIcon, DownloadIcon, RotateCcwIcon, Settings2Icon, Trash2Icon, UploadIcon, XIcon } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../components/ui/card";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { Label } from "../components/ui/label";
import { Slider } from "../components/ui/slider";
import { Switch } from "../components/ui/switch";
import { Textarea } from "../components/ui/textarea";
import { AudioOutput, AudioPlayer } from "../components/AudioComponents";
import { mustFill, shownOptions, type ModelOption } from "../functions/audioCppModelOptions";
import { cn } from "../lib/utils";
import { DownloadNotice } from "../components/DownloadNotice";
import { EnhancedAudioInput } from "../components/audio/EnhancedAudioInput";
import { usePasteFiles } from "../components/audio/usePasteFiles";
import { clock, subtitles, TRANSCRIBE_MAX_SECONDS, type TranscriptSpan } from "../functions/audiocppTranscribe";
import type { Run } from "./useRun";

export const selectClass =
  "h-10 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring";

// ---- which options already have a control ----

const Claims = React.createContext<{ claimed: Record<string, number>; claim: (n: string) => () => void }>({
  claimed: {},
  claim: () => () => undefined,
});

export const ClaimsProvider = ({ children }: { children: React.ReactNode }) => {
  const [claimed, setClaimed] = React.useState<Record<string, number>>({});
  const claim = React.useCallback((name: string) => {
    const add = (d: number) => setClaimed((c) => ({ ...c, [name]: (c[name] ?? 0) + d }));
    add(1);
    return () => add(-1);
  }, []);
  const value = React.useMemo(() => ({ claimed, claim }), [claimed, claim]);
  return <Claims.Provider value={value}>{children}</Claims.Provider>;
};

/** Call it for an option a view draws with a control of its own, so MoreOptions does not draw it again. */
export const useClaim = (...names: string[]) => {
  const { claim } = React.useContext(Claims);
  const key = names.join("|");
  React.useLayoutEffect(() => {
    const undo = key ? key.split("|").map(claim) : [];
    return () => undo.forEach((u) => u());
  }, [key, claim]);
};

// ---- layout ----

/** Two columns: what goes in on the left, what comes out on the right. `below` spans both. */
export const Studio = ({
  left,
  right,
  below,
}: {
  left: React.ReactNode;
  right: React.ReactNode;
  below?: React.ReactNode;
}) => (
  <div className="flex w-full flex-col gap-4">
    <div className="grid w-full items-start gap-4 lg:grid-cols-2">
      <div className="flex min-w-0 flex-col gap-4">{left}</div>
      <div className="flex min-w-0 flex-col gap-4">{right}</div>
    </div>
    {below}
  </div>
);

export const Panel = ({
  title,
  description,
  actions,
  children,
  className,
}: {
  title?: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) => (
  <Card className={className}>
    {(title || actions) && (
      <CardHeader className="pb-3">
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 flex-col gap-1">
            {title && <CardTitle className="text-lg">{title}</CardTitle>}
            {description && <CardDescription>{description}</CardDescription>}
          </div>
          {actions}
        </div>
      </CardHeader>
    )}
    <CardContent className={cn("flex flex-col gap-4", !title && !actions && "pt-6")}>{children}</CardContent>
  </Card>
);

/** A row of small buttons: examples, tags, suggestions, presets. */
export const Chips = ({
  items,
  onPick,
  active,
}: {
  items: { label: string; value: string; title?: string }[];
  onPick: (value: string) => void;
  active?: string;
}) => (
  <div className="flex flex-wrap gap-1.5">
    {items.map((i) => (
      <button
        key={i.value}
        type="button"
        title={i.title}
        onClick={() => onPick(i.value)}
        className={cn(
          "rounded-full border px-2.5 py-1 text-xs transition-colors hover:bg-accent",
          active === i.value && "border-primary bg-primary text-primary-foreground hover:bg-primary"
        )}
      >
        {i.label}
      </button>
    ))}
  </div>
);

// ---- text ----

/**
 * The text or prompt. `examples` replace it; `tags` (like "[laugh]") are inserted at the cursor. Pass only tags the
 * model really understands.
 */
export const TextPanel = ({
  run,
  title,
  description,
  placeholder,
  rows = 6,
  examples,
  tags,
}: {
  run: Run;
  title?: string;
  description?: string;
  placeholder?: string;
  rows?: number;
  examples?: { label: string; text: string }[];
  tags?: string[];
}) => {
  const box = React.useRef<HTMLTextAreaElement>(null);
  const insert = (tag: string) => {
    const el = box.current;
    const from = el?.selectionStart ?? run.text.length;
    const to = el?.selectionEnd ?? from;
    run.setText(run.text.slice(0, from) + tag + run.text.slice(to));
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(from + tag.length, from + tag.length);
    });
  };
  return (
    <Panel
      title={title ?? (run.prompted ? "Prompt" : "Text")}
      description={description}
      actions={<span className="text-xs text-muted-foreground">{run.text.length} chars</span>}
    >
      <Textarea
        ref={box}
        rows={rows}
        aria-label={title ?? "Text"}
        placeholder={placeholder ?? (run.prompted ? "Describe what you want to hear" : "Enter text to synthesize...")}
        value={run.text}
        onChange={(e) => run.setText(e.target.value)}
      />
      {!run.prompted && <p className="text-xs text-muted-foreground">[pause:500] adds 500 ms of silence.</p>}
      {tags && tags.length > 0 && <Chips items={tags.map((t) => ({ label: t, value: t }))} onPick={insert} />}
      {examples && examples.length > 0 && (
        <div className="flex min-w-0 flex-col gap-1">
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

// ---- voices ----

export type VoiceChoice = { value: string; label: string; group?: string };

const prettyVoice = (v: string) => v.replace(/[_-]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

/**
 * The built-in voices as buttons, with a filter when there are many. It uses the model's voices, or the `voice_id`
 * option for a model that lists its speakers there. Draws nothing for a model with neither.
 */
export const VoicePicker = ({
  run,
  title = "Voice",
  description,
  describe,
}: {
  run: Run;
  title?: string;
  description?: string;
  /** A nicer label and a group for a voice id. */
  describe?: (voice: string) => { label?: string; group?: string };
}) => {
  const byOption = run.model.voices.length === 0 ? run.option("voice_id") : undefined;
  useClaim("voice_id");
  const [filter, setFilter] = React.useState("");
  const ids = run.model.voices.length > 0 ? run.model.voices : (byOption?.values ?? []);
  if (ids.length === 0) return null;
  const picked = byOption
    ? String(run.values.voice_id ?? byOption.default ?? "")
    : run.voice;
  const pick = (v: string) => (byOption ? run.setValue("voice_id", v) : run.setVoice(v));
  const choices: VoiceChoice[] = ids.map((v) => {
    const d = describe?.(v);
    return { value: v, label: d?.label ?? prettyVoice(v), group: d?.group ?? "" };
  });
  const q = filter.trim().toLowerCase();
  const shown = q ? choices.filter((c) => `${c.value} ${c.label} ${c.group}`.toLowerCase().includes(q)) : choices;
  const groups = [...new Set(shown.map((c) => c.group ?? ""))];
  return (
    <Panel title={title} description={description}>
      {choices.length > 16 && (
        <Input placeholder="Filter voices" value={filter} onChange={(e) => setFilter(e.target.value)} />
      )}
      <div className="flex max-h-72 flex-col gap-3 overflow-y-auto">
        {groups.map((g) => (
          <div key={g} className="flex flex-col gap-1.5">
            {g && <span className="text-xs font-medium text-muted-foreground">{g}</span>}
            <Chips items={shown.filter((c) => (c.group ?? "") === g)} onPick={pick} active={picked} />
          </div>
        ))}
      </div>
    </Panel>
  );
};

// ---- audio in ----

const useObjectUrl = (file: File | null) => {
  const [url, setUrl] = React.useState("");
  React.useEffect(() => {
    if (!file) return setUrl("");
    const u = URL.createObjectURL(file);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);
  return url;
};

/** A drop zone for one audio file, with a player once it has one. */
export const AudioDrop = ({
  file,
  onFile,
  label,
}: {
  file: File | null;
  onFile: (f: File | null) => void;
  label: string;
}) => {
  const url = useObjectUrl(file);
  const [over, setOver] = React.useState(false);
  const area = React.useRef<HTMLLabelElement>(null);
  usePasteFiles(area);
  if (file)
    return (
      <div className="flex flex-col gap-2 rounded-md border p-3">
        <div className="flex items-center justify-between gap-2">
          <span className="truncate text-sm">{file.name}</span>
          <Button variant="ghost" size="sm" onClick={() => onFile(null)}>
            Clear <XIcon className="ml-1 h-4 w-4" />
          </Button>
        </div>
        {url && <AudioPlayer url={url} compact />}
      </div>
    );
  return (
    <label
      ref={area}
      data-paste-area
      className={cn(
        "flex cursor-pointer flex-col items-center gap-1 rounded-md border border-dashed p-5 text-sm hover:bg-accent",
        over && "bg-accent"
      )}
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        onFile(e.dataTransfer.files?.[0] ?? null);
      }}
    >
      <UploadIcon className="h-5 w-5 text-muted-foreground" />
      <span>{label}</span>
      <span className="text-xs text-muted-foreground">wav, mp3, flac, ogg or m4a; paste works too</span>
      <input type="file" accept="audio/*" className="sr-only" onChange={(e) => onFile(e.target.files?.[0] ?? null)} />
    </label>
  );
};

/** The voice to clone (or convert to), with its transcript when the model takes one. Nothing for other models. */
export const ReferencePanel = ({
  run,
  title = "Reference voice",
  hint,
}: {
  run: Run;
  title?: string;
  hint?: string;
}) => {
  if (!run.takesReference) return null;
  const needed = run.process || run.model.voices.length === 0;
  return (
    <Panel
      title={title}
      description={
        hint ??
        `6 to 30 seconds of clean speech. ${needed ? "This model has no built-in voices, so it usually needs a clip." : "Optional: it replaces the built-in voice."} The clip is not saved.`
      }
    >
      <AudioDrop file={run.reference} onFile={run.setReference} label="Drop a reference clip or click to choose" />
      {run.model.reference_text && (
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="studio-ref-text">
            What the clip says ({run.model.reference_text === "required" ? "required" : "optional"})
          </Label>
          <Textarea id="studio-ref-text" rows={2} value={run.refText} onChange={(e) => run.setRefText(e.target.value)} />
        </div>
      )}
    </Panel>
  );
};

/** The file a conversion or separation model works on. */
export const InputPanel = ({
  run,
  title = "Input audio",
  hint,
}: {
  run: Run;
  title?: string;
  hint?: string;
}) => (
  <Panel title={title} description={hint}>
    <AudioDrop file={run.input} onFile={run.setInput} label="Drop an audio file or click to choose" />
  </Panel>
);

// ---- request options ----

type OptionProps = { run: Run; name: string; label?: string; hint?: string };

const labelOf = (name: string) => name.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());

const FieldHead = ({
  run,
  o,
  label,
  children,
}: {
  run: Run;
  o: ModelOption;
  label?: string;
  children?: React.ReactNode;
}) => (
  <div className="flex flex-wrap items-center justify-between gap-2">
    <Label className="min-w-0 wrap-break-word" htmlFor={`studio-${o.name}`} title={o.description}>
      {label ?? labelOf(o.name)}
      {mustFill(o) && <span className="text-red-600"> *</span>}
    </Label>
    <div className="ml-auto flex items-center gap-1">
      {run.values[o.name] !== undefined && (
        <button
          type="button"
          title="Back to the model's default"
          aria-label={`Reset ${o.name}`}
          onClick={() => run.setValue(o.name, undefined)}
        >
          <RotateCcwIcon className="h-3.5 w-3.5 text-muted-foreground" />
        </button>
      )}
      {children}
    </div>
  </div>
);

const Hint = ({ text }: { text?: string }) =>
  text ? <span className="text-xs text-muted-foreground">{text}</span> : null;

/** A number with a slider. The range comes from the props, then the spec; give one when the spec has none. */
export const OptionSlider = ({
  run,
  name,
  label,
  hint,
  min,
  max,
  step,
}: OptionProps & { min?: number; max?: number; step?: number }) => {
  useClaim(name);
  const o = run.option(name);
  if (!o) return null;
  const lo = min ?? o.min ?? 0;
  const hi = max ?? o.max ?? Math.max(lo + 1, typeof o.default === "number" && o.default > 0 ? o.default * 2 : 1);
  const by = step ?? (o.type === "int" ? 1 : 0.05);
  const set = run.values[name];
  const shown = set !== undefined ? String(set) : o.default !== undefined ? String(o.default) : "";
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <FieldHead run={run} o={o} label={label}>
        <Input
          id={`studio-${name}`}
          type="number"
          className="h-8 w-24 text-right"
          min={o.min ?? lo}
          max={o.max}
          step={by}
          placeholder="auto"
          value={shown}
          onChange={(e) => run.setValue(name, e.target.value === "" ? undefined : e.target.value)}
        />
      </FieldHead>
      <Slider
        aria-label={label ?? name}
        min={lo}
        max={hi}
        step={by}
        value={[shown === "" ? lo : Number(shown)]}
        onValueChange={([v]) => run.setValue(name, String(v))}
      />
      <Hint text={hint} />
    </div>
  );
};

export const OptionToggle = ({ run, name, label, hint }: OptionProps) => {
  useClaim(name);
  const o = run.option(name);
  if (!o) return null;
  const v = run.values[name];
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <FieldHead run={run} o={o} label={label}>
        <Switch
          id={`studio-${name}`}
          checked={typeof v === "boolean" ? v : o.default === true}
          onCheckedChange={(c) => run.setValue(name, c)}
        />
      </FieldHead>
      <Hint text={hint} />
    </div>
  );
};

/** A choice. `choices` overrides the spec's values (for an option the spec types as text). */
export const OptionSelect = ({
  run,
  name,
  label,
  hint,
  choices,
}: OptionProps & { choices?: { value: string; label: string }[] }) => {
  useClaim(name);
  const o = run.option(name);
  if (!o) return null;
  const list = choices ?? (o.values ?? []).map((v) => ({ value: v, label: v }));
  const v = run.values[name];
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <FieldHead run={run} o={o} label={label} />
      <select
        id={`studio-${name}`}
        className={selectClass}
        value={typeof v === "string" ? v : ""}
        onChange={(e) => run.setValue(name, e.target.value || undefined)}
      >
        <option value="">{o.default !== undefined && o.default !== "" && o.default !== "default" ? `default (${o.default})` : "default"}</option>
        {list.map((c) => (
          <option key={c.value} value={c.value}>
            {c.label}
          </option>
        ))}
      </select>
      <Hint text={hint} />
    </div>
  );
};

/** Free text (an instruction, lyrics, a style). `suggestions` fill it. */
export const OptionText = ({
  run,
  name,
  label,
  hint,
  rows,
  placeholder,
  suggestions,
}: OptionProps & { rows?: number; placeholder?: string; suggestions?: { label: string; value: string }[] }) => {
  useClaim(name);
  const o = run.option(name);
  if (!o) return null;
  const v = typeof run.values[name] === "string" ? (run.values[name] as string) : "";
  const set = (s: string) => run.setValue(name, s === "" ? undefined : s);
  const common = {
    id: `studio-${name}`,
    placeholder: placeholder ?? (o.default !== undefined ? String(o.default) : ""),
    value: v,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => set(e.target.value),
  };
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <FieldHead run={run} o={o} label={label} />
      {rows ? <Textarea rows={rows} {...common} /> : <Input {...common} />}
      {suggestions && <Chips items={suggestions} onPick={set} active={v} />}
      <Hint text={hint} />
    </div>
  );
};

const languageName = (code: string) => {
  try {
    return new Intl.DisplayNames(["en"], { type: "language" }).of(code) ?? code;
  } catch {
    return code;
  }
};

/** The `language` option as a list of the model's languages. */
export const LanguagePicker = ({ run, name = "language", label = "Language" }: { run: Run; name?: string; label?: string }) => {
  const codes = (run.model.languages ?? []).filter(Boolean);
  const o = run.option(name);
  if (o && o.type !== "enum" && codes.length < 2) return <OptionText run={run} name={name} label={label} />;
  return (
    <OptionSelect
      run={run}
      name={name}
      label={label}
      choices={o?.type === "enum" ? undefined : codes.map((c) => ({ value: c, label: `${languageName(c)} (${c})` }))}
    />
  );
};

/** Buttons that set several options at once. A value of undefined puts an option back to its default. */
export const Presets = ({
  run,
  presets,
}: {
  run: Run;
  presets: { label: string; title?: string; values: Record<string, string | boolean | undefined> }[];
}) => {
  const usable = presets.filter((p) => Object.keys(p.values).some((n) => run.option(n)));
  if (usable.length === 0) return null;
  const active = usable.find((p) => Object.entries(p.values).every(([n, v]) => !run.option(n) || run.values[n] === v));
  return (
    <Chips
      items={usable.map((p) => ({ label: p.label, value: p.label, title: p.title }))}
      active={active?.label}
      onPick={(label) =>
        Object.entries(usable.find((p) => p.label === label)!.values).forEach(([n, v]) => run.setValue(n, v))
      }
    />
  );
};

/** The seed, when the model takes one. Empty means a random one (or the model's fixed default). */
export const SeedField = ({ run, name = "seed" }: { run: Run; name?: string }) => {
  useClaim(name);
  const o = run.option(name);
  if (!o) return null;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Label htmlFor={`studio-${name}`}>Seed</Label>
      <Input
        id={`studio-${name}`}
        type="number"
        min={o.min ?? 0}
        className="w-32 min-w-0 flex-1 text-right"
        placeholder={o.default !== undefined ? String(o.default) : "random"}
        value={typeof run.values[name] === "string" ? (run.values[name] as string) : ""}
        onChange={(e) => run.setValue(name, e.target.value === "" ? undefined : e.target.value)}
      />
      <Button
        variant="ghost"
        size="sm"
        title="Pick a seed"
        onClick={() => run.setValue(name, String(Math.floor(Math.random() * 2 ** 31)))}
      >
        <DicesIcon className="h-4 w-4" />
      </Button>
      <Button variant="ghost" size="sm" onClick={() => run.setValue(name, undefined)}>
        Default
      </Button>
    </div>
  );
};

/** A control picked by the option's type. */
export const OptionAuto = ({ run, name, label, hint }: OptionProps) => {
  const o = run.option(name);
  if (!o) return null;
  const help = hint ?? (o.description && o.description.length <= 110 ? o.description : undefined);
  const props = { run, name, label, hint: help };
  if (o.type === "bool") return <OptionToggle {...props} />;
  if (o.type === "enum") return <OptionSelect {...props} />;
  if ((o.type === "int" || o.type === "float") && o.min !== undefined && o.max !== undefined && o.max - o.min <= 1000)
    return <OptionSlider {...props} />;
  return <OptionNumberOrText {...props} />;
};

const OptionNumberOrText = ({ run, name, label, hint }: OptionProps) => {
  useClaim(name);
  const o = run.option(name);
  if (!o) return null;
  const numeric = o.type === "int" || o.type === "float";
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <FieldHead run={run} o={o} label={label} />
      <Input
        id={`studio-${name}`}
        type={numeric ? "number" : "text"}
        step={o.type === "int" ? 1 : "any"}
        min={o.min}
        max={o.max}
        placeholder={o.default !== undefined && o.default !== "" ? String(o.default) : ""}
        value={typeof run.values[name] === "string" ? (run.values[name] as string) : ""}
        onChange={(e) => run.setValue(name, e.target.value === "" ? undefined : e.target.value)}
      />
      <Hint text={hint} />
    </div>
  );
};

/** Its own fields must not count as claims, or the list would hide them. */
const NO_CLAIMS = { claimed: {}, claim: () => () => undefined };

/** Every option no other control on the page has drawn, folded away. */
export const MoreOptions = ({ run, title = "More options" }: { run: Run; title?: string }) => {
  const { claimed } = React.useContext(Claims);
  const rest = shownOptions(run.model).filter((o) => !claimed[o.name]);
  if (rest.length === 0) return null;
  return (
    <details className="rounded-lg border bg-card p-4 text-sm" open={rest.some(mustFill)}>
      <summary className="flex cursor-pointer items-center gap-2 font-medium">
        <Settings2Icon className="h-4 w-4" /> {title} <span className="text-muted-foreground">({rest.length})</span>
      </summary>
      <Claims.Provider value={NO_CLAIMS}>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          {rest.map((o) => (
            <OptionAuto key={o.name} run={run} name={o.name} />
          ))}
        </div>
      </Claims.Provider>
    </details>
  );
};

// ---- running and results ----

export const GenerateBar = ({ run, label = "Generate" }: { run: Run; label?: string }) => (
  <div className="flex flex-col gap-2">
    <div className="flex flex-wrap items-center gap-2">
      <Button size="lg" className="flex-1" disabled={run.busy || run.blockers.length > 0} onClick={run.generate}>
        {run.busy ? "Working..." : label}
      </Button>
      {run.busy ? (
        <Button size="lg" variant="outline" disabled={run.cancelling} onClick={run.cancel}>
          {run.cancelling ? "Cancelling..." : "Cancel"}
        </Button>
      ) : (
        <Button size="lg" variant="ghost" title="Reset the form" onClick={run.reset}>
          <RotateCcwIcon className="h-4 w-4" />
        </Button>
      )}
    </div>
    {!run.busy && run.blockers.length > 0 && (
      <span className="text-xs text-muted-foreground">To run: {run.blockers.join("; ")}.</span>
    )}
    <DownloadNotice busy={run.busy} />
    {run.note && <span className="text-sm text-muted-foreground">{run.note}</span>}
    {run.error && <div className="wrap-break-word text-sm text-red-600">{run.error}</div>}
  </div>
);

/** The newest result: one player, or one per stem. */
export const OutputPanel = ({ run, label = "Generated audio" }: { run: Run; label?: string }) => {
  const take = run.takes[0];
  if (!take)
    return (
      <div className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
        {label} appears here. It is also saved in History.
      </div>
    );
  return (
    <div className="flex min-w-0 flex-col gap-2">
      {take.files.map((f) => (
        <AudioOutput
          key={f.url}
          // The player's header (label, Use Parameters, Send to) wraps instead of pushing out of a narrow column.
          className="min-w-0 [&>div:first-child]:flex-wrap [&>div:first-child>div]:flex-wrap"
          label={take.files.length > 1 ? f.name : label}
          audioOutput={{ url: f.url, data: f.url, name: f.name }}
          funcs={{ useParameters: () => run.reuse(take) }}
          downloadName={`${take.model}_${f.name}.wav`.replace(/[^\w.-]+/g, "_")}
        />
      ))}
    </div>
  );
};

/** The earlier results made in this browser. */
export const Takes = ({ run }: { run: Run }) => {
  const older = run.takes.slice(1);
  if (older.length === 0) return null;
  return (
    <Panel
      title="Earlier takes"
      actions={
        <Button variant="ghost" size="sm" onClick={run.clearTakes}>
          <Trash2Icon className="mr-1 h-4 w-4" /> Clear list
        </Button>
      }
    >
      <ul className="flex flex-col divide-y">
        {older.map((t) => (
          <li key={`${t.at}-${t.folder}`} className="flex flex-col gap-2 py-3">
            <div className="flex items-center justify-between gap-2">
              <span className="truncate text-sm" title={t.text}>
                {t.text}
              </span>
              <Button variant="ghost" size="sm" onClick={() => run.reuse(t)}>
                Use settings
              </Button>
            </div>
            {t.files.map((f) => (
              <div key={f.url} className="flex flex-col gap-0.5">
                {t.files.length > 1 && <span className="text-xs text-muted-foreground">{f.name}</span>}
                <AudioPlayer url={f.url} compact />
              </div>
            ))}
          </li>
        ))}
      </ul>
    </Panel>
  );
};

// ---- speech to text ----

/** The recording to transcribe: a file, or the microphone, with a preview and trimming. */
export const SpeechPanel = ({
  run,
  title = "Audio to transcribe",
  hint = "A file or a microphone recording. It is sent as 16 kHz mono and not saved.",
}: {
  run: Run;
  title?: string;
  hint?: string;
}) => {
  const url = useObjectUrl(run.input);
  const limit = run.model.max_seconds;
  return (
    <Panel title={title} description={limit ? `${hint} This model takes at most ${limit} seconds.` : hint}>
      <EnhancedAudioInput url={url || undefined} name={run.input?.name} onFile={(f) => run.setInput(f)} />
    </Panel>
  );
};

const saveText = (name: string, content: string, type = "text/plain") => {
  const url = URL.createObjectURL(new Blob([content], { type: `${type};charset=utf-8` }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name.replace(/[^\w.-]+/g, "_");
  a.click();
  URL.revokeObjectURL(url);
};

const CopyButton = ({ text }: { text: string }) => {
  const [copied, setCopied] = React.useState(false);
  return (
    <Button
      variant="outline"
      size="sm"
      onClick={() =>
        navigator.clipboard.writeText(text).then(() => {
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        })
      }
    >
      <CopyIcon className="mr-1 h-4 w-4" /> {copied ? "Copied" : "Copy"}
    </Button>
  );
};

const speakerColors = [
  "text-sky-700 dark:text-sky-300",
  "text-amber-700 dark:text-amber-300",
  "text-emerald-700 dark:text-emerald-300",
  "text-fuchsia-700 dark:text-fuchsia-300",
];

/** The pieces of a transcript with their times and speakers. */
export const TimedList = ({ spans }: { spans: TranscriptSpan[] }) => {
  const speakers = [...new Set(spans.map((s) => s.speaker).filter(Boolean))];
  return (
    <ul className="flex max-h-96 flex-col gap-1 overflow-y-auto text-sm">
      {spans.map((s, i) => (
        <li key={i} className="flex gap-3">
          <span className="w-24 shrink-0 text-xs tabular-nums text-muted-foreground">
            {clock(s.start)} - {clock(s.end)}
          </span>
          <span className="min-w-0 wrap-break-word">
            {s.speaker && (
              <span className={cn("mr-1.5 font-medium", speakerColors[speakers.indexOf(s.speaker) % speakerColors.length])}>
                {s.speaker}:
              </span>
            )}
            {s.text}
          </span>
        </li>
      ))}
    </ul>
  );
};

/** The newest transcript: the text, the timed pieces and words when the model gives them, copy and downloads. */
export const TranscriptPanel = ({
  run,
  label = "Transcript",
  note,
}: {
  run: Run;
  label?: string;
  /** What this model does not give (no punctuation, no times), shown under the empty box. */
  note?: string;
}) => {
  const [tab, setTab] = React.useState("text");
  const take = run.takes[0];
  const t = take?.transcript;
  if (!t)
    return (
      <div className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
        {label} appears here.{note && <span className="mt-2 block text-xs">{note}</span>}
      </div>
    );
  const tabs = [
    { label: "Text", value: "text" },
    ...(t.segments?.length ? [{ label: "Timed", value: "timed" }] : []),
    ...(t.words?.length ? [{ label: "Words", value: "words" }] : []),
  ];
  const shown = tabs.some((x) => x.value === tab) ? tab : "text";
  const stem = take.text.replace(/\.[^.]*$/, "") || t.model;
  return (
    <Panel
      title={label}
      description={[take.text, clock(t.seconds), t.language].filter(Boolean).join(" · ")}
      actions={<CopyButton text={t.text} />}
    >
      {t.cut && <span className="text-xs text-amber-700">The recording was cut to {clock(TRANSCRIBE_MAX_SECONDS)}.</span>}
      {tabs.length > 1 && <Chips items={tabs} onPick={setTab} active={shown} />}
      {shown === "text" && (
        <div className="max-h-96 overflow-y-auto whitespace-pre-wrap wrap-break-word rounded-md border p-3 text-sm">
          {t.text || <span className="text-muted-foreground">The model heard no words.</span>}
        </div>
      )}
      {shown === "timed" && <TimedList spans={t.segments!} />}
      {shown === "words" && <TimedList spans={t.words!} />}
      <div className="flex flex-wrap gap-2">
        <Button variant="ghost" size="sm" onClick={() => saveText(`${stem}.txt`, t.text)}>
          <DownloadIcon className="mr-1 h-4 w-4" /> txt
        </Button>
        {(["srt", "vtt"] as const).map(
          (f) =>
            !!t.segments?.length && (
              <Button key={f} variant="ghost" size="sm" onClick={() => saveText(`${stem}.${f}`, subtitles(t, f))}>
                <DownloadIcon className="mr-1 h-4 w-4" /> {f}
              </Button>
            )
        )}
        <Button
          variant="ghost"
          size="sm"
          onClick={() => saveText(`${stem}.json`, JSON.stringify(t, null, 2), "application/json")}
        >
          <DownloadIcon className="mr-1 h-4 w-4" /> json
        </Button>
      </div>
    </Panel>
  );
};

/** The earlier transcripts made in this browser. */
export const TranscriptTakes = ({ run }: { run: Run }) => {
  const older = run.takes.slice(1).filter((t) => t.transcript);
  if (older.length === 0) return null;
  return (
    <Panel
      title="Earlier transcripts"
      actions={
        <Button variant="ghost" size="sm" onClick={run.clearTakes}>
          <Trash2Icon className="mr-1 h-4 w-4" /> Clear list
        </Button>
      }
    >
      <ul className="flex flex-col divide-y">
        {older.map((t) => (
          <li key={t.at} className="flex flex-col gap-1 py-3">
            <div className="flex items-center justify-between gap-2">
              <span className="truncate text-sm font-medium">{t.text}</span>
              <span className="flex gap-1">
                <CopyButton text={t.transcript!.text} />
                <Button variant="ghost" size="sm" onClick={() => run.reuse(t)}>
                  Use settings
                </Button>
              </span>
            </div>
            <p className="line-clamp-3 text-sm text-muted-foreground">{t.transcript!.text}</p>
          </li>
        ))}
      </ul>
    </Panel>
  );
};
