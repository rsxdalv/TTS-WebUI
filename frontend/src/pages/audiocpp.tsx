import React from "react";
import { Link, Navigate, useParams } from "react-router-dom";
import { AudioOutput, AudioPlayer } from "../components/AudioComponents";
import { Template } from "../components/Template";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import { Label } from "../components/ui/label";
import { Textarea } from "../components/ui/textarea";
import { errorText, goGetJson, goSendJson } from "../functions/goData";
import { getLauncherInfo, launcherUrl } from "../functions/launcher";
import { referenceClip } from "../functions/referenceWav";
import { familyHref, hasFamilyUi } from "../audiocpp-ui/registry";
import AudioCppOverview from "./audiocppOverview";

/** A request option of a model, as audio.cpp's spec lists it. */
export type ModelOption = {
  name: string;
  type: "int" | "float" | "bool" | "string" | "enum";
  description?: string;
  /** The request fails without it (Maya1's instruct), unless the spec gives a default. */
  required?: boolean;
  default?: number | boolean | string;
  min?: number;
  max?: number;
  values?: string[];
};

export type Model = {
  id: string;
  package: string;
  name: string;
  installed: boolean;
  voices: string[];
  default_voice: string;
  size_mb: number;
  license: string;
  /** The model clones a voice from a reference clip; with no voices it needs one. */
  clone?: boolean;
  /** "optional" or "required" when the model takes the reference clip's transcript; absent when it does not. */
  reference_text?: string;
  /** "streaming" or not, as the platform says. */
  mode?: string;
  /** "tts" (or absent), "sfx" (sound effects) or "music": the last two take a prompt and options, no voice. A speech model may list options too (instruct, guidance_scale ...). */
  task?: string;
  options?: ModelOption[];
  family?: string;
};

/** The value of an option as it goes to the server, or undefined when the field was left alone. */
export const optionValue = (o: ModelOption, v: string | boolean | undefined): number | boolean | string | undefined => {
  if (v === undefined) return undefined;
  if (o.type === "bool") return typeof v === "boolean" ? v : undefined;
  if (typeof v !== "string" || v.trim() === "") return undefined;
  if (o.type === "int" || o.type === "float") {
    const n = Number(v);
    return Number.isFinite(n) ? n : undefined;
  }
  return v;
};

/** Options that have a field of their own on the page (the reference clip's transcript), so no generic one. */
const OWN_FIELD = new Set(["reference_text"]);

/** The options shown as generic fields. */
export const shownOptions = (model: Pick<Model, "options">): ModelOption[] =>
  (model.options ?? []).filter((o) => !OWN_FIELD.has(o.name));

/** True when the option has to be filled in before the model can run: required and no default to fall back on. */
export const mustFill = (o: ModelOption): boolean => !!o.required && (o.default === undefined || o.default === "");

/** The required options (without a default) the user has not filled in yet. */
export const missingOptions = (
  model: Pick<Model, "options">,
  values: Record<string, string | boolean | undefined>
): ModelOption[] => shownOptions(model).filter((o) => mustFill(o) && optionValue(o, values[o.name]) === undefined);

export type Status = {
  supported: boolean;
  ready: boolean;
  detail: string;
  version: string;
  row?: string;
  models: Model[];
  server: { running: boolean; busy: boolean; models: string[] };
};

type Clip = {
  folder: string;
  wav: string;
  png: string;
  seconds: number;
  model: string;
  voice: string;
};

const STATUS = "/api/go-data/audiocpp/status";

const select =
  "h-10 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring";
const notice = "rounded-md border p-3 text-sm";

/** What the first letter of a voice id like "af_heart" says about its language. */
const VOICE_LANGUAGE: Record<string, string> = {
  a: "American English",
  b: "British English",
  e: "Spanish",
  f: "French",
  h: "Hindi",
  i: "Italian",
  j: "Japanese",
  p: "Brazilian Portuguese",
  z: "Mandarin Chinese",
};

/**
 * Voices of a model as groups for the select: Kokoro's ids start with a language
 * letter, so its 49 voices are grouped by language; any other model is one flat list.
 */
const voiceGroups = (voices: string[]): { label: string; voices: string[] }[] => {
  const grouped = voices.every((v) => /^[a-z][fm]_/.test(v) && VOICE_LANGUAGE[v[0]]);
  if (!grouped) return [{ label: "", voices }];
  const out: { label: string; voices: string[] }[] = [];
  for (const v of voices) {
    const label = VOICE_LANGUAGE[v[0]];
    const g = out.find((x) => x.label === label);
    if (g) g.voices.push(v);
    else out.push({ label, voices: [v] });
  }
  return out;
};

