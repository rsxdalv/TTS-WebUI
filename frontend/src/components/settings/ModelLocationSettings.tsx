import React from "react";
import { FolderOpenIcon } from "lucide-react";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { errorText, goGetJson, goSendJson } from "../../functions/goData";
import { FolderPicker } from "./FolderPicker";
import { Field, SettingsSaveBar, useReportDirty } from "./SettingsForm";

type Locations = {
  huggingface_hub_cache: string;
  hf_home: string;
  torch_home: string;
  xdg_cache_home: string;
};

// What the answer adds to the four settings: the kind of location chosen when the uv
// platform was installed. It is not a setting, so a save leaves it out.
type Answer = Locations & { install_choice?: string };

const CHOICE_TEXT: Record<string, string> = {
  default: "the default (your home folder) or what .env already said",
  "self-contained": "inside this install (data/model-cache)",
  custom: "a folder you picked",
};

// `start` is where the folder picker opens while the field is empty: where the
// tool keeps its data by default ("~" is the home folder).
const FIELDS: { key: keyof Locations; env: string; label: string; hint: string; start: string }[] = [
  {
    key: "huggingface_hub_cache",
    env: "HUGGINGFACE_HUB_CACHE",
    label: "Hugging Face cache",
    hint: "Takes precedence over Hugging Face home.",
    start: "~/.cache/huggingface/hub",
  },
  {
    key: "hf_home",
    env: "HF_HOME",
    label: "Hugging Face home",
    hint: "Where Hugging Face keeps its data.",
    start: "~/.cache/huggingface",
  },
  { key: "torch_home", env: "TORCH_HOME", label: "Torch Hub cache", hint: "Default ~/.cache/torch/", start: "~/.cache/torch" },
  { key: "xdg_cache_home", env: "XDG_CACHE_HOME", label: "General cache", hint: "Default ~/.cache/", start: "~/.cache" },
];

/** Model cache locations, saved to .env by the Go core. Needs a restart. */
export const ModelLocationSettings = () => {
  const [saved, setSaved] = React.useState<Locations | null>(null);
  const [values, setValues] = React.useState<Locations | null>(null);
  const [choice, setChoice] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [applied, setApplied] = React.useState(false);
  const [error, setError] = React.useState("");
  // The field whose folder is being picked.
  const [picking, setPicking] = React.useState<keyof Locations | null>(null);

  React.useEffect(() => {
    goGetJson<Answer>("/api/go-data/model-locations")
      .then(({ install_choice, ...locations }) => {
        setSaved(locations);
        setValues(locations);
        setChoice(install_choice ?? "");
      })
      .catch((e) => setError(errorText(e)));
  }, []);

  const dirty = !!saved && !!values && FIELDS.some((f) => values[f.key] !== saved[f.key]);
  useReportDirty(dirty);

  const save = async () => {
    if (!values) return;
    setBusy(true);
    setError("");
    try {
      await goSendJson("PUT", "/api/go-data/model-locations", values);
      setSaved(values);
      setApplied(true);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex w-full max-w-2xl flex-col gap-4">
      <h3 className="text-base font-semibold">Model location</h3>
      <p className="text-sm text-muted-foreground">
        Experimental. Changes are written to <code>.env</code> and apply after a restart. Empty means
        unset. The tts-webui model directory (<code>./data/models/</code>) cannot be changed here.
      </p>
      {choice && (
        <p className="text-sm text-muted-foreground">
          Chosen at install: {CHOICE_TEXT[choice] ?? choice}. The fields below are what is in use now.
        </p>
      )}
      {values &&
        FIELDS.map((f) => (
          <Field key={f.key} id={`loc-${f.key}`} label={f.label} configKey={f.env} hint={f.hint}>
            <div className="flex gap-2">
              <Input
                id={`loc-${f.key}`}
                value={values[f.key]}
                onChange={(e) => setValues({ ...values, [f.key]: e.target.value })}
                autoComplete="off"
              />
              <Button type="button" variant="outline" onClick={() => setPicking(f.key)}>
                <FolderOpenIcon className="mr-1.5 h-4 w-4" />
                Browse…
              </Button>
            </div>
          </Field>
        ))}
      <FolderPicker
        open={picking !== null}
        onOpenChange={(open) => !open && setPicking(null)}
        title={picking ? `Pick a folder: ${FIELDS.find((f) => f.key === picking)?.label}` : "Pick a folder"}
        initialPath={
          picking && values ? values[picking].trim() || (FIELDS.find((f) => f.key === picking)?.start ?? "") : ""
        }
        onPick={(path) => picking && values && setValues({ ...values, [picking]: path })}
      />
      <SettingsSaveBar
        dirty={dirty}
        busy={busy}
        canSave={!!values}
        onSave={save}
        onDiscard={() => saved && setValues(saved)}
        error={error}
        restartNeeded={applied}
      />
    </div>
  );
};
