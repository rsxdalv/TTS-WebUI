/**
 * Parts the voice-design studios share. A studio with Clone and Design tabs has one set of inputs (useRun), so each
 * tab must say what it sends: useViewValues pins options while the tab is open, useNoReference keeps a clip chosen
 * on the Clone tab out of a design.
 */
import React from "react";
import { InfoIcon } from "lucide-react";
import { Textarea } from "../../components/ui/textarea";
import { Chips, Panel, useClaim } from "../kit";
import { useStored, type Run } from "../useRun";

/**
 * Holds options at what this tab means while it is open; undefined means "do not send". Name here every option the
 * tab decides, including the ones it must NOT send (a Clone tab passes { instruct: undefined }). The named options
 * are claimed, so MoreOptions does not offer them.
 */
export const useViewValues = (run: Run, values: Record<string, string | boolean | undefined>) => {
  useClaim(...Object.keys(values));
  React.useEffect(() => {
    for (const [name, v] of Object.entries(values)) if (run.values[name] !== v) run.setValue(name, v);
  });
};

const stashed = new Map<string, File>();

/** For a tab that speaks without a reference clip: puts the clip aside and brings it back on leaving. */
export const useNoReference = (run: Run) => {
  const { family, reference, setReference } = run;
  React.useEffect(() => {
    if (reference) {
      stashed.set(family, reference);
      setReference(null);
    }
    return () => {
      const f = stashed.get(family);
      if (f) {
        stashed.delete(family);
        setReference(f);
      }
    };
    // once per visit of the tab
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
};

/** A tab's own field, kept per family: the description of a Design tab, the instruction of a Style tab. */
export const useDraft = (run: Run, key: string, initial = "") =>
  useStored<string>(`audiocpp-ui:${run.family}:${key}`, initial);

/** A short amber note: what a variant cannot do, or what this app does not support yet. */
export const Note = ({ children }: { children: React.ReactNode }) => (
  <div className="flex gap-2 rounded-md border border-amber-300 p-3 text-sm text-amber-700">
    <InfoIcon className="mt-0.5 h-4 w-4 shrink-0" />
    <div>{children}</div>
  </div>
);

export type Trait = { label: string; choices: { label: string; value: string }[] };

/** The usual traits, in English. A model with its own vocabulary or language passes its own list. */
export const ENGLISH_TRAITS: Trait[] = [
  { label: "Speaker", choices: ["female", "male"].map((v) => ({ label: v, value: v })) },
  { label: "Age", choices: ["child", "young adult", "middle-aged", "elderly"].map((v) => ({ label: v, value: v })) },
  {
    label: "Pitch",
    choices: ["low pitch", "moderate pitch", "high pitch"].map((v) => ({ label: v.replace(" pitch", ""), value: v })),
  },
  {
    label: "Pace",
    choices: ["slow pace", "natural pace", "fast pace"].map((v) => ({ label: v.replace(" pace", ""), value: v })),
  },
  {
    label: "Tone",
    choices: ["warm", "calm", "cheerful", "serious", "energetic", "soft-spoken"].map((v) => ({ label: v, value: v })),
  },
];

/** "female, young adult, warm" - the default wording; a model that wants a sentence passes its own compose. */
const commaList = (picked: string[]) => picked.join(", ");

/**
 * A voice description: trait buttons that write it, ready-made voices, and the text itself, which can be edited
 * freely. The caller decides where the text goes (useViewValues for an option, or into the spoken text).
 */
export const VoiceDesigner = ({
  value,
  onChange,
  title = "Describe the voice",
  description,
  placeholder = "A warm middle-aged woman with a calm, clear delivery",
  traits = ENGLISH_TRAITS,
  compose = commaList,
  presets,
}: {
  value: string;
  onChange: (v: string) => void;
  title?: string;
  description?: string;
  placeholder?: string;
  traits?: Trait[];
  compose?: (picked: string[]) => string;
  presets?: { label: string; value: string }[];
}) => {
  const [picked, setPicked] = React.useState<Record<string, string>>({});
  const pick = (trait: string, v: string) => {
    const next = { ...picked, [trait]: picked[trait] === v ? "" : v };
    setPicked(next);
    onChange(compose(traits.map((t) => next[t.label]).filter(Boolean)));
  };
  return (
    <Panel title={title} description={description}>
      {presets && presets.length > 0 && (
        <div className="flex flex-col gap-1">
          <span className="text-xs text-muted-foreground">Ready-made</span>
          <Chips
            items={presets.map((p) => ({ ...p, title: p.value }))}
            active={value}
            onPick={(v) => {
              setPicked({});
              onChange(v);
            }}
          />
        </div>
      )}
      {traits.map((t) => (
        <div key={t.label} className="flex items-start gap-2">
          <span className="w-16 shrink-0 pt-1 text-xs text-muted-foreground">{t.label}</span>
          <Chips items={t.choices} active={picked[t.label]} onPick={(v) => pick(t.label, v)} />
        </div>
      ))}
      <Textarea
        rows={3}
        aria-label={title}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </Panel>
  );
};