/** "Send to" entries to hide on a result: these only open their page and drop the clip. */
export const SEND_TO_WITHOUT_AUDIO = ["sendToAceStep", "sendToKokoro", "sendToChatterbox"];

/** The player for a file picked in the browser and not uploaded. */
export const FilePreview = ({ file }: { file: File | null }) => {
  const [url, setUrl] = React.useState("");
  React.useEffect(() => {
    if (!file) {
      setUrl("");
      return;
    }
    const next = URL.createObjectURL(file);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [file]);
  return file && url ? <AudioPlayer url={url} showDownload={false} /> : null;
};

/**
 * The audiocpp platform (P7): the audio.cpp server and its models, installed
 * through the Extensions pages. This is the page of one model (/audiocpp/<id>):
 * it generates with the model and can cancel the generation; the clip is saved
 * in outputs/ by Go and appears in History. /audiocpp itself is the listing of
 * the installed models (audiocppOverview.tsx).
 */
const AudioCppModelPage = ({ wantedId }: { wantedId: string }) => {
  const [status, setStatus] = React.useState<Status | null>(null);
  const [error, setError] = React.useState("");
  const [launcher, setLauncher] = React.useState("");
  const load = React.useCallback(
    () =>
      goGetJson<Status>(STATUS)
        .then((s) => {
          // Go sends null for a model with no named voices (voice-clone models, most of the generated list).
          setStatus({ ...s, models: (s.models ?? []).map((m) => ({ ...m, voices: m.voices ?? [] })) });
          setError("");
        })
        .catch((e) => setError(errorText(e))),
    []
  );
  React.useEffect(() => {
    load();
    getLauncherInfo()
      .then((h) => setLauncher(launcherUrl(h)))
      .catch(() => undefined);
  }, [load]);

  const installed = status?.models.filter((m) => m.installed) ?? [];
  const wanted = status?.models.find((m) => m.id === wantedId);
  // A family with a studio of its own (src/audiocpp-ui) is run there.
  if (wanted && hasFamilyUi(wanted.family)) {
    return <Navigate to={familyHref(wanted.family, wanted.id)} replace />;
  }
  // A model that takes audio in (voice conversion, stem separation) is run on its own page.
  if (wanted && (wanted.task === "vc" || wanted.task === "sep")) {
    return <Navigate to={`/audiocpp-process?model=${encodeURIComponent(wanted.id)}`} replace />;
  }
  const extensions = (text: string) =>
    launcher ? (
      <a className="underline" href={launcher}>
        {text}
      </a>
    ) : null;

  return (
    <Template title={wanted ? wanted.name : "audio.cpp"}>
      <div className="flex w-full max-w-3xl flex-col gap-4 p-4">
        <header className="flex flex-col gap-1">
          <Link className="text-xs text-gray-500 underline" to="/audiocpp">
            audio.cpp models
          </Link>
          <h1 className="text-2xl font-bold">{wanted ? wanted.name : "audio.cpp"}</h1>
          <p className="text-sm text-muted-foreground">
            Speech, sound-effect and music models run from GGUF files, with no Python.
          </p>
        </header>
        {error && <div className={`${notice} border-red-300 text-red-600`}>{error}</div>}
        {status && !status.supported && (
          <div className={`${notice} border-amber-300 text-amber-700`}>{status.detail}</div>
        )}
        {status && status.supported && !status.ready && (
          <div className={notice}>
            The audio.cpp platform is not installed ({status.detail}).{" "}
            {extensions("Install it on the Extensions page") ??
              "Install it on the launcher's Extensions page."}
          </div>
        )}
        {status && wantedId && !wanted && (
          <div className={`${notice} border-amber-300 text-amber-700`}>
            This version of the app has no audio.cpp model named {wantedId}.
          </div>
        )}
        {status && wanted && !wanted.installed && status.ready && (
          <div className={notice}>
            {wanted.name} is not installed ({wanted.size_mb} MB, license {wanted.license}).{" "}
            {extensions("Install it on the Extensions page")}
          </div>
        )}
        {status && wanted?.installed && (
          <Generate key={wanted.id} models={installed} initialId={wanted.id} status={status} reload={load} />
        )}
        {status && <Details status={status} />}
      </div>
    </Template>
  );
};

const Generate = ({
  models,
  initialId,
  status,
  reload,
}: {
  models: Model[];
  initialId?: string;
  status: Status;
  reload: () => void;
}) => {
  const [id, setId] = React.useState(initialId ?? models[0].id);
  const model = models.find((m) => m.id === id) ?? models[0];
  const [voice, setVoice] = React.useState("");
  const [text, setText] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [cancelling, setCancelling] = React.useState(false);
  const [note, setNote] = React.useState("");
  const [error, setError] = React.useState("");
  const [clip, setClip] = React.useState<Clip | null>(null);
  const [refFile, setRefFile] = React.useState<File | null>(null);
  const [refText, setRefText] = React.useState("");
  // The options the user changed (the server has the defaults).
  const [opts, setOpts] = React.useState<Record<string, string | boolean>>({});
  const prompted = model.task === "sfx" || model.task === "music";
  const fields = shownOptions(model);
  const missing = missingOptions(model, opts);
  // A cloning model with no built-in voices usually cannot speak without a reference clip.
  const needsRef = !!model.clone && model.voices.length === 0;

  const generate = async () => {
    setBusy(true);
    setError("");
    setNote(
      status.server.running
        ? "Generating..."
        : "Starting the audio.cpp server and loading the model, then generating..."
    );
    setClip(null);
    try {
      const ref = !prompted && model.clone && refFile ? await referenceClip(refFile) : null;
      const options: Record<string, number | boolean | string> = {};
      for (const o of shownOptions(model)) {
        const v = optionValue(o, opts[o.name]);
        if (v !== undefined) options[o.name] = v;
      }
      setClip(
        await goSendJson<Clip>("POST", "/api/go-data/audiocpp/speech", {
          model: model.id,
          input: text,
          voice: prompted || ref ? "" : voice || model.default_voice,
          ...(Object.keys(options).length > 0 ? { options } : {}),
          ...(ref
            ? { reference: ref.base64, reference_text: model.reference_text ? refText.trim() : "" }
            : {}),
        })
      );
      setNote("");
    } catch (e) {
      const msg = errorText(e);
      if (/cancelled/i.test(msg)) {
        setNote("Cancelled. Nothing was saved.");
      } else {
        setNote("");
        setError(msg);
      }
    } finally {
      setBusy(false);
      setCancelling(false);
      reload();
    }
  };

  const cancel = async () => {
    setCancelling(true);
    try {
      await goSendJson<{ cancelled: boolean; server_stopped: boolean }>(
        "POST",
        "/api/go-data/audiocpp/cancel",
        {}
      );
    } catch (e) {
      setError(errorText(e));
    }
  };

  const groups = voiceGroups(model.voices);
  const picked = voice || model.default_voice;

  return (
    <section className="flex flex-col gap-4 rounded-lg border p-4">
      <div className="grid gap-3">
        {model.voices.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="audiocpp-voice">Voice</Label>
          <select
            id="audiocpp-voice"
            className={select}
            value={picked}
            onChange={(e) => setVoice(e.target.value)}
          >
            {groups.map((g) =>
              g.label ? (
                <optgroup key={g.label} label={g.label}>
                  {g.voices.map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                </optgroup>
              ) : (
                g.voices.map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))
              )
            )}
          </select>
        </div>
        )}
      </div>
      {!prompted && model.clone && (
        <div className="flex flex-col gap-1.5 rounded-md border p-3">
          <Label htmlFor="audiocpp-ref">
            {needsRef
              ? "Reference voice (this model has no built-in voices, so it usually needs a clip)"
              : "Reference voice (optional: replaces the voice above)"}
          </Label>
          <input
            id="audiocpp-ref"
            type="file"
            accept="audio/*"
            className="text-sm"
            onChange={(e) => setRefFile(e.target.files?.[0] ?? null)}
          />
          <FilePreview file={refFile} />
          <span className="text-xs text-muted-foreground">
            6 to 30 seconds of clean speech: wav, mp3, flac or ogg. Longer clips are cut to 30 s. The clip is
            sent to the audio.cpp server on this machine and is not saved.
          </span>
          {refFile && model.reference_text && (
            <>
              <Label htmlFor="audiocpp-ref-text">
                What the clip says ({model.reference_text === "required" ? "this model needs it" : "optional"})
              </Label>
              <Textarea
                id="audiocpp-ref-text"
                rows={2}
                value={refText}
                onChange={(e) => setRefText(e.target.value)}
              />
            </>
          )}
        </div>
      )}
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="audiocpp-text">{prompted ? "Prompt" : "Text"}</Label>
        <Textarea
          id="audiocpp-text"
          rows={5}
          placeholder={
            prompted
              ? model.task === "music"
                ? "Describe the music: genre, instruments, mood, tempo"
                : "Describe the sound: what happens, where, how it sounds"
              : "What should it say?"
          }
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
      </div>
      {fields.length > 0 && (
        <details className="rounded-md border p-3 text-sm" open={prompted || fields.some(mustFill)}>
          <summary className="cursor-pointer font-medium">Options</summary>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {fields.map((o) => (
              <OptionField
                key={o.name}
                option={o}
                value={opts[o.name]}
                onChange={(v) => setOpts((p) => ({ ...p, [o.name]: v }))}
              />
            ))}
          </div>
        </details>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button disabled={busy || text.trim() === "" || missing.length > 0} onClick={generate}>
          {busy ? "Generating..." : "Generate"}
        </Button>
        {missing.length > 0 && !busy && (
          <span className="text-sm text-muted-foreground">
            Fill in {missing.map((o) => o.name).join(", ")} (required).
          </span>
        )}
        {busy && (
          <Button variant="outline" disabled={cancelling} onClick={cancel}>
            {cancelling ? "Cancelling..." : "Cancel"}
          </Button>
        )}
        {note && <span className="text-sm text-muted-foreground">{note}</span>}
      </div>
      {error && <div className="wrap-break-word text-sm text-red-600">{error}</div>}
      {clip && (
        <div className="flex flex-col gap-2 border-t pt-4">
          {/* A full address, so a "Send to" target can have the server fetch the clip. */}
          <AudioOutput
            label="Result"
            audioOutput={{ url: new URL(`/api/webui-generations/${clip.wav}`, window.location.href).href }}
            filter={SEND_TO_WITHOUT_AUDIO}
          />
          <div className="text-sm text-muted-foreground">
            {clip.seconds.toFixed(1)} s, saved as <code className="break-all">{clip.folder}</code>.{" "}
            <Link className="underline" to="/outputs/outputs">
              Open History
            </Link>
          </div>
        </div>
      )}
    </section>
  );
};

/** One request option as a field: a number, a switch, a choice or text, with the spec's default and range as hints. */
const OptionField = ({
  option: o,
  value,
  onChange,
}: {
  option: ModelOption;
  value: string | boolean | undefined;
  onChange: (v: string | boolean) => void;
}) => {
  const id = `audiocpp-opt-${o.name}`;
  const hint = [
    o.description && o.description.length <= 90 ? o.description : "",
    o.default !== undefined && o.default !== "" ? `default ${String(o.default)}` : "",
    o.min !== undefined ? `min ${o.min}` : "",
    o.max !== undefined ? `max ${o.max}` : "",
  ]
    .filter(Boolean)
    .join(", ");
  return (
    <div className="flex flex-col gap-1">
      <Label htmlFor={id} title={o.description}>
        {o.name}
        {mustFill(o) && <span className="text-red-600"> *</span>}
      </Label>
      {o.type === "bool" ? (
        <input
          id={id}
          type="checkbox"
          className="h-5 w-5"
          checked={typeof value === "boolean" ? value : o.default === true}
          onChange={(e) => onChange(e.target.checked)}
        />
      ) : o.type === "enum" && o.values ? (
        <select
          id={id}
          className={select}
          value={typeof value === "string" ? value : ""}
          onChange={(e) => onChange(e.target.value)}
        >
          <option value="">{typeof o.default === "string" && o.default ? `default (${o.default})` : "default"}</option>
          {o.values.map((v) => (
            <option key={v} value={v}>
              {v}
            </option>
          ))}
        </select>
      ) : (
        <input
          id={id}
          className="h-10 rounded-md border border-input bg-background px-3 text-sm"
          type={o.type === "int" || o.type === "float" ? "number" : "text"}
          step={o.type === "int" ? 1 : "any"}
          min={o.min}
          max={o.max}
          placeholder={o.default !== undefined && o.default !== "" ? String(o.default) : ""}
          value={typeof value === "string" ? value : ""}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
      {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
    </div>
  );
};

const Details = ({ status }: { status: Status }) => (
  <details className="rounded-lg border text-sm">
    <summary className="flex cursor-pointer flex-wrap items-center gap-2 p-3">
      <span className="font-medium">Platform</span>
      <Badge variant="secondary">
        {status.ready ? `audio.cpp ${status.version} · ${status.row}` : "not installed"}
      </Badge>
      <Badge variant={status.server.running ? "default" : "outline"}>
        {status.server.running
          ? `server running${status.server.busy ? ", generating" : ""}`
          : "server stopped"}
      </Badge>
    </summary>
    <div className="flex flex-col gap-3 border-t p-3">
      <p className="text-muted-foreground">
        The server starts with the first generation and stops with the app. Models and the
        platform are installed through the Extensions pages, which check every download against
        its sha256.
      </p>
    </div>
  </details>
);

/** /audiocpp is the listing of the installed models; /audiocpp/<id> is the page of one, where it is run. */
const AudioCppPage = () => {
  const { model } = useParams();
  return model ? <AudioCppModelPage wantedId={model} /> : <AudioCppOverview />;
};

export default AudioCppPage;
